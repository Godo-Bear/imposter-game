import {
  APP_NAME, MODES, MODE_MAP, ROLES, EXTRA_ROLES, MIN_PLAYERS, MAX_PLAYERS, extraRoleCount,
  normalizeSettings, validate, maxImposters, createRound, AVATARS, defaultAvatar, cleanAvatar, cardFor, resolveAccusation,
  finalOutcomeAfterGuess, outcomeText, scoreRound, updateStreaks, pushRecent, checkGuess, streakKey,
} from './shared/game.js';
import { CATEGORIES } from './shared/words.js';
import { OnlineClient, createRoom, roomStatus, loadSession, clearSession } from './online.js';
import {
  encodeSetup, decodeSetup, formatSetupCode, encodeRound, decodeRound, offlinePlayers, offlineRound,
  chooseSeed, joinUrl, parseJoinHash, cleanCode,
} from './shared/offline-code.js';
import qrcode from './vendor/qrcode.js';
import { play, vibrate, unlock, setSound, setVibe, soundEnabled, vibeEnabled, canVibrate, musicEnabled, setMusic, startMusic, stopMusic } from './sfx.js';

// ---------------------------------------------------------------- storage
const store = {
  get(k, d) { try { const v = localStorage.getItem('sus.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('sus.' + k, JSON.stringify(v)); } catch { /* full / private */ } },
};

// ---------------------------------------------------------------- state
const S = {
  screen: 'home',
  flow: 'local',
  settings: normalizeSettings(store.get('settings', null)),
  names: store.get('names', ['', '', '', '']),
  avatars: store.get('avatars', []),
  myAvatar: store.get('myAvatar', null),
  scores: store.get('scores', {}),
  streaks: store.get('streaks', {}),
  recent: store.get('recent', []),
  myName: store.get('myName', ''),
  game: null,
  on: null,
  modal: null,
  installEvt: null,
  joinCode: '',
};

const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const avatarAt = (i) => cleanAvatar(S.avatars[i], i);
const av = (p, i) => (p && p.avatar) || defaultAvatar(i);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.h);
  toast.h = setTimeout(() => t.classList.remove('show'), 2600);
}

let wakeLock = null;
async function keepAwake() {
  try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch { /* */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && (S.game || S.on)) keepAwake(); });

// ---------------------------------------------------------------- render
let lastScreen = null;
let holding = false;
let pendingRender = false;

function currentScreen() {
  if (S.screen !== 'online') return S.screen;
  const st = S.on && S.on.state;
  if (!st) return 'o-connecting';
  return 'o-' + st.phase;
}

function render() {
  if (holding) { pendingRender = true; return; }
  const scr = currentScreen();
  const fn = SCREENS[scr] || SCREENS.home;
  const same = scr === lastScreen;
  const active = document.activeElement;
  const focusId = active && active.id;
  const sel = active && typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd] : null;
  const vals = {};
  $app.querySelectorAll('input[id]').forEach((i) => { vals[i.id] = i.value; });
  const scroll = window.scrollY;

  $app.innerHTML = `<div class="screen ${same ? '' : 'enter'}" data-screen="${scr}">${fn()}</div>${S.modal ? modalHTML() : ''}`;

  if (same) {
    for (const [id, v] of Object.entries(vals)) { const el = document.getElementById(id); if (el && el.dataset.keep !== 'no') el.value = v; }
    if (focusId) {
      const el = document.getElementById(focusId);
      if (el) { el.focus({ preventScroll: true }); if (sel && el.setSelectionRange) try { el.setSelectionRange(sel[0], sel[1]); } catch { /* */ } }
    }
    window.scrollTo(0, scroll);
  } else {
    window.scrollTo(0, 0);
  }
  const prev = lastScreen;
  lastScreen = scr;
  afterRender(scr, same ? scr : prev);
}

function go(screen) { S.screen = screen; S.modal = null; render(); }

// Offline readiness: true once every file the app needs is in the SW cache.
let offlineReady = null; // null = checking, false = not yet, true = ready
const OFFLINE_FILES = ['/', '/css/style.css', '/js/app.js', '/js/sfx.js', '/js/shared/game.js', '/js/shared/words.js', '/js/shared/offline-code.js', '/js/vendor/qrcode.js'];
async function checkOfflineReady() {
  let ok = false;
  try {
    if ('caches' in window && navigator.serviceWorker?.controller) {
      const hits = await Promise.all(OFFLINE_FILES.map((u) => caches.match(u)));
      ok = hits.every((r) => r && !r.redirected && r.ok);
    }
  } catch { ok = false; }
  if (ok !== offlineReady) { offlineReady = ok; if (currentScreen() === 'home') render(); }
}
function offlineBadge() {
  if (!navigator.onLine) {
    return offlineReady === false
      ? '<p class="offline-badge warn">⚠️ You\'re offline and this phone hasn\'t saved the game yet. Open it once with internet, then reopen.</p>'
      : '<p class="offline-badge ok">📴 Offline mode: pass &amp; play and offline multi-phone games work.</p>';
  }
  if (offlineReady) return '<p class="offline-badge ok">✓ Ready to play offline</p>';
  if (offlineReady === false) return '<p class="offline-badge">⏳ Saving for offline play… keep the app open a few seconds</p>';
  return '';
}
window.addEventListener('online', () => render());
window.addEventListener('offline', () => render());

const MUSIC_SCREENS = new Set(['discuss', 'o-discuss']);
function syncMusic(scr = currentScreen()) {
  if (MUSIC_SCREENS.has(scr) && document.visibilityState === 'visible') startMusic();
  else stopMusic();
}
document.addEventListener('visibilitychange', () => syncMusic());

function afterRender(scr, prev) {
  document.querySelectorAll('.card-stage').forEach((stage) => bindHold(stage));
  syncMusic(scr);
  tick();
  if ((scr === 'results' || scr === 'o-results')) {
    const key = scr === 'results' ? S.game && S.game.round.id + (S.game.guess ? S.game.guess.right : '') : S.on.state.round && S.on.state.round.id + (S.on.state.outcome && S.on.state.outcome.reason);
    if (key && afterRender.confetti !== key) {
      afterRender.confetti = key;
      const outcome = scr === 'results' ? S.game.outcome : S.on.state.outcome;
      const type = outcome && outcome.type;
      if (type === 'crew') { play.win(); vibrate([60, 50, 60, 50, 120]); confetti(); }
      else if (type === 'jester') { play.jester(); vibrate([40, 40, 40, 40, 40]); confetti(); }
      else { play.lose(); vibrate([300]); }
    }
  }
  if (scr === prev) {
    // Online: the Bodyguard block arrives as a state change on the same screen.
    if (scr === 'o-discuss' && S.on.state.blocked && afterRender.blocked !== S.on.state.round.id) {
      afterRender.blocked = S.on.state.round.id;
      play.blocked(); vibrate([80, 40, 80]);
    }
    return;
  }
  // Sounds for arriving on a screen
  if ((scr === 'discuss' && ['reveal', 'off-host'].includes(prev)) || (scr === 'o-discuss' && prev === 'o-reveal' && !S.on.state.blocked)) { play.begin(); vibrate(60); }
  else if (scr === 'blocked' || (scr === 'o-discuss' && S.on.state.blocked && afterRender.blocked !== S.on.state.round.id)) {
    if (scr === 'o-discuss') afterRender.blocked = S.on.state.round.id;
    play.blocked(); vibrate([80, 40, 80]);
  } else if (scr === 'verdict' || scr === 'o-guess') { play.caught(); vibrate([60, 40, 120]); }
  else if (scr === 'o-reveal' || scr === 'o-vote') { play.pop(); }
}

// ---------------------------------------------------------------- hold to reveal
let holdStage = null;
function bindHold(stage) {
  const btn = stage.closest('.screen, .modal').querySelector('.hold-btn');
  const down = (e) => {
    if (e.button && e.button !== 0) return;
    e.preventDefault();
    if (holding) return;
    holding = true;
    holdStage = stage;
    stage.classList.add('pressing', 'open');
    btn && btn.classList.add('pressing');
    // Same sound and buzz for every role, so it never gives anyone away.
    play.reveal();
    vibrate([40, 30, 70]);
    const onReveal = stage.dataset.onreveal;
    if (onReveal && REVEAL_HOOKS[onReveal]) REVEAL_HOOKS[onReveal]();
  };
  [stage, btn].filter(Boolean).forEach((el) => {
    el.addEventListener('pointerdown', down);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) down(e); });
    el.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') releaseHold(); });
  });
}
function releaseHold() {
  if (!holding) return;
  holding = false;
  play.hide();
  if (holdStage) {
    holdStage.classList.remove('pressing', 'open');
    const btn = holdStage.closest('.screen, .modal').querySelector('.hold-btn');
    btn && btn.classList.remove('pressing');
  }
  holdStage = null;
  if (pendingRender) { pendingRender = false; setTimeout(render, 500); }
}
window.addEventListener('pointerup', releaseHold);
window.addEventListener('pointercancel', releaseHold);
window.addEventListener('blur', releaseHold);
document.addEventListener('visibilitychange', releaseHold);

const REVEAL_HOOKS = {
  local() {
    S.game.seen = true;
    const b = document.querySelector('[data-act="nextReveal"]');
    if (b) b.disabled = false;
  },
  online() {
    if (S.on && S.on.state && S.on.state.round) S.on.seenRound = S.on.state.round.id;
    const b = document.querySelector('[data-act="oReady"]');
    if (b) b.disabled = false;
  },
};

const FINGERPRINT = `<svg viewBox="0 0 64 64" fill="none" stroke="#2b2318" stroke-width="2.4" stroke-linecap="round">
<path d="M18 26c2-8 8-12 14-12s12 4 14 12"/><path d="M14 34c0-12 8-22 18-22"/><path d="M50 34c0-6-2-11-6-15"/>
<path d="M22 44c-1-4-2-8-2-12 0-7 5-12 12-12s12 5 12 12c0 3 0 6-1 9"/><path d="M27 50c-2-5-3-11-3-18 0-4 3-8 8-8s8 4 8 8c0 6-1 12-3 17"/>
<path d="M32 32c0 8 1 15 4 22"/><path d="M44 46c1-3 1-6 1-9"/></svg>`;

function dossier(card) {
  const word = card.word
    ? `<div class="dossier-word">${esc(card.word)}</div>`
    : `<div class="dossier-word imp">🤫 No word</div>`;
  let meta = '';
  if (card.category) meta += `<div class="dossier-meta">Topic: <b>${esc(card.category)}</b></div>`;
  else if (card.role === 'imposter') meta += `<div class="dossier-meta">No clues. You're flying blind.</div>`;
  if (card.hint) meta += `<div class="dossier-hint">Hint: <b>${esc(card.hint)}</b></div>`;
  const notes = (card.notes || []).map((n) => `<li>${esc(n)}</li>`).join('');
  return `<div class="dossier-stamp">${esc(card.stamp)}</div>
    <div class="dossier-title">${esc(card.title)}</div>
    ${word}${meta}
    ${notes ? `<ul class="dossier-notes">${notes}</ul>` : ''}`;
}

