// One Durable Object per room code. Uses the WebSocket Hibernation API and
// persists state to storage so a hibernated room wakes up exactly as it was.
import { DurableObject } from 'cloudflare:workers';
import {
  DEFAULT_SETTINGS, MAX_PLAYERS, AVATARS, cleanAvatar, normalizeSettings, validate, createRound, cardFor,
  resolveAccusation, finalOutcomeAfterGuess, scoreRound, updateStreaks, pushRecent, checkGuess,
  drawTurn, cleanStroke, playerSecrets,
} from '../public/js/shared/game.js';
import { inkFor } from '../public/js/draw-colors.js';
import { makeT, UI_LANGS } from '../public/js/shared/i18n.js';

const cleanLang = (l) => (UI_LANGS.some((x) => x.id === l) ? l : 'en');

const ROOM_TTL = 6 * 60 * 60 * 1000; // idle rooms are wiped after 6h

function rid(len = 12) {
  const a = new Uint8Array(len);
  crypto.getRandomValues(a);
  return Array.from(a, (x) => x.toString(36).padStart(2, '0')).join('').slice(0, len);
}

function cleanName(name) {
  return String(name || '').replace(/\s+/g, ' ').trim().slice(0, 16);
}

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.s = null;
    ctx.blockConcurrencyWhile(async () => {
      this.s = (await ctx.storage.get('s')) || null;
    });
  }

  async save() {
    await this.ctx.storage.put('s', this.s);
    await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL);
  }

  async alarm() {
    if (this.ctx.getWebSockets().length) {
      await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL);
      return;
    }
    this.s = null;
    await this.ctx.storage.deleteAll();
  }

  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === '/init') {
      if (this.s && Date.now() - this.s.touched < ROOM_TTL) {
        return new Response('taken', { status: 409 });
      }
      const { code } = await request.json();
      this.s = {
        code,
        touched: Date.now(),
        hostId: null,
        phase: 'lobby',
        players: [],
        settings: { ...DEFAULT_SETTINGS },
        round: null,
        ready: [],
        votes: {},
        accused: null,
        outcome: null,
        guess: null,
        points: null,
        endsAt: null,
        streaks: {},
        recent: [],
        roundNo: 0,
      };
      await this.save();
      return new Response('ok');
    }

    if (url.pathname === '/status') {
      return new Response(JSON.stringify({
        exists: !!this.s,
        players: this.s ? this.s.players.length : 0,
        phase: this.s ? this.s.phase : null,
      }), { headers: { 'content-type': 'application/json' } });
    }

    if (url.pathname === '/ws') {
      if (!this.s) return new Response('Room not found', { status: 404 });
      const pair = new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1]);
      pair[1].serializeAttachment({ pid: null });
      return new Response(null, { status: 101, webSocket: pair[0] });
    }

    return new Response('Not found', { status: 404 });
  }

  // ---------- helpers ----------
  connectedIds() {
    const set = new Set();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.readyState !== 1) continue;
      const a = ws.deserializeAttachment();
      if (a && a.pid) set.add(a.pid);
    }
    return set;
  }

  player(pid) { return this.s.players.find((p) => p.id === pid); }
  nameOf = (pid) => (this.player(pid) || {}).name || '???';
  roundPlayers() {
    const r = this.s.round;
    return r ? this.s.players.filter((p) => p.id in r.roles) : [];
  }

  view(pid) {
    const s = this.s;
    const connected = this.connectedIds();
    const r = s.round;
    const inRound = r && pid in r.roles;
    const showAll = s.phase === 'results';
    const tr = makeT((this.player(pid) || {}).lang);
    return {
      t: 'state',
      you: pid,
      code: s.code,
      hostId: s.hostId,
      phase: s.phase,
      settings: s.settings,
      roundNo: s.roundNo,
      players: s.players.map((p, i) => ({ id: p.id, name: p.name, avatar: cleanAvatar(p.avatar, i), score: p.score, connected: connected.has(p.id) })),
      ready: s.ready,
      voted: Object.keys(s.votes),
      // Secret ballot: nobody sees who voted for whom until the tally.
      votes: s.phase === 'vote' ? null : s.votes,
      myVote: s.votes[pid] || null,
      accused: s.accused,
      outcome: s.outcome,
      guess: s.guess,
      points: s.points,
      endsAt: s.endsAt,
      blocked: s.blocked || null,
      // Questions mode: answers are shown once the discussion starts.
      answers: r && r.mode === 'questions' && s.phase !== 'reveal' ? (s.answers || {}) : null,
      answered: r && r.mode === 'questions' ? Object.keys(s.answers || {}) : null,
      myAnswer: (s.answers || {})[pid] || null,
      question: r && r.mode === 'questions' && (s.qRevealed || showAll) ? r.word : null,
      draw: s.draw ? { strokes: s.draw.strokes, turn: s.draw.turn, ...drawTurn(r, s.draw.turn) } : null,
      now: Date.now(),
      round: r ? {
        id: r.id,
        mode: r.mode,
        starter: r.starter,
        direction: r.direction || 1,
        playerIds: r.playerIds,
        voteCount: r.mode === 'mystery' ? null : r.imposters.length,
        drawRule: r.drawRule,
        drawLaps: r.drawLaps,
        timer: r.timer,
        inRound,
        // Revealed to everyone once someone is accused correctly or the game ends
        imposters: (s.phase === 'guess' || showAll) ? r.imposters : null,
        roles: showAll ? r.roles : null,
        word: showAll ? r.word : null,
        alt: showAll && (r.mode === 'undercover' || r.mode === 'questions') ? r.alt : null,
        categoryName: showAll ? `${r.categoryIcon} ${r.categoryName}` : null,
      } : null,
      card: inRound ? cardFor(r, pid, this.nameOf, tr) : null,
      // End-of-round report: what everyone had.
      secrets: showAll ? Object.fromEntries(r.playerIds.map((id) => [id, playerSecrets(r, id, this.nameOf, tr)])) : null,
    };
  }

  broadcast() {
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (!a || !a.pid) continue;
      try { ws.send(JSON.stringify(this.view(a.pid))); } catch { /* closed */ }
    }
  }

  send(ws, obj) {
    try { ws.send(JSON.stringify(obj)); } catch { /* closed */ }
  }

  isHost(pid) { return pid && pid === this.s.hostId; }

  // ---------- game transitions ----------
  startRound() {
    const s = this.s;
    const players = s.players.map((p) => ({ id: p.id, name: p.name }));
    const settings = normalizeSettings(s.settings);
    const err = validate(settings, players.length);
    if (err) return err;
    const round = createRound(players, settings, { streaks: s.streaks, recent: s.recent });
    s.streaks = updateStreaks(s.streaks, players, round);
    s.recent = pushRecent(s.recent, round.word);
    s.round = round;
    s.roundNo += 1;
    s.phase = 'reveal';
    s.ready = [];
    s.votes = {};
    s.accused = null;
    s.outcome = null;
    s.guess = null;
    s.points = null;
    s.endsAt = null;
    s.blockUsed = false;
    s.blocked = null;
    s.answers = {};
    s.qRevealed = false;
    s.draw = round.mode === 'draw' ? { strokes: [], turn: 0 } : null;
    return null;
  }

  startDiscussion() {
    const s = this.s;
    s.phase = 'discuss';
    s.endsAt = s.round.timer ? Date.now() + s.round.timer * 1000 : null;
  }

  finish(outcome) {
    const s = this.s;
    s.outcome = outcome;
    s.phase = 'results';
    s.endsAt = null;
    const pts = scoreRound(s.round, outcome);
    s.points = pts;
    for (const p of s.players) if (pts[p.id]) p.score = (p.score || 0) + pts[p.id];
  }

  accuse(targets) {
    const s = this.s;
    const r = s.round;
    const valid = [...new Set(targets)].filter((id) => id in r.roles);
    s.accused = valid;
    const res = resolveAccusation(r, valid, { blockUsed: s.blockUsed });
    if (res.type === 'blocked') {
      s.blockUsed = true;
      s.blocked = res.protectedId;
      s.accused = null;
      s.votes = {};
      s.phase = 'discuss';
      return;
    }
    if (res.type === 'guess') {
      s.phase = 'guess';
      s.outcome = null;
    } else {
      this.finish(res);
    }
  }

  // ---------- socket events ----------
  async webSocketMessage(ws, raw) {
    if (!this.s) { ws.close(4004, 'Room closed'); return; }
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    const att = ws.deserializeAttachment() || {};
    const pid = att.pid;
    const s = this.s;

    if (msg.t === 'ping') { this.send(ws, { t: 'pong' }); return; }

    if (msg.t === 'join') {
      let p = msg.pid && this.player(msg.pid);
      if (p && p.token !== msg.token) p = null;
      if (!p) {
        const name = cleanName(msg.name);
        if (!name) { this.send(ws, { t: 'error', msg: 'Enter a name.', fatal: true }); return; }
        if (s.players.length >= MAX_PLAYERS) { this.send(ws, { t: 'error', msg: 'Room is full.', fatal: true }); return; }
        let finalName = name;
        let k = 2;
        while (s.players.some((x) => x.name.toLowerCase() === finalName.toLowerCase())) finalName = `${name} ${k++}`;
        // Pick their chosen character, or one nobody else is using.
        const used = new Set(s.players.map((x) => x.avatar));
        const avatar = AVATARS.includes(msg.avatar) ? msg.avatar : (AVATARS.find((a) => !used.has(a)) || cleanAvatar(null, s.players.length));
        p = { id: rid(10), token: rid(16), name: finalName, score: 0, avatar };
        s.players.push(p);
      }
      p.lang = cleanLang(msg.lang);
      ws.serializeAttachment({ pid: p.id });
      if (!s.hostId || !this.player(s.hostId)) s.hostId = p.id;
      s.touched = Date.now();
      this.send(ws, { t: 'welcome', pid: p.id, token: p.token, name: p.name, code: s.code });
      await this.save();
      this.broadcast();
      return;
    }

    if (!pid || !this.player(pid)) { this.send(ws, { t: 'error', msg: 'Not in room.', fatal: true }); return; }
    const host = this.isHost(pid);
    const r = s.round;
    let changed = true;

    switch (msg.t) {
      case 'lang': {
        const me = this.player(pid);
        me.lang = cleanLang(msg.lang);
        break;
      }

      case 'settings':
        if (!host || s.phase !== 'lobby') return;
        s.settings = normalizeSettings({ ...s.settings, ...msg.settings });
        break;

      case 'order': {
        if (!host || s.phase !== 'lobby' || !Array.isArray(msg.order)) return;
        const byId = new Map(s.players.map((p) => [p.id, p]));
        const ordered = msg.order.map((id) => byId.get(id)).filter(Boolean);
        for (const p of s.players) if (!ordered.includes(p)) ordered.push(p);
        s.players = ordered;
        break;
      }

      case 'kick': {
        if (!host || msg.pid === pid) return;
        s.players = s.players.filter((p) => p.id !== msg.pid);
        for (const sock of this.ctx.getWebSockets()) {
          const a = sock.deserializeAttachment();
          if (a && a.pid === msg.pid) {
            this.send(sock, { t: 'kicked' });
            sock.serializeAttachment({ pid: null });
            try { sock.close(4001, 'Removed by host'); } catch { /* */ }
          }
        }
        break;
      }

      case 'leave': {
        s.players = s.players.filter((p) => p.id !== pid);
        ws.serializeAttachment({ pid: null });
        if (s.hostId === pid) {
          const conn = this.connectedIds();
          const next = s.players.find((p) => conn.has(p.id)) || s.players[0];
          s.hostId = next ? next.id : null;
        }
        try { ws.close(1000, 'Left'); } catch { /* */ }
        break;
      }

      case 'avatar': {
        const p = this.player(pid);
        if (!AVATARS.includes(msg.avatar)) return;
        p.avatar = msg.avatar;
        break;
      }

      case 'claimHost': {
        if (this.connectedIds().has(s.hostId)) return;
        s.hostId = pid;
        break;
      }

      case 'start':
      case 'again': {
        if (!host) return;
        if (msg.t === 'start' && s.phase !== 'lobby') return;
        const err = this.startRound();
        if (err) { this.send(ws, { t: 'error', msg: err }); return; }
        break;
      }

      case 'lobby':
        if (!host) return;
        s.phase = 'lobby';
        s.round = null;
        s.endsAt = null;
        break;

      case 'ready':
        if (s.phase !== 'reveal' || !r || !(pid in r.roles)) return;
        if (r.mode === 'questions') {
          const ans = String(msg.answer || '').replace(/\s+/g, ' ').trim().slice(0, 60);
          if (!ans) return;
          (s.answers ||= {})[pid] = ans;
        }
        if (!s.ready.includes(pid)) s.ready.push(pid);
        if (r.playerIds.every((id) => s.ready.includes(id) || !this.player(id))) this.startDiscussion();
        break;

      case 'skipReveal':
        if (!host || s.phase !== 'reveal') return;
        this.startDiscussion();
        break;

      case 'ink': {
        // A line in progress: relay it to the others, don't store it.
        if (!s.draw || s.phase !== 'discuss' || drawTurn(r, s.draw.turn).pid !== pid) return;
        const st = cleanStroke(msg.stroke, inkFor(r.playerIds.indexOf(pid)));
        if (!st) return;
        const out = JSON.stringify({ t: 'ink', pid, stroke: { ...st, p: pid } });
        for (const sock of this.ctx.getWebSockets()) {
          const a = sock.deserializeAttachment();
          if (a && a.pid && a.pid !== pid) try { sock.send(out); } catch { /* */ }
        }
        return;
      }

      case 'stroke': {
        if (!s.draw || s.phase !== 'discuss') return;
        const turn = drawTurn(r, s.draw.turn);
        if (turn.done || turn.pid !== pid) return;
        const st = cleanStroke(msg.stroke, inkFor(r.playerIds.indexOf(pid)));
        if (!st) return;
        s.draw.strokes.push({ ...st, p: pid, t: s.draw.turn });
        if (r.drawRule === 'line') s.draw.turn += 1;
        if (s.draw.strokes.length > 400) s.draw.strokes.shift();
        break;
      }

      case 'undo': {
        if (!s.draw || s.phase !== 'discuss') return;
        const last = s.draw.strokes[s.draw.strokes.length - 1];
        if (!last || last.p !== pid) return;
        const myTurn = r.drawRule === 'line' ? s.draw.turn - 1 : s.draw.turn;
        if (last.t !== myTurn) return;
        s.draw.strokes.pop();
        if (r.drawRule === 'line') s.draw.turn -= 1;
        break;
      }

      case 'pass': {
        // Free draw: done with my turn. The host can also skip someone who's away.
        if (!s.draw || s.phase !== 'discuss') return;
        const turn = drawTurn(r, s.draw.turn);
        if (turn.done || (turn.pid !== pid && !host)) return;
        s.draw.turn += 1;
        break;
      }

      case 'revealQuestion':
        if (!host || !r || r.mode !== 'questions' || s.phase === 'reveal') return;
        s.qRevealed = true;
        break;

      case 'revealVotes':
        if (!host || s.phase !== 'vote') return;
        s.phase = 'tally';
        break;

      case 'callVote':
        if (!host || s.phase !== 'discuss') return;
        s.phase = 'vote';
        s.votes = {};
        s.endsAt = null;
        break;

      case 'backToDiscuss':
        if (!host || !['vote', 'tally'].includes(s.phase)) return;
        s.phase = 'discuss';
        s.votes = {};
        break;

      case 'vote': {
        if (s.phase !== 'vote' || !r || !(pid in r.roles) || !Array.isArray(msg.targets)) return;
        s.votes[pid] = [...new Set(msg.targets)].filter((id) => id in r.roles && id !== pid);
        // Everyone still connected has voted: reveal the tally.
        {
          const conn = this.connectedIds();
          const waiting = r.playerIds.filter((id) => this.player(id) && conn.has(id) && !s.votes[id]);
          if (!waiting.length) s.phase = 'tally';
        }
        break;
      }

      case 'accuse':
        if (!host || !['vote', 'tally'].includes(s.phase) || !Array.isArray(msg.targets)) return;
        this.accuse(msg.targets);
        break;

      case 'guess': {
        if (s.phase !== 'guess' || !r.imposters.includes(pid)) return;
        const word = String(msg.word || '').slice(0, 40);
        const right = checkGuess(word, r.word);
        s.guess = { by: pid, word, right };
        this.finish(finalOutcomeAfterGuess(right));
        break;
      }

      case 'override': {
        // Host can rule a near-miss guess as correct (or wrong) after the fact.
        if (!host || s.phase !== 'results' || !s.guess) return;
        const right = !!msg.right;
        if (right === s.guess.right) return;
        // undo previous points
        for (const p of s.players) if (s.points && s.points[p.id]) p.score -= s.points[p.id];
        s.guess = { ...s.guess, right, overridden: true };
        this.finish(finalOutcomeAfterGuess(right));
        break;
      }

      default:
        changed = false;
    }

    if (changed) {
      s.touched = Date.now();
      await this.save();
      this.broadcast();
    }
  }

  async webSocketClose(ws) {
    try { ws.close(); } catch { /* */ }
    // Someone dropped: let everyone know their status changed.
    this.broadcast();
  }

  async webSocketError() {
    this.broadcast();
  }
}
