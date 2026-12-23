// One Durable Object per room code. Uses the WebSocket Hibernation API and
// persists state to storage so a hibernated room wakes up exactly as it was.
import { DurableObject } from 'cloudflare:workers';
import {
  DEFAULT_SETTINGS, MAX_PLAYERS, AVATARS, cleanAvatar, normalizeSettings, validate, createRound, cardFor,
  resolveAccusation, finalOutcomeAfterGuess, scoreRound, updateStreaks, pushRecent, checkGuess,
  drawTurn, cleanStroke, playerSecrets, clueTurn, cleanClue, isPackId, teamOutcome,
} from '../public/js/shared/game.js';
import { inkFor } from '../public/js/draw-colors.js';
import { makeT, UI_LANGS } from '../public/js/shared/i18n.js';
import { newNight, nightMode, nightSettings, recordRound, nightAwards } from '../public/js/shared/night.js';
import { packToCategory } from '../public/js/shared/packs-core.js';

const cleanLang = (l) => (UI_LANGS.some((x) => x.id === l) ? l : 'en');

const ROOM_TTL = 6 * 60 * 60 * 1000; // idle rooms are wiped after 6h
const MAX_TVS = 4;
const CHAT_KEEP = 60;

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

  view(pid, tv = false) {
    const s = this.s;
    const connected = this.connectedIds();
    const r = s.round;
    const inRound = !!r && !!pid && pid in r.roles;
    const showAll = s.phase === 'results';
    const tr = makeT(tv ? s.tvLang : (this.player(pid) || {}).lang);
    const night = s.night;
    return {
      t: 'state',
      tv,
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
      // Play apart: typed clues, one per turn, and a chat.
      clues: s.clues ? { list: s.clues.list, ...clueTurn(r, s.clues.turn) } : null,
      chat: s.settings.apart ? (s.chat || []) : null,
      // Rival Teams: who has picked their team.
      teamsDone: s.picks ? Object.keys(s.picks) : null,
      myPick: s.picks && pid ? s.picks[pid] || null : null,
      packInfo: s.packInfo || {},
      tvs: this.tvCount(),
      night: night ? {
        rounds: night.rounds, idx: night.idx, order: night.order, history: night.history, done: night.done,
        last: night.idx + 1 >= night.rounds,
      } : null,
      awards: s.phase === 'awards' && night ? nightAwards(night, s.players.map((p, i) => ({ key: p.id, name: p.name, avatar: cleanAvatar(p.avatar, i) }))) : null,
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
        apart: !!r.apart,
        clueLaps: r.clueLaps,
        board: r.board || null,
        timer: r.timer,
        inRound,
        // Revealed to everyone once someone is accused correctly or the game ends
        imposters: (s.phase === 'guess' || showAll) ? r.imposters : null,
        roles: showAll ? r.roles : null,
        word: showAll ? r.word : null,
        alt: showAll && ['undercover', 'questions', 'teams'].includes(r.mode) ? r.alt : null,
        // The Evidence Board shows its topic to everyone anyway.
        categoryName: showAll || r.mode === 'board' ? `${r.categoryIcon} ${r.categoryName}` : null,
      } : null,
      card: inRound ? cardFor(r, pid, this.nameOf, tr) : null,
      // End-of-round report: what everyone had.
      secrets: showAll ? Object.fromEntries(r.playerIds.map((id) => [id, playerSecrets(r, id, this.nameOf, tr, s.outcome && s.outcome.score)])) : null,
    };
  }

  tvCount() {
    let n = 0;
    for (const ws of this.ctx.getWebSockets()) { const a = ws.deserializeAttachment(); if (a && a.tv && ws.readyState === 1) n += 1; }
    return n;
  }

  broadcast() {
    let tvView = null;
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (!a || (!a.pid && !a.tv)) continue;
      try {
        if (a.tv) ws.send(tvView ||= JSON.stringify(this.view(null, true)));
        else ws.send(JSON.stringify(this.view(a.pid)));
      } catch { /* closed */ }
    }
  }

  // ---------- community packs ----------
  packStore() { return this.env.PACKS ? this.env.PACKS.get(this.env.PACKS.idFromName('global')) : null; }
  async loadPacks(ids, { played = false } = {}) {
    const store = this.packStore();
    if (!store || !ids.length) return {};
    const res = await store.fetch('https://packs/api/packs/internal/get', { method: 'POST', body: JSON.stringify({ ids }) });
    const { packs } = await res.json();
    if (played && packs.length) {
      try { await store.fetch('https://packs/api/packs/internal/played', { method: 'POST', body: JSON.stringify({ ids: packs.map((p) => p.id) }) }); } catch { /* */ }
    }
    return Object.fromEntries(packs.map((p) => [`pack:${p.id}`, p]));
  }
  /** Names and icons of the packs in the settings, so every phone can show them. */
  async refreshPackInfo() {
    const s = this.s;
    const ids = s.settings.categories.filter(isPackId).map((id) => id.slice(5));
    const known = s.packInfo || {};
    const missing = ids.filter((id) => !known[`pack:${id}`]);
    if (!missing.length) return false;
    try {
      const got = await this.loadPacks(missing);
      s.packInfo = { ...known };
      for (const [k, p] of Object.entries(got)) s.packInfo[k] = { name: p.name, icon: p.icon, words: p.words.length, rating: p.rating };
      for (const id of missing) if (!s.packInfo[`pack:${id}`]) s.packInfo[`pack:${id}`] = { gone: true, name: '?', icon: '❔', words: 0 };
      return true;
    } catch { return false; }
  }

  send(ws, obj) {
    try { ws.send(JSON.stringify(obj)); } catch { /* closed */ }
  }

  isHost(pid) { return pid && pid === this.s.hostId; }

  // ---------- game transitions ----------
  async startRound() {
    const s = this.s;
    const players = s.players.map((p) => ({ id: p.id, name: p.name }));
    let settings = normalizeSettings(s.settings);
    if (s.night) {
      settings = nightSettings(settings, nightMode(s.night), players.length);
      // Someone left and this mode no longer works: play Classic instead.
      if (validate(settings, players.length)) settings = nightSettings(settings, 'classic', players.length);
    }
    const err = validate(settings, players.length);
    if (err) return err;
    let packs = {};
    const packIds = settings.categories.filter(isPackId).map((id) => id.slice(5));
    if (packIds.length && settings.mode !== 'questions') {
      try {
        const raw = await this.loadPacks(packIds, { played: true });
        packs = Object.fromEntries(Object.entries(raw).map(([k, p]) => [k, packToCategory(p)]));
      } catch { /* fall back to the built-in topics */ }
      if (!Object.keys(packs).length && settings.categories.every(isPackId)) return "Couldn't load the community packs. Check your connection, or pick a built-in topic too.";
    }
    const round = createRound(players, settings, { streaks: s.streaks, recent: s.recent, packs });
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
    s.clues = round.apart ? { list: [], turn: 0 } : null;
    s.picks = null;
    s.recorded = false;
    return null;
  }

  startDiscussion() {
    const s = this.s;
    s.phase = 'discuss';
    // Play apart: the timer starts once everyone has typed their clues.
    s.endsAt = s.round.timer && !s.clues ? Date.now() + s.round.timer * 1000 : null;
  }

  clueDone() {
    const s = this.s;
    if (s.clues && clueTurn(s.round, s.clues.turn).done && s.round.timer && !s.endsAt && s.phase === 'discuss') {
      s.endsAt = Date.now() + s.round.timer * 1000;
    }
  }

  /** Game night: add the finished round to the night's stats (once). */
  recordNight() {
    const s = this.s;
    if (!s.night || s.recorded || s.phase !== 'results' || !s.round || !s.outcome) return;
    s.recorded = true;
    recordRound(s.night, { round: s.round, outcome: s.outcome, accused: s.accused || [], votes: s.lastVotes || null, guess: s.guess });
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
    s.lastVotes = Object.keys(s.votes || {}).length ? s.votes : null;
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

    // A TV or laptop showing the game to the room. It isn't a player.
    if (msg.t === 'watch') {
      if (!att.tv && this.tvCount() >= MAX_TVS) { this.send(ws, { t: 'error', msg: 'Too many TV screens are showing this room.', fatal: true }); return; }
      ws.serializeAttachment({ pid: null, tv: true });
      s.tvLang = cleanLang(msg.lang);
      this.send(ws, this.view(null, true));
      this.broadcast();
      return;
    }
    if (att.tv) return;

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
        if (s.settings.categories.some(isPackId)) await this.refreshPackInfo();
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
        if (msg.t === 'start') s.night = normalizeSettings(s.settings).night.on ? newNight(normalizeSettings(s.settings).night) : null;
        if (msg.t === 'again') {
          this.recordNight();
          if (s.night && s.night.done) { s.phase = 'awards'; break; }
        }
        const err = await this.startRound();
        if (err) { this.send(ws, { t: 'error', msg: err }); return; }
        break;
      }

      case 'awards':
        if (!host || !s.night || s.phase !== 'results') return;
        this.recordNight();
        s.phase = 'awards';
        break;

      case 'lobby':
        if (!host) return;
        s.phase = 'lobby';
        s.round = null;
        s.endsAt = null;
        s.night = null;
        s.clues = null;
        s.picks = null;
        break;

      case 'clue': {
        // Play apart: the player whose turn it is types their clue.
        if (!s.clues || s.phase !== 'discuss') return;
        const turn = clueTurn(r, s.clues.turn);
        if (turn.done || turn.pid !== pid) return;
        const text = cleanClue(msg.text);
        if (!text) return;
        s.clues.list.push({ p: pid, text, lap: turn.lap });
        s.clues.turn += 1;
        this.clueDone();
        break;
      }

      case 'passClue': {
        // The host skips someone who's away.
        if (!host || !s.clues || s.phase !== 'discuss') return;
        const turn = clueTurn(r, s.clues.turn);
        if (turn.done) return;
        s.clues.list.push({ p: turn.pid, text: null, lap: turn.lap });
        s.clues.turn += 1;
        this.clueDone();
        break;
      }

      case 'chat': {
        if (!s.settings.apart) return;
        const text = String(msg.text || '').replace(/[\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
        const now = Date.now();
        const me = this.player(pid);
        if (!text || (me.lastChat && now - me.lastChat < 700)) return;
        me.lastChat = now;
        (s.chat ||= []).push({ p: pid, text, at: now });
        if (s.chat.length > CHAT_KEEP) s.chat.splice(0, s.chat.length - CHAT_KEEP);
        break;
      }

      case 'callTeams':
        if (!host || s.phase !== 'discuss' || !r || r.mode !== 'teams') return;
        s.phase = 'teams';
        s.picks = {};
        s.endsAt = null;
        break;

      case 'teamPick': {
        if (s.phase !== 'teams' || !r || !(pid in r.roles)) return;
        const mates = [...new Set(Array.isArray(msg.mates) ? msg.mates : [])].filter((id) => id in r.roles && id !== pid);
        s.picks[pid] = { mates, guess: cleanClue(msg.guess) };
        const conn = this.connectedIds();
        if (r.playerIds.every((id) => s.picks[id] || !this.player(id) || !conn.has(id))) this.finish(teamOutcome(r, s.picks));
        break;
      }

      case 'finishTeams':
        if (!host || s.phase !== 'teams') return;
        this.finish(teamOutcome(r, s.picks || {}));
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
          if (a && ((a.pid && a.pid !== pid) || a.tv)) try { sock.send(out); } catch { /* */ }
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
        if (!host || s.phase !== 'discuss' || r.mode === 'teams') return;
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
        // Evidence Board: the imposter taps a square instead of typing.
        const word = r.board ? String(r.board[+msg.cell] || '') : String(msg.word || '').slice(0, 40);
        if (!word) return;
        const right = r.board ? word === r.word : checkGuess(word, r.word);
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