function cardStage(card, name, hook, caseNo = 1) {
  if (!card) return '';
  return `<div class="card-stage" data-onreveal="${hook || ''}" tabindex="0" aria-label="Press and hold to reveal your card">
    <div class="card3d">
      <div class="face front">
        <div class="folder-label"><span>CASE #${String(caseNo).padStart(3, '0')}</span><span>${esc(name).toUpperCase()}</span></div>
        <div class="big-stamp">TOP SECRET</div>
        <div class="fingerprint">${FINGERPRINT}</div>
        <div class="front-hint">Press &amp; hold to open</div>
      </div>
      <div class="face back tone-${card.tone}">${dossier(card)}</div>
    </div>
  </div>`;
}
const HOLD_BTN = '<button class="hold-btn" type="button">🔍 Press &amp; hold to reveal</button>';

// ---------------------------------------------------------------- shared UI bits
function topbar(title, { back = null, right = '' } = {}) {
  return `<div class="topbar">
    ${back ? `<button class="icon-btn" data-act="${back}" aria-label="Back">${back === 'quit' || back === 'oLeave' ? '✕' : '←'}</button>` : '<div class="spacer"></div>'}
    <h2>${title}</h2>
    ${right || '<div class="spacer"></div>'}
  </div>`;
}

function seatingTable(players, starterId, centerText) {
  const n = players.length;
  if (!n) return '';
  const seats = players.map((p, i) => {
    const a = (-90 + (i * 360) / n) * (Math.PI / 180);
    const x = 50 + 41 * Math.cos(a);
    const y = 50 + 41 * Math.sin(a);
    return `<div class="seat ${p.id === starterId ? 'starter' : ''}" style="left:${x}%;top:${y}%"><div class="av">${esc(av(p, i))}</div><span>${esc(p.name || '—')}</span></div>`;
  }).join('');
  return `<div class="table-wrap"><div class="table">${centerText || ''}</div>${seats}</div>`;
}

function modeList(selected, act) {
  return `<div class="mode-list">${MODES.map((m) => `
    <button class="mode-card ${m.id === selected ? 'selected' : ''}" data-act="${act}" data-arg="${m.id}">
      <div class="emoji">${m.icon}</div>
      <div><b>${m.name}</b><div class="tag">${m.tag}</div><p>${m.desc}</p></div>
    </button>`).join('')}</div>`;
}

function seatPreview() {
  const seats = S.names.map((name, i) => ({ id: i, name: name.trim(), avatar: avatarAt(i) })).filter((p) => p.name);
  return seatingTable(seats, null, 'THE TABLE');
}

function curSettings() {
  return S.screen === 'online' && S.on && S.on.state ? S.on.state.settings : S.settings;
}

function settingsHTML(st, n, editable) {
  const mode = st.mode;
  const maxI = maxImposters(Math.max(n, MIN_PLAYERS), mode);
  const seg = (key, opts) => `<div class="seg">${opts.map(([v, l]) => `<button class="${st[key] === v ? 'on' : ''}" data-act="setSetting" data-key="${key}" data-arg="${v}">${l}</button>`).join('')}</div>`;
  const sw = (on, act, arg = '') => `<button class="switch ${on ? 'on' : ''}" data-act="${act}" data-arg="${arg}" aria-pressed="${on}" aria-label="toggle"></button>`;
  const row = (title, sub, control) => `<div class="set-row"><div class="txt"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</div>${control}</div>`;

  // Group 1: the imposters
  let g1 = row(
    mode === 'mystery' ? 'Max imposters' : 'Imposters',
    mode === 'mystery' ? 'The real number is random, from 0 up to this' : `Up to ${maxI} for ${Math.max(n, MIN_PLAYERS)} players`,
    `<div class="stepper sm">
      <button data-act="impDelta" data-arg="-1" ${st.imposters <= 1 ? 'disabled' : ''} aria-label="Fewer">−</button>
      <div class="val">${st.imposters}</div>
      <button data-act="impDelta" data-arg="1" ${st.imposters >= maxI ? 'disabled' : ''} aria-label="More">+</button>
    </div>`,
  );
  if (mode !== 'undercover') {
    g1 += `<div class="set-row col"><div class="txt"><b>What the imposter sees</b><small>${st.clue === 'none' ? 'Nothing at all. Hard mode.' : st.clue === 'category' ? 'Just the topic, e.g. “🦁 Animals”.' : 'The topic plus a loose hint word.'}</small></div>
      ${seg('clue', [['none', 'Nothing'], ['category', 'Topic'], ['hint', 'Topic + hint']])}</div>`;
    if (st.imposters > 1 || mode === 'mystery') g1 += row('Imposters know each other', '', sw(st.knowEachOther, 'toggleKnow'));
  }

  let html = `<div class="settings ${editable ? '' : 'readonly'}">`;
  html += `<section class="group"><h3 class="group-title">🦹 Imposters</h3><div class="panel tight">${g1}</div></section>`;

  // Group 2: extra roles (Classic)
  if (mode === 'classic') {
    const extras = extraRoleCount(st);
    html += `<section class="group"><h3 class="group-title">🎭 Extra roles <span class="muted">${extras ? `${extras} on` : 'optional'}</span></h3>
      <div class="role-grid">${EXTRA_ROLES.map((r) => `
        <button class="role-tile ${st.roles[r.id] ? 'on' : ''}" data-act="toggleRole" data-arg="${r.id}" aria-pressed="${!!st.roles[r.id]}">
          <span class="rt-top"><span class="rt-icon">${r.icon}</span><span class="team team-${r.team.toLowerCase()}">${r.team}</span></span>
          <b>${r.name}</b><small>${r.short}</small>
        </button>`).join('')}</div></section>`;
  }

  // Group 3: topics
  html += `<section class="group"><h3 class="group-title">🗂️ Topics <span class="muted">${st.categories.length} of ${CATEGORIES.length}</span>
      <span class="group-actions"><button class="btn-link small" data-act="catsAll">All</button><button class="btn-link small" data-act="catsNone">None</button></span></h3>
    <div class="chips">${CATEGORIES.map((c) => `<button class="chip ${st.categories.includes(c.id) ? 'on' : ''}" data-act="toggleCat" data-arg="${c.id}">${c.icon} ${esc(c.name)}</button>`).join('')}</div></section>`;

  // Group 4: timer
  html += `<section class="group"><h3 class="group-title">⏱️ Discussion timer</h3>
    ${mode === 'blitz' ? '<div class="panel tight"><p class="help" style="margin:0">Blitz always uses a 90 second timer.</p></div>'
    : seg('timer', [[0, 'Off'], [60, '1 min'], [120, '2 min'], [180, '3 min'], [300, '5 min']])}</section>`;
  html += '</div>';
  return html;
}

function rulesSummary(st) {
  const roles = st.mode === 'classic' ? EXTRA_ROLES.filter((r) => st.roles[r.id]) : [];
  const timer = st.mode === 'blitz' ? 90 : st.timer;
  const clue = { none: 'Nothing', category: 'The topic', hint: 'Topic + hint' }[st.clue];
  const row = (k, v) => `<div class="set-row"><div class="txt"><b>${k}</b></div><span class="sum-val">${v}</span></div>`;
  return `<section class="group"><h3 class="group-title">📜 Case rules <span class="muted">set by the host</span></h3>
    <div class="panel tight">
      ${row(st.mode === 'mystery' ? 'Max imposters' : 'Imposters', st.imposters)}
      ${st.mode !== 'undercover' ? row('Imposter sees', clue) : ''}
      ${st.mode === 'classic' ? row('Extra roles', roles.length ? roles.map((r) => `${r.icon} ${r.name}`).join(', ') : 'None') : ''}
      ${row('Topics', st.categories.map((id) => CATEGORIES.find((c) => c.id === id).icon).join(' ') || 'None')}
      ${row('Timer', timer ? `${timer / 60 >= 1 && timer % 60 === 0 ? timer / 60 + ' min' : timer + ' s'}` : 'Off')}
    </div></section>`;
}

function suspectsGrid(players, selected, { act = 'toggleSuspect', tally = null, roles = null } = {}) {
  return `<div class="suspects">${players.map((p, i) => {
    const rot = ((i * 37) % 7) - 3;
    const count = tally ? tally[p.id] || 0 : 0;
    return `<button class="suspect ${selected.includes(p.id) ? 'on' : ''}" style="--rot:${rot}deg" data-act="${act}" data-arg="${p.id}">
      ${tally && count ? `<span class="votes-n">${count}</span>` : ''}
      <div class="mug">${esc(av(p, i))}</div>
      <div class="nm">${esc(p.name)}</div>
      ${roles ? `<div class="role-reveal">${roleTag(roles[p.id])}</div>` : ''}
      <span class="tag-stamp">SUSPECT</span>
    </button>`;
  }).join('')}</div>`;
}

function roleTag(role, mode) {
  if (!role) return '';
  const r = ROLES[role] || ROLES.crew;
  const label = mode === 'undercover' && role === 'imposter' ? 'Undercover' : r.name;
  return `<span class="role-tag role-${role}">${r.icon} ${label}</span>`;
}

function timerHTML(endsAt, total, skew = 0) {
  if (!endsAt) return '';
  return `<div class="panel" style="text-align:center">
    <div class="timer" data-endsat="${endsAt}" data-skew="${skew}" data-total="${total}">--:--</div>
    <div class="timer-bar" style="margin-top:12px"><i data-bar style="width:100%"></i></div>
  </div>`;
}

const TIPS = `<ul class="tips">
  <li><span>🗣️</span><span>Each person says <b>one word</b> linked to the secret word.</span></li>
  <li><span>🕵️</span><span><b>Crew:</b> be specific enough to prove you know it, but don't give it away.</span></li>
  <li><span>🦹</span><span><b>Imposter:</b> listen and blend in.</span></li>
</ul>`;

// timer ticking (updates the DOM without re-rendering)
let timeUpFor = null;
function tick() {
  document.querySelectorAll('[data-endsat]').forEach((el) => {
    const ends = +el.dataset.endsat + (+el.dataset.skew || 0);
    const total = +el.dataset.total * 1000;
    const left = Math.max(0, ends - Date.now());
    const s = Math.ceil(left / 1000);
    el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    el.classList.toggle('low', s <= 10);
    if (left > 0 && s <= 10 && el.dataset.lastTick !== String(s)) {
      if (el.dataset.lastTick) { play.tick(); if (s <= 3) vibrate(20); }
      el.dataset.lastTick = String(s);
    }
    const bar = el.parentElement.querySelector('[data-bar]');
    if (bar && total) bar.style.width = `${(left / total) * 100}%`;
    if (left <= 0 && timeUpFor !== el.dataset.endsat) {
      timeUpFor = el.dataset.endsat;
      vibrate([200, 100, 200, 100, 400]);
      play.timeUp();
      el.textContent = "TIME'S UP";
      toast("⏰ Time's up! Make your accusation.");
    }
  });
}
setInterval(tick, 250);

function confetti() {
  const box = document.createElement('div');
  box.className = 'confetti';
  const colors = ['#f3cd7a', '#d9a84e', '#d64541', '#efe6d2', '#5fae7e'];
  for (let i = 0; i < 60; i++) {
    const p = document.createElement('i');
    p.style.left = Math.random() * 100 + '%';
    p.style.background = colors[i % colors.length];
    p.style.animationDuration = 1.6 + Math.random() * 1.8 + 's';
    p.style.animationDelay = Math.random() * 0.5 + 's';
    p.style.transform = `rotate(${Math.random() * 360}deg)`;
    box.appendChild(p);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 4500);
}

// Results screen shared by both modes.
function resultsHTML({ outcome, round, players, accused, points, guess, scoreRows, canOverride, footer }) {
  const txt = outcomeText(outcome, round);
  const cls = outcome.type === 'crew' ? 'win' : outcome.type === 'jester' ? 'jest' : 'lose';
  const totals = Object.fromEntries(scoreRows.map((r) => [r.name, r.score]));
  const sorted = players.slice().sort((a, b) => (totals[b.name] || 0) - (totals[a.name] || 0));
  const rows = sorted.map((p, i) => `
    <div class="res-row" style="animation-delay:${0.06 * i}s">
      <span class="row-av">${esc(p.avatar || defaultAvatar(players.indexOf(p)))}</span>
      <span class="nm">${esc(p.name)}${accused && accused.includes(p.id) ? ' <span title="Accused">🎯</span>' : ''}</span>
      ${roleTag(round.roles[p.id], round.mode)}
      <span class="gain">${points && points[p.id] ? '+' + points[p.id] : ''}</span>
      <span class="total">${totals[p.name] || 0}</span>
    </div>`).join('');
  const guessBlock = guess ? `<div class="guess-line">
      Imposter's guess: <b>“${esc(guess.word || 'said out loud')}”</b> ${guess.right ? '✅' : '❌'}
      ${canOverride ? `<button class="btn-link small" data-act="${canOverride}" data-arg="${guess.right ? 0 : 1}">${guess.right ? 'Mark as wrong' : 'Count it as correct'}</button>` : ''}
    </div>` : '';
  return `
    <div class="verdict">
      <div class="verdict-stamp ${cls}">${esc(txt.stamp)}</div>
      <h1>${esc(txt.title)}</h1>
      <p class="muted" style="margin:0">${esc(txt.line)}</p>
    </div>
    <div class="word-reveal">
      <div class="lbl">THE SECRET WORD WAS</div>
      <div class="w">${esc(round.word)}</div>
      <div class="small" style="opacity:.75">${esc(round.categoryLabel || '')}</div>
      ${round.mode === 'undercover' && round.alt ? `<div class="small" style="margin-top:6px">Undercover word: <b>${esc(round.alt)}</b></div>` : ''}
    </div>
    ${guessBlock}
    <section class="group"><h3 class="group-title">📋 Who was who <span class="muted">🎯 accused</span></h3>
      <div class="res-head"><span></span><span class="nm"></span><span>Role</span><span class="gain">Round</span><span class="total">Total</span></div>
      <div class="res-list">${rows}</div>
      <p class="help" style="margin:8px 2px 0">Points: crew win +1 · imposter side win +2 · Jester +3</p>
    </section>
    <div class="sticky-bottom">${footer}</div>`;
}

// ---------------------------------------------------------------- screens
const SCREENS = {
  home() {
    const sess = loadSession();
    const canInstall = !isStandalone() && (S.installEvt || isIOS());
    return `
      <div class="home-hero">
        <svg class="logo" viewBox="0 0 120 120" aria-hidden="true">${LOGO_INNER}</svg>
        <div class="title">ALIBI</div>
        <div class="stamp-mini">FIND THE IMPOSTER</div>
      </div>
      <div class="home-actions">
        ${sess ? `<button class="home-card primary" data-act="rejoin"><div class="emoji">🔁</div><div><b>Rejoin room ${esc(sess.code)}</b><small>Continue as ${esc(sess.name)}</small></div><span class="chev">›</span></button>` : ''}
        ${S.guest ? `<button class="home-card primary" data-act="go" data-arg="off-guest"><div class="emoji">📴</div><div><b>Back to offline game</b><small>Case ${S.guest.roundNo} · ${S.guest.n} players</small></div><span class="chev">›</span></button>` : ''}
        <button class="home-card primary" data-act="playLocal"><div class="emoji">📱</div><div><b>Pass &amp; play</b><small>One phone, passed around the table</small></div><span class="chev">›</span></button>
        <button class="home-card" data-act="go" data-arg="multi"><div class="emoji">📡</div><div><b>Multiple phones</b><small>Everyone uses their own phone, online or offline</small></div><span class="chev">›</span></button>
        <button class="home-card" data-act="go" data-arg="howto"><div class="emoji">📜</div><div><b>How to play</b><small>Rules, modes &amp; roles</small></div><span class="chev">›</span></button>
        ${canInstall ? `<button class="home-card" data-act="install"><div class="emoji">📲</div><div><b>Add to home screen</b><small>Install it like an app, works offline</small></div><span class="chev">›</span></button>` : ''}
      </div>
      <div class="fx-toggles">
        <button class="fx-btn ${soundEnabled() ? 'on' : ''}" data-act="toggleSound" aria-pressed="${soundEnabled()}">${soundEnabled() ? '🔊 Sounds' : '🔇 Sounds'}</button>
        <button class="fx-btn ${musicEnabled() ? 'on' : ''}" data-act="toggleMusic" aria-pressed="${musicEnabled()}">${musicEnabled() ? '🎵 Music' : '🔇 Music'}</button>
        ${canVibrate() ? `<button class="fx-btn ${vibeEnabled() ? 'on' : ''}" data-act="toggleVibe" aria-pressed="${vibeEnabled()}">${vibeEnabled() ? '📳 Vibration' : '📴 Vibration'}</button>` : ''}
      </div>
      ${offlineBadge()}
      <p class="center muted small" style="margin-top:auto">3–${MAX_PLAYERS} players · ${CATEGORIES.length} topics · ${CATEGORIES.reduce((s, c) => s + c.words.length, 0)} words</p>`;
  },

  howto() {
    return `${topbar('How to play', { back: 'home' })}
      <div class="panel howto">
        <h3>The basics</h3>
        <ol>
          <li>Pick a <b>game mode</b>, then enter everyone's names <b>in the order you're sitting</b> (clockwise).</li>
          <li>Each player <b>holds the button</b> to see their secret card. Let go and it hides again.</li>
          <li>Everyone gets the same <b>secret word</b>… except the <b>imposter(s)</b>.</li>
          <li>Go round the table: each person says <b>one word</b> related to the secret word.</li>
          <li>Crew want to prove they know the word <b>without making it obvious</b>. Imposters want to blend in.</li>
          <li>When you're ready, tap <b>Guess imposter(s)</b> and pick who you think it is.</li>
          <li><b>Wrong?</b> Imposters win. <b>Right?</b> The imposters get one chance to guess the word and steal the win.</li>
        </ol>
      </div>
      <div class="panel howto"><h3>Modes</h3><ul>${MODES.map((m) => `<li><b>${m.icon} ${m.name}</b>: ${m.desc}</li>`).join('')}</ul></div>
      <div class="panel howto"><h3>🎩 Undercover, explained</h3>
        <p style="margin:0 0 8px">Nobody is told they're the imposter. Everyone gets a word, but the imposter's word is <b>close to the real one</b>, not the same.</p>
        <p style="margin:0 0 8px">Example: the crew all get <b>Pancakes</b>, and the imposter gets <b>Waffles</b>. They'll give clues like “syrup” and “breakfast” and fit right in… until someone says “flip” and the imposter says “squares”.</p>
        <p style="margin:0">Listen for the clue that's <i>slightly off</i>. And if everyone else's clues sound odd to you, <b>you</b> might be the undercover one!</p>
      </div>
      <div class="panel howto"><h3>Extra roles (Classic)</h3><p style="margin:0 0 8px">Pick any of these in Classic setup:</p><ul>
        ${EXTRA_ROLES.map((r) => `<li><b>${r.icon} ${r.name}</b> (${r.team}): ${r.desc}</li>`).join('')}
      </ul></div>
      <div class="panel howto"><h3>Fair play</h3><ul>
        <li>Nobody gets stuck being the imposter: after being picked twice in a row, your chance of a third time is very low.</li>
        <li>Words don't repeat until you've worked through the topic.</li>
      </ul></div>
      <div class="panel howto"><h3>Install as an app</h3>
        <p><b>iPhone:</b> open in Safari, tap <b>Share</b> then <b>Add to Home Screen</b>.<br><b>Android:</b> tap the menu ⋮ then <b>Install app</b> / <b>Add to Home screen</b>.</p>
      </div>`;
  },

  mode() {
    const sel = S.flow !== 'online' ? S.settings.mode : S.pendingMode || S.settings.mode;
    return `${topbar('Choose a mode', { back: S.flow === 'local' ? 'home' : S.flow === 'offline' ? 'go:multi' : 'backOnlineMenu' })}
      <p class="center muted" style="margin:0">Tap a mode to open a new case.</p>
      ${modeList(sel, 'pickMode')}`;
  },

  setup() {
    const m = MODE_MAP[S.settings.mode];
    const names = S.names;
    const filled = names.map((n) => n.trim()).filter(Boolean);
    const err = playersError();
    const rows = names.map((n, i) => `
      <div class="player-row">
        <button class="av-btn" data-act="pickAvatar" data-arg="${i}" aria-label="Choose character for seat ${i + 1}">${esc(avatarAt(i))}<span class="seat-badge">${i + 1}</span></button>
        <input id="name-${i}" data-input="name" data-i="${i}" value="${esc(n)}" placeholder="Player ${i + 1}" maxlength="16" autocomplete="off" enterkeyhint="next" />
        <button class="mini-btn" data-act="moveName" data-arg="${i}" data-dir="-1" ${i === 0 ? 'disabled' : ''} aria-label="Move up">▲</button>
        <button class="mini-btn" data-act="moveName" data-arg="${i}" data-dir="1" ${i === names.length - 1 ? 'disabled' : ''} aria-label="Move down">▼</button>
        <button class="mini-btn del" data-act="delName" data-arg="${i}" aria-label="Remove">✕</button>
      </div>`).join('');
    return `${topbar(`${m.icon} ${m.name}`, { back: 'go:mode' })}
      ${steps(1)}
      <div class="intro">
        <h1 class="h-title">Who's playing?</h1>
        <p class="muted">Add names <b>in seating order</b>, going clockwise. Tap a face to change it.</p>
      </div>
      <div class="players">${rows}</div>
      ${names.length < MAX_PLAYERS ? '<button class="btn btn-ghost add-btn" data-act="addName">＋ Add player</button>' : ''}
      <div id="seatPreview">${seatPreview()}</div>
      <div class="sticky-bottom">
        <div class="err" id="setupErr"><span data-filled="${filled.length}"></span>${err ? esc(err) : ''}</div>
        <button class="btn btn-gold" data-act="go" data-arg="rules" ${err ? 'disabled' : ''} id="toRules">Next: rules →</button>
      </div>`;
  },

  rules() {
    const st = S.settings;
    const m = MODE_MAP[st.mode];
    const n = S.names.map((x) => x.trim()).filter(Boolean).length;
    const err = setupError();
    const offline = S.flow === 'offline';
    return `${topbar(`${m.icon} ${m.name}`, { back: 'go:setup' })}
      ${steps(2)}
      <div class="intro">
        <h1 class="h-title">Case rules</h1>
        <p class="muted">${n} players${offline ? ' · 📴 offline game, you\'ll get a code for every phone' : ''}</p>
      </div>
      ${settingsHTML(st, n, true)}
      <div class="sticky-bottom">
        <div class="err">${err ? esc(err) : ''}</div>
        <button class="btn btn-gold" data-act="startLocal" ${err ? 'disabled' : ''}>${offline ? '🔑 Create game code' : '🗂️ Open the case'}</button>
      </div>`;
  },

  reveal() {
    const g = S.game;
    const p = g.players[g.idx];
    const next = g.players[g.idx + 1];
    const card = cardFor(g.round, p.id, (id) => g.players.find((x) => x.id === id).name);
    return `${topbar(`Case file ${g.idx + 1}/${g.players.length}`, { back: 'quit' })}
      <div class="progress-dots">${g.players.map((_, i) => `<i class="${i < g.idx ? 'done' : i === g.idx ? 'cur' : ''}"></i>`).join('')}</div>
      <div class="reveal">
        <div class="pass-to"><div class="kicker">Pass the phone to</div><div class="who"><span class="who-av">${esc(av(p, g.idx))}</span> ${esc(p.name)}</div></div>
        ${cardStage(card, p.name, 'local', g.roundNo)}
      </div>
      <div class="sticky-bottom">
        ${HOLD_BTN}
        <button class="btn btn-gold" data-act="nextReveal" ${g.seen ? '' : 'disabled'}>${next ? `Done, pass to ${esc(next.name)} →` : '🔎 Start the investigation'}</button>
      </div>`;
  },

  discuss() {
    const g = S.game;
    const starter = g.players.find((p) => p.id === g.round.starter);
    return `${topbar(`Round ${g.roundNo}`, { back: 'quit', right: musicBtn() })}
      ${g.blockUsed ? shieldNote(g.players.find((p) => p.id === g.round.protectedId)) : starterBanner(starter.name)}
      ${seatingTable(g.players, g.round.starter, '↻<br>clockwise')}
      ${timerHTML(g.endsAt, g.round.timer)}
      <div class="panel">${TIPS}</div>
      <button class="btn btn-ghost" data-act="peek">👁️ Forgot your word? Check your card</button>
      <div class="sticky-bottom">
        <button class="btn btn-red" data-act="go" data-arg="vote">🔍 Guess imposter${g.round.count === 1 && g.round.mode !== 'mystery' ? '' : 's'}</button>
      </div>`;
  },

  vote() {
    const g = S.game;
    const mystery = g.round.mode === 'mystery';
    const need = g.round.count;
    const k = g.sel.length;
    const ok = mystery || k === need;
    const label = mystery ? (k ? `Accuse ${k} suspect${k > 1 ? 's' : ''}` : 'There are no imposters!') : `Accuse (${k}/${need})`;
    return `${topbar('The accusation', { back: 'go:discuss' })}
      <div class="center">
        <h1 class="typed" style="font-weight:400;font-size:28px">Who's the imposter?</h1>
        <p class="muted" style="margin:6px 0 0">${mystery ? 'Tap everyone you suspect, or nobody if you think there are no imposters.' : `Agree as a group, then tap <b>${need}</b> suspect${need > 1 ? 's' : ''}.`}</p>
      </div>
      ${suspectsGrid(g.players, g.sel)}
      <div class="sticky-bottom">
        <button class="btn btn-red" data-act="accuseLocal" ${ok ? '' : 'disabled'}>⚖️ ${label}</button>
      </div>`;
  },

  blocked() {
    const g = S.game;
    const who = g.players.find((p) => p.id === g.round.protectedId);
    return `${topbar('Objection!')}
      <div class="verdict" style="margin:auto 0">
        <div class="verdict-stamp jest">BLOCKED</div>
        <div style="font-size:64px">🛡️</div>
        <h1>The Bodyguard steps in!</h1>
        <p class="muted" style="margin:0">${esc(who ? who.name : 'That player')} was under protection, so this accusation fails.<br>Keep investigating and vote again. The shield only works once.</p>
      </div>
      <div class="sticky-bottom"><button class="btn btn-gold" data-act="go" data-arg="discuss">🔎 Back to the investigation</button></div>`;
  },

  verdict() {
    const g = S.game;
    const names = g.accused.map((id) => g.players.find((p) => p.id === id).name);
    return `${topbar('Verdict')}
      <div class="verdict">
        <div class="verdict-stamp win">CAUGHT!</div>
        <h1>You found ${names.length > 1 ? 'them' : 'the imposter'}!</h1>
        <div style="display:flex;flex-direction:column;gap:8px;width:100%">${g.accused.map((id, i) => `<div class="reveal-row" style="animation-delay:${0.3 + i * 0.15}s"><span>🦹</span><span class="nm">${esc(g.players.find((p) => p.id === id).name)}</span>${roleTag('imposter', g.round.mode)}</div>`).join('')}</div>
        <p class="muted" style="margin:0">But it's not over. If ${names.length > 1 ? 'they' : esc(names[0])} can guess the secret word, the imposter${names.length > 1 ? 's' : ''} steal the win.</p>
      </div>
      <div class="sticky-bottom">
        <button class="btn btn-gold" data-act="go" data-arg="guess">🦹 ${esc(names.join(' & '))}: guess the word</button>
      </div>`;
  },

  guess() {
    const g = S.game;
    const names = g.accused.map((id) => g.players.find((p) => p.id === id).name);
    return `${topbar('Last chance')}
      <div class="center">
        <div class="kicker">${esc(names.join(' & '))}</div>
        <h1 class="typed" style="font-weight:400;font-size:28px;margin-top:6px">What's the secret word?</h1>
        <p class="muted">One guess only. Type it in, or say it out loud and let the group judge.</p>
      </div>
      <input id="guess" class="guess-input" placeholder="Your guess…" autocomplete="off" autocapitalize="words" maxlength="40" enterkeyhint="done" />
      <button class="btn btn-red" data-act="submitGuessLocal">🎯 Submit guess</button>
      <div class="panel center">
        <div class="muted small" style="margin-bottom:10px">Said it out loud instead?</div>
        <div class="btn-row">
          <button class="btn btn-ghost" data-act="judgeLocal" data-arg="1">✅ Got it</button>
          <button class="btn btn-ghost" data-act="judgeLocal" data-arg="0">❌ Wrong</button>
        </div>
      </div>`;
  },

  results() {
    const g = S.game;
    const r = g.round;
    const scoreRows = g.players.map((p) => ({ name: p.name, avatar: p.avatar, score: S.scores[streakKey(p.name)] || 0 })).sort((a, b) => b.score - a.score);
    return `${topbar('Case report', { back: 'quit' })}${resultsHTML({
      outcome: g.outcome,
      round: { ...r, categoryLabel: `${r.categoryIcon} ${r.categoryName}` },
      players: g.players,
      accused: g.accused,
      points: g.points,
      guess: g.guess,
      scoreRows,
      canOverride: 'overrideLocal',
      footer: `<button class="btn btn-gold" data-act="startLocal">${g.offline ? '🔁 Next case (new round code)' : '🔁 Next case (same players)'}</button>
        <div class="btn-row"><button class="btn btn-ghost" data-act="go" data-arg="setup">⚙️ Edit setup</button><button class="btn btn-ghost" data-act="home">🏠 Home</button></div>
        <button class="btn-link small" data-act="resetScores">Reset leaderboard</button>`,
    })}`;
  },

  // ------------------------------------------------ multi-phone chooser
  multi() {
    return `${topbar('Multiple phones', { back: 'home' })}
      <p class="center muted" style="margin:0">Everyone plays on their own phone.</p>
      <div class="home-actions" style="margin-top:4px">
        <button class="home-card primary" data-act="playOnline"><div class="emoji">📡</div><div><b>Online room</b><small>Join with a room code. Live voting on every phone. Needs internet.</small></div><span class="chev">›</span></button>
        <button class="home-card primary" data-act="hostOffline"><div class="emoji">📴</div><div><b>Host offline game</b><small>No internet needed. Your phone makes a code everyone types in.</small></div><span class="chev">›</span></button>
        <button class="home-card" data-act="go" data-arg="off-join"><div class="emoji">🔑</div><div><b>Join offline game</b><small>Type the code from the host's phone</small></div><span class="chev">›</span></button>
      </div>
      <div class="panel howto"><h3>How offline works</h3>
        <p style="margin:0">Every phone works out the same secret round from the host's code, with nothing sent over the internet. Each phone only needs to have opened Alibi once with a connection (adding it to your home screen is best). After that it works in airplane mode.</p>
      </div>`;
  },

  'off-host'() {
    const g = S.game;
    const url = joinUrl(location.origin, g.code, g.players.map((p) => p.name), g.players.map((p) => p.avatar));
    const me = g.mySeat && g.players.find((p) => p.id === g.mySeat);
    const card = me ? cardFor(g.round, me.id, (id) => g.players.find((x) => x.id === id).name) : null;
    return `${topbar(`Case ${g.roundNo}: game code`, { back: 'quit' })}
      <div class="room-code">
        <div class="lbl">SCAN OR TYPE THIS CODE</div>
        <div class="qr-wrap">${qrSVG(url)}</div>
        <div class="code code-long">${esc(formatSetupCode(g.code))}</div>
        ${g.roundNo > 1 ? `<div class="small" style="margin-top:8px">Already joined? Round code: <b class="typed" style="font-size:22px;letter-spacing:3px">${esc(encodeRound(g.code, g.seed))}</b></div>` : ''}
      </div>
      <p class="help center" style="margin:0">Each player: scan the QR with their camera, or open Alibi → Multiple phones → <b>Join offline game</b> and type the code. Then tap their own name.</p>
      <div class="panel">
        <div class="section-title"><h3>Your card</h3>${me ? `<button class="btn-link small" data-act="offHostSeat" data-arg="">Not ${esc(me.name)}?</button>` : ''}</div>
        ${me ? `<div class="reveal">${cardStage(card, me.name, '', g.roundNo)}${HOLD_BTN}</div>`
          : `<p class="help">Which one are you? (Skip if the host isn't playing.)</p>
             <div class="chips">${g.players.map((p) => `<button class="chip" data-act="offHostSeat" data-arg="${p.id}">${esc(p.avatar)} ${esc(p.name)}</button>`).join('')}</div>`}
      </div>
      <div class="sticky-bottom">
        <button class="btn btn-gold" data-act="offStart">🔎 Everyone has their card: start</button>
      </div>`;
  },

  'off-join'() {
    return `${topbar('Join offline game', { back: 'go:multi' })}
      <p class="center muted" style="margin:0">Type the code shown on the host's phone.</p>
      <input id="offcode" class="code-input code-long" placeholder="XXXX-XXXX-XXXX-XXXX" maxlength="19" autocomplete="off" autocapitalize="characters" spellcheck="false" />
      <button class="btn btn-gold" data-act="offJoin">Join →</button>
      <p class="help center">Tip: scanning the host's QR code with your camera also fills in everyone's names.</p>`;
  },

  'off-guest'() {
    const G = S.guest;
    const players = offlinePlayers(G.n, G.names, G.avatars);
    const me = G.seat && players.find((p) => p.id === G.seat);
    let body;
    if (!me) {
      body = `<div class="center"><div class="kicker">Case ${G.roundNo}</div>
          <h1 class="typed" style="font-weight:400;font-size:28px;margin-top:6px">Which one are you?</h1>
          <p class="muted small">${G.names ? 'Tap your name.' : 'Tap your seat number, counting clockwise from the host\'s first player.'}</p></div>
        <div class="chips" style="justify-content:center">${players.map((p) => `<button class="chip" data-act="offSeat" data-arg="${p.id}" style="font-size:17px;padding:12px 16px">${esc(p.avatar)} ${esc(p.name)}</button>`).join('')}</div>`;
    } else {
      const card = cardFor(G.round, me.id, (id) => players.find((x) => x.id === id).name);
      body = `<div class="reveal">
          <div class="pass-to"><div class="kicker">Case ${G.roundNo} · Agent</div><div class="who"><span class="who-av">${esc(me.avatar)}</span> ${esc(me.name)}</div>
            <button class="btn-link small" data-act="offSeat" data-arg="">Not you?</button></div>
          ${cardStage(card, me.name, '', G.roundNo)}
          ${HOLD_BTN}
        </div>`;
    }
    return `${topbar('Offline game', { back: 'offLeave' })}
      ${body}
      <div class="panel">
        <div class="section-title"><h3>Next case</h3></div>
        <p class="help">When the host starts a new case, type the round code from their phone.</p>
        <div class="btn-row"><input id="roundcode" class="text-input typed" style="text-transform:uppercase;letter-spacing:4px;text-align:center" placeholder="ROUND" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" />
        <button class="btn btn-ghost" style="flex:none;width:auto;min-height:56px" data-act="offNextRound">Go</button></div>
      </div>`;
  },

  // ------------------------------------------------ online
  'online-menu'() {
    const sess = loadSession();
    return `${topbar('Online room', { back: 'go:multi' })}
      <p class="center muted" style="margin:0">Everyone opens this app on their own phone and joins with a room code.</p>
      <div class="panel">
        <div class="section-title"><h3>Your name &amp; character</h3></div>
        <div class="btn-row" style="align-items:center">
          <button class="av-btn big" data-act="pickAvatar" data-arg="me" style="flex:none" aria-label="Choose your character">${esc(S.myAvatar || AVATARS[0])}</button>
          <input id="oname" class="text-input" placeholder="e.g. Sherlock" maxlength="16" value="${esc(S.myName)}" autocomplete="off" data-input="myName" />
        </div>
      </div>
      <button class="btn btn-gold" data-act="hostOnline">🗂️ Host a new game</button>
      <div class="center muted small typed" style="letter-spacing:3px">— OR JOIN A FRIEND —</div>
      <div class="panel" style="display:flex;flex-direction:column;gap:12px">
        <input id="ocode" class="code-input" placeholder="CODE" maxlength="4" autocomplete="off" autocapitalize="characters" value="${esc(S.joinCode)}" data-input="joinCode" />
        <button class="btn btn-ghost" data-act="joinOnline">Join game →</button>
      </div>
      ${sess ? `<button class="btn-link" data-act="rejoin">🔁 Rejoin room ${esc(sess.code)} as ${esc(sess.name)}</button>` : ''}`;
  },

  'o-connecting'() {
    const status = S.on ? S.on.status : '';
    return `${topbar('Room ' + esc(S.on ? S.on.code : ''), { back: 'oLeave' })}
      <div class="waiting" style="margin:auto"><div class="spinner"></div><div>${status === 'reconnecting' ? 'Reconnecting…' : 'Connecting to the room…'}</div></div>`;
  },

  'o-lobby'() {
    const st = S.on.state;
    const me = st.you;
    const host = st.hostId === me;
    const hostP = st.players.find((p) => p.id === st.hostId);
    const settings = normalizeSettings(st.settings);
    const m = MODE_MAP[settings.mode];
    const err = validate(settings, st.players.length);
    const rows = st.players.map((p, i) => `
      <div class="player-row">
        <button class="av-btn" data-act="${p.id === me ? 'pickAvatar' : 'noop'}" data-arg="me" aria-label="Character">${esc(av(p, i))}<span class="seat-badge">${i + 1}</span></button>
        <div class="name-static"><span class="dot ${p.connected ? '' : 'off'}"></span>${esc(p.name)} ${p.id === me ? '<span class="muted small">(you)</span>' : ''} ${p.id === st.hostId ? '<span title="Host">👑</span>' : ''}</div>
        ${host ? `<button class="mini-btn" data-act="oMove" data-arg="${i}" data-dir="-1" ${i === 0 ? 'disabled' : ''}>▲</button>
          <button class="mini-btn" data-act="oMove" data-arg="${i}" data-dir="1" ${i === st.players.length - 1 ? 'disabled' : ''}>▼</button>
          <button class="mini-btn del" data-act="oKick" data-arg="${p.id}" ${p.id === me ? 'disabled' : ''}>✕</button>` : ''}
      </div>`).join('');
    const hostOffline = hostP && !hostP.connected && !host;
    return `${topbar('Lobby', { back: 'oLeave', right: statusPill() })}
      <div class="room-code">
        <div class="lbl">ROOM CODE</div>
        <div class="code">${esc(st.code)}</div>
        <div class="btn-row" style="margin-top:8px"><button class="btn btn-ghost small" data-act="share" style="background:#0002;border-color:#0002;color:var(--paper-ink)">📤 Invite</button><button class="btn btn-ghost small" data-act="copyCode" style="background:#0002;border-color:#0002;color:var(--paper-ink)">📋 Copy link</button></div>
      </div>
      ${hostOffline ? '<button class="btn btn-ghost" data-act="oClaimHost">👑 Host went offline. Take over as host</button>' : ''}
      <button class="mode-pill" data-act="${host ? 'oModeModal' : 'noop'}"><span style="font-size:24px">${m.icon}</span><b>${m.name} mode</b>${host ? '<span class="gold small">Change</span>' : ''}</button>
      <div class="panel">
        <div class="section-title"><h3>Suspects</h3><span class="muted">${st.players.length} joined</span></div>
        <p class="help">${host ? 'Put players <b>in seating order</b> (clockwise) with the arrows.' : 'The host arranges everyone in seating order.'} Tap your own face to change your character.</p>
        <div class="players">${rows}</div>
      </div>
      ${host ? settingsHTML(settings, st.players.length, true) : rulesSummary(settings)}
      <div class="sticky-bottom">
        ${host
          ? `<div class="err">${err ? esc(err) : ''}</div><button class="btn btn-gold" data-act="oStart" ${err ? 'disabled' : ''}>🗂️ Open the case</button>`
          : `<div class="waiting" style="padding:8px"><div class="spinner"></div><div>Waiting for ${esc(hostP ? hostP.name : 'the host')} to start…</div></div>`}
      </div>`;
  },

  'o-reveal'() {
    const st = S.on.state;
    const me = st.players.find((p) => p.id === st.you);
    const host = st.hostId === st.you;
    if (!st.card) return spectator('You joined mid-case. You\'ll be dealt in next round.');
    const ready = st.ready.includes(st.you);
    const seen = S.on.seenRound === st.round.id;
    const inRound = st.players.filter((p) => st.round.playerIds.includes(p.id));
    return `${topbar('Your case file', { back: 'oLeave', right: statusPill() })}
      <div class="reveal">
        <div class="pass-to"><div class="kicker">Agent</div><div class="who"><span class="who-av">${esc(me ? av(me, 0) : '')}</span> ${esc(me ? me.name : '')}</div></div>
        ${cardStage(st.card, me ? me.name : '', 'online', st.roundNo)}
      </div>
      <div class="sticky-bottom">
        ${ready ? '' : HOLD_BTN}
        <div class="who-list">${inRound.map((p) => `<span class="${st.ready.includes(p.id) ? 'ok' : ''}">${st.ready.includes(p.id) ? '✓ ' : ''}${esc(p.name)}</span>`).join('')}</div>
        ${ready ? '<button class="btn btn-ghost" disabled>Waiting for the others…</button>'
          : `<button class="btn btn-gold" data-act="oReady" ${seen ? '' : 'disabled'}>👍 Got it</button>`}
        ${host ? '<button class="btn-link small" data-act="oSend" data-arg="skipReveal">Skip waiting and start the discussion</button>' : ''}
      </div>`;
  },

  'o-discuss'() {
    const st = S.on.state;
    const host = st.hostId === st.you;
    const inRound = st.players.filter((p) => st.round.playerIds.includes(p.id));
    const starter = st.players.find((p) => p.id === st.round.starter) || { name: '?' };
    const hostP = st.players.find((p) => p.id === st.hostId);
    return `${topbar(`Round ${st.roundNo}`, { back: 'oLeave', right: musicBtn() })}
      ${st.blocked ? shieldNote(st.players.find((p) => p.id === st.blocked)) : starterBanner(starter.name, starter.id === st.you)}
      ${seatingTable(inRound, st.round.starter, '↻<br>clockwise')}
      ${timerHTML(st.endsAt, st.round.timer, st.skew)}
      <div class="panel">${TIPS}</div>
      ${st.card ? '<button class="btn btn-ghost" data-act="peekSelf">👁️ Check my card again</button>' : ''}
      <div class="sticky-bottom">
        ${host ? `<button class="btn btn-red" data-act="oSend" data-arg="callVote">🔍 Guess imposter${st.round.voteCount === 1 ? '' : 's'}: start the vote</button>`
          : `<p class="center muted small" style="margin:0">When you're ready, ${esc(hostP ? hostP.name : 'the host')} starts the vote.</p>`}
      </div>`;
  },

  'o-vote'() {
    const st = S.on.state;
    const host = st.hostId === st.you;
    const inRound = st.players.filter((p) => st.round.playerIds.includes(p.id));
    const need = st.round.voteCount;
    const mystery = need == null;
    const tally = tallyVotes(st.votes);
    const k = S.on.sel.length;
    const canVote = !!st.card;
    const ok = mystery || k === need;
    const voted = !!st.myVote;
    return `${topbar('The vote', { back: host ? 'oBackDiscuss' : null, right: statusPill() })}
      <div class="center">
        <h1 class="typed" style="font-weight:400;font-size:28px">Who's the imposter?</h1>
        <p class="muted" style="margin:6px 0 0">${mystery ? 'Tap everyone you suspect, or nobody.' : `Pick <b>${need}</b> suspect${need > 1 ? 's' : ''}.`} Votes are public.</p>
      </div>
      ${suspectsGrid(inRound, S.on.sel, { act: canVote ? 'oToggle' : 'noop', tally })}
      <div class="who-list">${inRound.map((p) => `<span class="${st.voted.includes(p.id) ? 'ok' : ''}">${st.voted.includes(p.id) ? '✓ ' : ''}${esc(p.name)}</span>`).join('')}</div>
      <div class="sticky-bottom">
        ${canVote ? `<button class="btn ${voted ? 'btn-ghost' : 'btn-gold'}" data-act="oVote" ${ok ? '' : 'disabled'}>${voted ? '🔄 Update my vote' : mystery && !k ? '🗳️ Vote: no imposters' : '🗳️ Lock in my vote'}</button>` : ''}
        ${host ? '<button class="btn btn-red" data-act="oAccuseModal">⚖️ Make the final accusation</button>' : '<p class="center muted small" style="margin:0">The host makes the final accusation once everyone has voted.</p>'}
      </div>`;
  },

  'o-guess'() {
    const st = S.on.state;
    const imps = st.round.imposters || [];
    const names = imps.map((id) => (st.players.find((p) => p.id === id) || {}).name || '?');
    const mine = imps.includes(st.you);
    if (mine) {
      return `${topbar('Last chance', { right: statusPill() })}
        <div class="verdict"><div class="verdict-stamp lose">CAUGHT!</div>
          <h1>They found you</h1><p class="muted" style="margin:0">Guess the secret word to steal the win. One shot${imps.length > 1 ? ' (any imposter can answer)' : ''}.</p></div>
        <input id="guess" class="guess-input" placeholder="Your guess…" autocomplete="off" autocapitalize="words" maxlength="40" enterkeyhint="done" />
        <button class="btn btn-red" data-act="oGuess">🎯 Submit guess</button>`;
    }
    return `${topbar('Verdict', { right: statusPill() })}
      <div class="verdict">
        <div class="verdict-stamp win">CAUGHT!</div>
        <h1>You found ${imps.length > 1 ? 'them' : 'the imposter'}!</h1>
        <div style="display:flex;flex-direction:column;gap:8px;width:100%">${names.map((n, i) => `<div class="reveal-row" style="animation-delay:${0.3 + i * 0.15}s"><span>🦹</span><span class="nm">${esc(n)}</span>${roleTag('imposter', st.round.mode)}</div>`).join('')}</div>
        <div class="waiting"><div class="spinner"></div><div>${esc(names.join(' & '))} ${imps.length > 1 ? 'are' : 'is'} guessing the secret word…</div></div>
      </div>`;
  },

  'o-results'() {
    const st = S.on.state;
    const host = st.hostId === st.you;
    const r = st.round;
    const inRound = st.players.filter((p) => r.playerIds.includes(p.id));
    const scoreRows = st.players.map((p) => ({ name: p.name, avatar: p.avatar, score: p.score || 0 })).sort((a, b) => b.score - a.score);
    const hostP = st.players.find((p) => p.id === st.hostId);
    return `${topbar('Case report', { back: 'oLeave', right: statusPill() })}${resultsHTML({
      outcome: st.outcome,
      round: { ...r, categoryLabel: r.categoryName },
      players: inRound,
      accused: st.accused,
      points: st.points,
      guess: st.guess,
      scoreRows,
      canOverride: host ? 'oOverride' : null,
      footer: host
        ? `<button class="btn btn-gold" data-act="oSend" data-arg="again">🔁 Next case</button>
           <button class="btn btn-ghost" data-act="oSend" data-arg="lobby">⚙️ Back to lobby (change settings)</button>`
        : `<p class="center muted small" style="margin:0">Waiting for ${esc(hostP ? hostP.name : 'the host')} to start the next case…</p>`,
    })}`;
  },
};

function musicBtn() {
  return `<button class="icon-btn" data-act="toggleMusic" aria-label="${musicEnabled() ? 'Mute music' : 'Play music'}">${musicEnabled() ? '🎵' : '🔇'}</button>`;
}

function starterBanner(name, isYou = false) {
  return `<div class="starter-banner">
    <div class="kicker">The investigation begins</div>
    <div class="starter-mic">🎙️</div>
    <div class="starter-name">${isYou ? 'You go first!' : `${esc(name)} goes first`}</div>
    <div class="starter-sub">Say your word, then pass it on <b>clockwise ↻</b> around the table</div>
  </div>`;
}

function shieldNote(p) {
  return `<div class="starter-banner">
    <div class="kicker">Objection!</div>
    <div class="starter-mic">🛡️</div>
    <div class="starter-name" style="font-size:26px">Accusation blocked</div>
    <div class="starter-sub">The Bodyguard protected <b>${esc(p ? p.name : '?')}</b>. Keep talking, then vote again. The shield is used up.</div>
  </div>`;
}

function spectator(msg) {
  return `${topbar('Spectating', { back: 'oLeave', right: statusPill() })}<div class="waiting" style="margin:auto"><div style="font-size:48px">🍿</div><div>${esc(msg)}</div></div>`;
}

function statusPill() {
  const s = S.on ? S.on.status : '';
  if (s === 'online') return `<span class="status-pill"><span class="dot"></span>${esc(S.on.code)}</span>`;
  return `<span class="status-pill"><span class="dot off"></span>${s === 'reconnecting' ? 'Offline' : '…'}</span>`;
}

function tallyVotes(votes) {
  const t = {};
  for (const arr of Object.values(votes || {})) for (const id of arr) t[id] = (t[id] || 0) + 1;
  return t;
}

function topVoted(st) {
  const tally = tallyVotes(st.votes);
  const ids = Object.keys(tally).sort((a, b) => tally[b] - tally[a]);
  const need = st.round.voteCount;
  if (need == null) {
    const voters = Object.keys(st.votes).length || 1;
    return ids.filter((id) => tally[id] > voters / 2);
  }
  return ids.slice(0, need);
}

function qrSVG(text) {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  return `<svg class="qr" viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges" role="img" aria-label="QR code to join"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="#111"/></svg>`;
}

function joinOffline(code, names, avatars) {
  const d = decodeSetup(code);
  const sameGame = S.guest && S.guest.code === d.code;
  S.guest = {
    code: d.code, settings: d.settings, n: d.n, seed: d.seed,
    names: names && names.length === d.n ? names : (S.guest && S.guest.n === d.n ? S.guest.names : null),
    avatars: avatars && avatars.length === d.n ? avatars : (S.guest && S.guest.n === d.n ? S.guest.avatars : null),
    seat: sameGame ? S.guest.seat : null,
    roundNo: sameGame ? S.guest.roundNo : 1,
  };
  S.guest.round = offlineRound(offlinePlayers(d.n, S.guest.names, S.guest.avatars), d.settings, d.seed);
  saveGuest();
  go('off-guest');
}

function saveGuest() {
  const G = S.guest;
  store.set('guest', { code: G.code, names: G.names, avatars: G.avatars, seat: G.seat, seed: G.seed, roundNo: G.roundNo });
}

// ---------------------------------------------------------------- modals
function modalHTML() {
  const m = S.modal;
  let body = '';
  if (m.type === 'peek') {
    const g = S.game;
    if (m.who == null) {
      body = `<h2 class="typed" style="font-weight:400">Who needs a reminder?</h2>
        <p class="muted small" style="margin:0">Pick your name, then hold to see your card. Nobody else look!</p>
        <div class="chips">${g.players.map((p) => `<button class="chip" data-act="peekWho" data-arg="${p.id}">${esc(p.name)}</button>`).join('')}</div>`;
    } else {
      const p = g.players.find((x) => x.id === m.who);
      body = `<div class="reveal">${cardStage(cardFor(g.round, p.id, (id) => g.players.find((x) => x.id === id).name), p.name, '', g.roundNo)}${HOLD_BTN}</div>`;
    }
  } else if (m.type === 'peekSelf') {
    const st = S.on.state;
    const me = st.players.find((p) => p.id === st.you);
    body = `<div class="reveal">${cardStage(st.card, me ? me.name : '', '', st.roundNo)}${HOLD_BTN}</div>`;
  } else if (m.type === 'mode') {
    body = `<h2 class="typed" style="font-weight:400">Choose a mode</h2>${modeList(S.on.state.settings.mode, 'oPickMode')}`;
  } else if (m.type === 'accuse') {
    const st = S.on.state;
    const inRound = st.players.filter((p) => st.round.playerIds.includes(p.id));
    const need = st.round.voteCount;
    const ok = need == null || m.sel.length === need;
    body = `<h2 class="typed" style="font-weight:400">Final accusation</h2>
      <p class="muted small" style="margin:0">Pre-selected from the votes. Adjust if the group agrees on someone else.${need ? ` Pick ${need}.` : ' Pick none if you think there are no imposters.'}</p>
      ${suspectsGrid(inRound, m.sel, { act: 'accuseToggle', tally: tallyVotes(st.votes) })}
      <button class="btn btn-red" data-act="oAccuse" ${ok ? '' : 'disabled'}>⚖️ Accuse${m.sel.length ? '' : ' no one'}</button>`;
  } else if (m.type === 'avatar') {
    const current = m.target === 'me' ? (S.myAvatar || AVATARS[0]) : avatarAt(+m.target);
    const who = m.target === 'me' ? 'yourself' : (S.names[+m.target] || '').trim() || `seat ${+m.target + 1}`;
    body = `<h2 class="typed" style="font-weight:400">Pick a character for ${esc(who)}</h2>
      <div class="av-grid">${AVATARS.map((a) => `<button class="av-pick ${a === current ? 'on' : ''}" data-act="setAvatar" data-arg="${a}">${a}</button>`).join('')}</div>`;
  } else if (m.type === 'ios') {
    body = `<h2 class="typed" style="font-weight:400">Add to Home Screen</h2>
      <ol class="tips" style="list-style:decimal;padding-left:20px">
        <li>Open this page in <b>Safari</b>.</li>
        <li>Tap the <b>Share</b> button (square with an arrow).</li>
        <li>Scroll down and tap <b>Add to Home Screen</b>.</li>
        <li>Tap <b>Add</b>. Alibi now opens full screen like an app.</li>
      </ol>`;
  }
  return `<div class="modal-back" data-act="closeModal"><div class="modal" data-stop="1">${body}
    <button class="btn btn-ghost" data-act="closeModal">Close</button></div></div>`;
}

// ---------------------------------------------------------------- local game logic
function steps(cur) {
  const items = ['Players', 'Rules'];
  return `<div class="steps">${items.map((t, i) => `<span class="${i + 1 === cur ? 'on' : i + 1 < cur ? 'done' : ''}"><i>${i + 1 < cur ? '✓' : i + 1}</i>${t}</span>`).join('<b></b>')}</div>`;
}

function playersError() {
  const names = S.names.map((n) => n.trim()).filter(Boolean);
  const keys = names.map(streakKey);
  if (names.length < MIN_PLAYERS) return `Add at least ${MIN_PLAYERS} players (${names.length} so far).`;
  if (new Set(keys).size !== keys.length) return 'Two players have the same name.';
  return null;
}

function setupError() {
  const names = S.names.map((n) => n.trim()).filter(Boolean);
  const keys = names.map(streakKey);
  if (new Set(keys).size !== keys.length) return 'Two players have the same name.';
  return validate(S.settings, names.length);
}

function saveSettings() { store.set('settings', S.settings); }

function startLocal() {
  if (S.screen === 'rules' || S.screen === 'setup') { const e = setupError(); if (e) { toast(e); return; } }
  const seated = S.names.map((n, i) => ({ name: n.trim(), avatar: avatarAt(i) })).filter((p) => p.name);
  const players = seated.map((p, i) => ({ id: 'p' + i, name: p.name, avatar: p.avatar }));
  const offline = S.flow === 'offline';
  let round;
  let seed = null;
  if (offline) ({ seed, round } = chooseSeed(players, S.settings, S.streaks, S.recent));
  else round = createRound(players, S.settings, { streaks: S.streaks, recent: S.recent });
  S.streaks = updateStreaks(S.streaks, players, round);
  S.recent = pushRecent(S.recent, round.word);
  store.set('streaks', S.streaks);
  store.set('recent', S.recent);
  store.set('names', S.names);
  S.game = {
    players, round, idx: 0, seen: false, sel: [], accused: [], outcome: null, guess: null, points: null, endsAt: null,
    roundNo: (S.game ? S.game.roundNo : 0) + 1,
    offline,
    seed,
    code: offline ? encodeSetup(S.settings, players.length, seed) : null,
    mySeat: null,
  };
  if (offline) {
    const mine = players.find((p) => streakKey(p.name) === streakKey(S.myName));
    S.game.mySeat = mine ? mine.id : null;
  }
  keepAwake();
  go(offline ? 'off-host' : 'reveal');
}

function finishLocal(outcome) {
  const g = S.game;
  g.outcome = outcome;
  g.points = scoreRound(g.round, outcome);
  for (const p of g.players) {
    const k = streakKey(p.name);
    if (g.points[p.id]) S.scores[k] = (S.scores[k] || 0) + g.points[p.id];
  }
  store.set('scores', S.scores);
  go('results');
}

function undoLocalPoints() {
  const g = S.game;
  if (!g.points) return;
  for (const p of g.players) {
    const k = streakKey(p.name);
    if (g.points[p.id]) S.scores[k] = (S.scores[k] || 0) - g.points[p.id];
  }
}

// ---------------------------------------------------------------- online logic
function startOnline(code, name, mode) {
  if (S.on && S.on.client) S.on.client.close();
  S.on = { code, state: null, status: 'connecting', sel: [], pendingMode: mode || null, seenRound: null, lastPhaseKey: null };
  const on = S.on;
  on.client = new OnlineClient({
    code,
    name,
    avatar: S.myAvatar || undefined,
    onState(st) {
      if (S.on !== on) return;
      const phaseKey = st.phase + ':' + (st.round ? st.round.id : '');
      if (phaseKey !== on.lastPhaseKey) {
        on.sel = st.myVote ? st.myVote.slice() : [];
        if (on.lastPhaseKey && S.modal && S.modal.type !== 'mode') S.modal = null;
        if (st.phase === 'reveal') vibrate(30);
        on.lastPhaseKey = phaseKey;
      }
      if (S.modal && S.modal.type === 'mode' && st.phase !== 'lobby') S.modal = null;
      on.state = st;
      if (on.pendingMode && st.hostId === st.you) {
        on.client.send({ t: 'settings', settings: { ...S.settings, mode: on.pendingMode } });
        on.state.settings = normalizeSettings({ ...S.settings, mode: on.pendingMode });
        on.pendingMode = null;
      }
      if (st.phase !== 'lobby') keepAwake();
      render();
    },
    onStatus(s) { if (S.on !== on) return; on.status = s; render(); },
    onError(msg, fatal) {
      toast(msg);
      if (fatal && S.on === on) { S.on = null; history.replaceState(null, '', '/'); go('online-menu'); }
    },
    onKicked() { toast('You were removed from the room.'); S.on = null; history.replaceState(null, '', '/'); go('home'); },
  });
  history.replaceState(null, '', `/?room=${code}`);
  S.screen = 'online';
  S.modal = null;
  render();
}

function leaveOnline() {
  if (S.on && S.on.client) S.on.client.leave();
  S.on = null;
  history.replaceState(null, '', '/');
  go('home');
}

function oSettings(patch) {
  const st = S.on.state;
  const merged = normalizeSettings({ ...st.settings, ...patch });
  st.settings = merged;
  S.settings = normalizeSettings({ ...S.settings, ...patch });
  saveSettings();
  S.on.client.send({ t: 'settings', settings: merged });
  render();
}

function updateSettings(patch) {
  if (S.screen === 'online') { oSettings(patch); return; }
  S.settings = normalizeSettings({ ...S.settings, ...patch });
  saveSettings();
  render();
}

// ---------------------------------------------------------------- actions
const A = {
  noop() {},
  go(el) { go(el.dataset.arg); },
  home() { S.game = null; go('home'); },
  quit() { if (confirm('End this case and go home?')) { S.game = null; go('home'); } },
  closeModal() { S.modal = null; render(); },

  playLocal() { S.flow = 'local'; go('mode'); },
  toggleSound() { setSound(!soundEnabled()); render(); },
  toggleMusic() {
    setMusic(!musicEnabled());
    if (musicEnabled()) unlock();
    render();
    toast(musicEnabled() ? '🎵 Music on (plays during the discussion)' : '🔇 Music off');
  },
  toggleVibe() { setVibe(!vibeEnabled()); render(); },
  playOnline() {
    if (!navigator.onLine) toast("📴 You look offline. Online rooms need internet, so try an offline game.");
    go('online-menu');
  },
  backOnlineMenu() { go('online-menu'); },
  async install() {
    if (S.installEvt) {
      S.installEvt.prompt();
      try { await S.installEvt.userChoice; } catch { /* */ }
      S.installEvt = null;
      render();
    } else { S.modal = { type: 'ios' }; render(); }
  },

  pickMode(el) {
    const mode = el.dataset.arg;
    if (S.flow !== 'online') {
      S.settings = normalizeSettings({ ...S.settings, mode });
      saveSettings();
      go('setup');
    } else {
      hostCreate(mode);
    }
  },

  // setup
  addName() {
    if (S.names.length >= MAX_PLAYERS) return;
    S.names.push('');
    // Give the new seat a character nobody else has yet.
    const used = new Set(S.names.map((_, i) => avatarAt(i)));
    S.avatars[S.names.length - 1] = AVATARS.find((a) => !used.has(a)) || defaultAvatar(S.names.length - 1);
    store.set('avatars', S.avatars);
    store.set('names', S.names);
    render();
    const el = document.getElementById(`name-${S.names.length - 1}`);
    if (el) el.focus();
  },
  delName(el) {
    const i = +el.dataset.arg;
    S.names.splice(i, 1);
    S.avatars = S.names.map((_, k) => avatarAt(k >= i ? k + 1 : k));
    store.set('avatars', S.avatars);
    if (S.names.length < 1) S.names.push('');
    store.set('names', S.names);
    render();
  },
  moveName(el) {
    const i = +el.dataset.arg;
    const j = i + +el.dataset.dir;
    if (j < 0 || j >= S.names.length) return;
    [S.names[i], S.names[j]] = [S.names[j], S.names[i]];
    const ai = avatarAt(i);
    S.avatars[i] = avatarAt(j);
    S.avatars[j] = ai;
    store.set('avatars', S.avatars);
    store.set('names', S.names);
    render();
  },
  impDelta(el) { updateSettings({ imposters: curSettings().imposters + +el.dataset.arg }); },
  setSetting(el) {
    const key = el.dataset.key;
    let v = el.dataset.arg;
    if (key === 'timer') v = +v;
    updateSettings({ [key]: v });
  },
  toggleRole(el) {
    const st = curSettings();
    updateSettings({ roles: { ...st.roles, [el.dataset.arg]: !st.roles[el.dataset.arg] } });
  },
  toggleKnow() { updateSettings({ knowEachOther: !curSettings().knowEachOther }); },
  toggleCat(el) {
    const id = el.dataset.arg;
    const cats = curSettings().categories;
    updateSettings({ categories: cats.includes(id) ? cats.filter((c) => c !== id) : [...cats, id] });
  },
  catsAll() { updateSettings({ categories: CATEGORIES.map((c) => c.id) }); },
  catsNone() { updateSettings({ categories: [] }); },
  startLocal() { startLocal(); },

  // reveal + play
  nextReveal() {
    const g = S.game;
    if (!g.seen) return;
    if (g.idx < g.players.length - 1) {
      g.idx += 1;
      g.seen = false;
      vibrate(20);
      render();
    } else {
      g.endsAt = g.round.timer ? Date.now() + g.round.timer * 1000 : null;
      go('discuss');
    }
  },
  peek() { S.modal = { type: 'peek', who: null }; render(); },
  peekWho(el) { S.modal = { type: 'peek', who: el.dataset.arg }; render(); },
  toggleSuspect(el) {
    const g = S.game;
    const id = el.dataset.arg;
    if (g.sel.includes(id)) g.sel = g.sel.filter((x) => x !== id);
    else {
      if (g.round.mode !== 'mystery' && g.sel.length >= g.round.count) g.sel.shift();
      g.sel.push(id);
    }
    render();
  },
  accuseLocal() {
    const g = S.game;
    const res = resolveAccusation(g.round, g.sel, { blockUsed: g.blockUsed });
    if (res.type === 'blocked') {
      g.blockUsed = true;
      g.sel = [];
      go('blocked');
      return;
    }
    g.accused = g.sel.slice();
    if (res.type === 'guess') go('verdict');
    else finishLocal(res);
  },
  submitGuessLocal() {
    const el = document.getElementById('guess');
    const word = (el && el.value.trim()) || '';
    if (!word) { toast('Type a guess first'); return; }
    const right = checkGuess(word, S.game.round.word);
    S.game.guess = { word, right };
    finishLocal(finalOutcomeAfterGuess(right));
  },
  judgeLocal(el) {
    const right = el.dataset.arg === '1';
    S.game.guess = { word: '', right };
    finishLocal(finalOutcomeAfterGuess(right));
  },
  overrideLocal(el) {
    const right = el.dataset.arg === '1';
    undoLocalPoints();
    S.game.guess = { ...S.game.guess, right };
    finishLocal(finalOutcomeAfterGuess(right));
  },
  resetScores() {
    if (!confirm('Reset the leaderboard?')) return;
    S.scores = {};
    store.set('scores', S.scores);
    render();
  },

  pickAvatar(el) { S.modal = { type: 'avatar', target: el.dataset.arg }; render(); },
  setAvatar(el) {
    const a = el.dataset.arg;
    const t = S.modal.target;
    S.modal = null;
    vibrate(10);
    if (t === 'me') {
      S.myAvatar = a;
      store.set('myAvatar', a);
      if (S.screen === 'online' && S.on && S.on.client) {
        const me = S.on.state && S.on.state.players.find((p) => p.id === S.on.state.you);
        if (me) me.avatar = a;
        S.on.client.send({ t: 'avatar', avatar: a });
      }
    } else {
      S.avatars[+t] = a;
      store.set('avatars', S.avatars);
    }
    render();
  },

  // offline multi-phone
  hostOffline() {
    S.flow = 'offline';
    go('mode');
  },
  offHostSeat(el) {
    S.game.mySeat = el.dataset.arg || null;
    const me = S.game.players.find((p) => p.id === S.game.mySeat);
    if (me) { S.myName = me.name; store.set('myName', S.myName); }
    render();
  },
  offStart() {
    const g = S.game;
    g.endsAt = g.round.timer ? Date.now() + g.round.timer * 1000 : null;
    go('discuss');
  },
  offJoin() {
    const v = document.getElementById('offcode').value;
    try { joinOffline(v, null); } catch (e) { toast(e.message); }
  },
  offSeat(el) {
    const id = el.dataset.arg || null;
    if (!id && !confirm('Pick a different player? Only do this if you tapped the wrong name.')) return;
    S.guest.seat = id;
    saveGuest();
    render();
  },
  offNextRound() {
    const el = document.getElementById('roundcode');
    try {
      const seed = decodeRound(S.guest.code, el.value);
      if (seed === S.guest.seed) { toast("That's the current case's code"); return; }
      S.guest.seed = seed;
      S.guest.roundNo += 1;
      S.guest.round = offlineRound(offlinePlayers(S.guest.n, S.guest.names, S.guest.avatars), S.guest.settings, seed);
      saveGuest();
      el.value = '';
      vibrate(30);
      toast(`Case ${S.guest.roundNo}: hold to see your new card`);
      lastScreen = null;
      render();
    } catch (e) { toast(e.message); }
  },
  offLeave() {
    if (!confirm('Leave this offline game?')) return;
    S.guest = null;
    store.set('guest', null);
    go('home');
  },

  // online
  async hostOnline() {
    const name = S.myName.trim();
    if (!name) { toast('Enter your name first'); document.getElementById('oname')?.focus(); return; }
    S.flow = 'online';
    go('mode');
  },
  async joinOnline() {
    const name = S.myName.trim();
    const code = S.joinCode.trim().toUpperCase();
    if (!name) { toast('Enter your name first'); document.getElementById('oname')?.focus(); return; }
    if (!/^[A-Z]{4}$/.test(code)) { toast('Room codes are 4 letters'); return; }
    try {
      const st = await roomStatus(code);
      if (!st.exists) { toast(`No room called ${code}`); return; }
    } catch { toast('No connection to the server'); return; }
    const sess = loadSession();
    if (sess && sess.code !== code) clearSession();
    startOnline(code, name);
  },
  async rejoin() {
    const sess = loadSession();
    if (!sess) return;
    try {
      const st = await roomStatus(sess.code);
      if (!st.exists) { clearSession(); toast('That room has closed'); render(); return; }
    } catch { toast('No connection to the server'); return; }
    startOnline(sess.code, sess.name);
  },
  oLeave() { if (confirm('Leave this room?')) leaveOnline(); },
  oSend(el) { S.on.client.send({ t: el.dataset.arg }); },
  oModeModal() { S.modal = { type: 'mode' }; render(); },
  oPickMode(el) { S.modal = null; oSettings({ mode: el.dataset.arg }); },
  oMove(el) {
    const st = S.on.state;
    const ids = st.players.map((p) => p.id);
    const i = +el.dataset.arg;
    const j = i + +el.dataset.dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    st.players = ids.map((id) => st.players.find((p) => p.id === id));
    S.on.client.send({ t: 'order', order: ids });
    render();
  },
  oKick(el) {
    const p = S.on.state.players.find((x) => x.id === el.dataset.arg);
    if (p && confirm(`Remove ${p.name} from the room?`)) S.on.client.send({ t: 'kick', pid: p.id });
  },
  oClaimHost() { S.on.client.send({ t: 'claimHost' }); },
  oStart() { S.on.client.send({ t: 'start' }); },
  oReady() {
    if (S.on.seenRound !== S.on.state.round.id) { toast('Hold the button to see your card first'); return; }
    S.on.client.send({ t: 'ready' });
  },
  peekSelf() { S.modal = { type: 'peekSelf' }; render(); },
  oBackDiscuss() { S.on.client.send({ t: 'backToDiscuss' }); },
  oToggle(el) {
    const on = S.on;
    const id = el.dataset.arg;
    const need = on.state.round.voteCount;
    if (on.sel.includes(id)) on.sel = on.sel.filter((x) => x !== id);
    else {
      if (need != null && on.sel.length >= need) on.sel.shift();
      on.sel.push(id);
    }
    render();
  },
  oVote() { S.on.client.send({ t: 'vote', targets: S.on.sel }); vibrate(30); toast('Vote locked in'); },
  oAccuseModal() { S.modal = { type: 'accuse', sel: topVoted(S.on.state) }; render(); },
  accuseToggle(el) {
    const m = S.modal;
    const id = el.dataset.arg;
    const need = S.on.state.round.voteCount;
    if (m.sel.includes(id)) m.sel = m.sel.filter((x) => x !== id);
    else {
      if (need != null && m.sel.length >= need) m.sel.shift();
      m.sel.push(id);
    }
    render();
  },
  oAccuse() {
    S.on.client.send({ t: 'accuse', targets: S.modal.sel });
    S.modal = null;
    render();
  },
  oGuess() {
    const el = document.getElementById('guess');
    const word = (el && el.value.trim()) || '';
    if (!word) { toast('Type a guess first'); return; }
    S.on.client.send({ t: 'guess', word });
  },
  oOverride(el) { S.on.client.send({ t: 'override', right: el.dataset.arg === '1' }); },
  async share() {
    const url = `${location.origin}/?room=${S.on.state.code}`;
    const text = `Join my ${APP_NAME} game! Room code: ${S.on.state.code}`;
    if (navigator.share) { try { await navigator.share({ title: APP_NAME, text, url }); } catch { /* cancelled */ } } else A.copyCode();
  },
  async copyCode() {
    const url = `${location.origin}/?room=${S.on.state.code}`;
    try { await navigator.clipboard.writeText(url); toast('Invite link copied'); } catch { toast(`Room code: ${S.on.state.code}`); }
  },
};

async function hostCreate(mode) {
  S.pendingMode = mode;
  try {
    toast('Creating room…');
    const code = await createRoom();
    clearSession();
    startOnline(code, S.myName.trim(), mode);
  } catch (e) {
    toast(e.message || 'Could not create a room');
  }
}

// ---------------------------------------------------------------- sounds for taps
const SILENT = new Set(['toggleSound', 'toggleVibe', 'toggleMusic', 'noop', 'closeModal']);
function clickSound(act, el) {
  if (SILENT.has(act) || el.classList.contains('modal-back')) return;
  if (['toggleSuspect', 'oToggle', 'accuseToggle'].includes(act)) {
    if (el.classList.contains('on')) play.unstamp(); else { play.stamp(); vibrate(25); }
    return;
  }
  if (act === 'accuseLocal' || act === 'oAccuse' || act === 'oVote') { play.stamp(); vibrate([50, 30, 50]); return; }
  if (act === 'nextReveal' || act === 'offStart') { play.next(); return; }
  play.tap();
}
document.addEventListener('pointerdown', unlock, { capture: true });

// ---------------------------------------------------------------- events
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  // Clicking inside a modal shouldn't close it via the backdrop.
  if (el.classList.contains('modal-back') && e.target.closest('[data-stop]')) return;
  if (el.disabled) return;
  let act = el.dataset.act;
  clickSound(act, el);
  if (act.startsWith('go:')) { go(act.slice(3)); return; }
  if (A[act]) A[act](el, e);
});

document.addEventListener('input', (e) => {
  const el = e.target;
  const kind = el.dataset.input;
  if (kind === 'name') {
    S.names[+el.dataset.i] = el.value;
    store.set('names', S.names);
    // Update live bits without stealing focus.
    const err = playersError();
    const errEl = document.getElementById('setupErr');
    if (errEl) errEl.innerHTML = `<span data-filled="${S.names.filter((n) => n.trim()).length}"></span>${esc(err || '')}`;
    const btn = document.getElementById('toRules');
    if (btn) btn.disabled = !!err;
    const prev = document.getElementById('seatPreview');
    if (prev) prev.innerHTML = seatPreview();
  } else if (kind === 'myName') {
    S.myName = el.value;
    store.set('myName', S.myName);
  } else if (el.id === 'offcode' || el.id === 'roundcode') {
    const raw = cleanCode(el.value);
    el.value = el.id === 'offcode' && raw.length > 4 ? formatSetupCode(raw).replace(/-+$/, '') : raw;
  } else if (kind === 'joinCode') {
    el.value = el.value.toUpperCase().replace(/[^A-Z]/g, '');
    S.joinCode = el.value;
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const el = e.target;
  if (el.dataset && el.dataset.input === 'name') {
    e.preventDefault();
    const i = +el.dataset.i;
    if (i === S.names.length - 1) A.addName();
    else document.getElementById(`name-${i + 1}`)?.focus();
  } else if (el.id === 'guess') {
    e.preventDefault();
    (S.screen === 'online' ? A.oGuess : A.submitGuessLocal)();
  } else if (el.id === 'ocode') {
    A.joinOnline();
  } else if (el.id === 'offcode') {
    A.offJoin();
  } else if (el.id === 'roundcode') {
    A.offNextRound();
  }
});

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  S.installEvt = e;
  if (S.screen === 'home') render();
});

const LOGO_INNER = `
  <defs><linearGradient id="lg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3cd7a"/><stop offset="1" stop-color="#c8913a"/></linearGradient></defs>
  <path d="M22 44 Q60 30 98 44 L92 52 Q60 44 28 52 Z" fill="url(#lg)"/>
  <path d="M36 44 Q38 18 60 18 Q82 18 84 44 Z" fill="url(#lg)"/>
  <rect x="36" y="38" width="48" height="6" fill="#8f2d2a"/>
  <circle cx="54" cy="74" r="20" fill="none" stroke="url(#lg)" stroke-width="7"/>
  <circle cx="54" cy="74" r="14" fill="#0e131f" opacity=".6"/>
  <text x="54" y="82" text-anchor="middle" font-family="Georgia, serif" font-weight="700" font-size="22" fill="#f3cd7a">?</text>
  <line x1="68" y1="88" x2="88" y2="108" stroke="url(#lg)" stroke-width="9" stroke-linecap="round"/>`;

// A join link opened while the app is already open in this tab.
window.addEventListener('hashchange', () => {
  const join = parseJoinHash(location.hash);
  if (!join) return;
  history.replaceState(null, '', '/');
  try { joinOffline(join.code, join.names, join.avatars); } catch (e) { toast(e.message); }
});

// ---------------------------------------------------------------- boot
(function boot() {
  const join = parseJoinHash(location.hash);
  if (join) {
    history.replaceState(null, '', '/');
    try { joinOffline(join.code, join.names, join.avatars); return; } catch (e) { setTimeout(() => toast(e.message), 300); }
  }
  const saved = store.get('guest', null);
  if (saved && saved.code) {
    try {
      const d = decodeSetup(saved.code);
      S.guest = { code: d.code, settings: d.settings, n: d.n, seed: saved.seed ?? d.seed, names: saved.names, avatars: saved.avatars || null, seat: saved.seat, roundNo: saved.roundNo || 1 };
      S.guest.round = offlineRound(offlinePlayers(d.n, S.guest.names, S.guest.avatars), d.settings, S.guest.seed);
    } catch { store.set('guest', null); }
  }
  const params = new URLSearchParams(location.search);
  const room = (params.get('room') || '').toUpperCase();
  if (/^[A-Z]{4}$/.test(room)) {
    const sess = loadSession();
    if (sess && sess.code === room) { A.rejoin(); render(); }
    else { S.joinCode = room; S.screen = 'online-menu'; }
  }
  if (S.screen !== 'online') render();
  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => { reg.update().catch(() => {}); })
      .catch(() => {});
    // Re-check once the new worker takes control and has filled its cache.
    navigator.serviceWorker.addEventListener('controllerchange', () => setTimeout(checkOfflineReady, 500));
    navigator.serviceWorker.addEventListener('message', (e) => { if (e.data === 'cached') checkOfflineReady(); });
    navigator.serviceWorker.ready.then(() => setTimeout(checkOfflineReady, 300));
    setTimeout(checkOfflineReady, 4000);
  } else {
    offlineReady = false;
  }
})();
