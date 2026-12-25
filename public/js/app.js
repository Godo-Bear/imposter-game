import {
  APP_NAME, MODES, MODE_MAP, ROLES, EXTRA_ROLES, MIN_PLAYERS, MAX_PLAYERS, extraRoleCount,
  normalizeSettings, validate, maxImposters, createRound, AVATARS, defaultAvatar, cleanAvatar, cardFor, resolveAccusation,
  finalOutcomeAfterGuess, outcomeText, scoreRound, updateStreaks, pushRecent, checkGuess, streakKey,
  drawTurn, drawOrder, playerSecrets, BOARD_SIZE, boardCell, isPackId, withoutPacks, teamOf, teamOutcome, clueTurn,
  NIGHT_LENGTHS,
} from './shared/game.js';
import { newNight, nightMode, nightSettings, nightError, recordRound, nightAwards, sideIcon } from './shared/night.js';
import { PACK_ICONS, PACK_LIMITS, parseWordLines, screenWords, checkPackMeta, wordKey } from './shared/packs-core.js';
import * as Packs from './packs.js';
import { CATEGORIES } from './shared/words.js';
import { categoriesFor, LANGS } from './shared/bank.js';
import { OnlineClient, createRoom, roomStatus, loadSession, clearSession } from './online.js';
import {
  encodeSetup, decodeSetup, formatSetupCode, encodeRound, decodeRound, offlinePlayers, offlineRound,
  chooseSeed, joinUrl, parseJoinHash, cleanCode,
} from './shared/offline-code.js';
import qrcode from './vendor/qrcode.js';
import { play, vibrate, unlock, setSound, setVibe, soundEnabled, vibeEnabled, canVibrate, musicEnabled, setMusic, startMusic, stopMusic, setMusicStyle, previewMusic } from './sfx.js';
import { THEMES, THEME_MAP } from './themes.js';
import { caseIntro, accusationReveal, guessReveal, storyOpen, setStoryTranslator } from './story.js';
import { DrawBoard, inkFor, paint } from './draw.js';
import { UI_LANGS, makeT, translateText, translateDOM } from './shared/i18n.js';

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
  night: null, // pass & play game night in progress
  packs: { tab: 'popular', q: '', lang: null, list: null, loading: false, error: null, ret: 'rules', more: false },
  pack: null, // pack being viewed: { id, data, loading, error }
  newPack: null, // pack being made
  tv: null, // this screen is a TV for an online room
};

const $app = document.getElementById('app');

// ---------------------------------------------------------------- language
const guessLang = () => { const l = (navigator.language || 'en').slice(0, 2); return UI_LANGS.some((x) => x.id === l) ? l : 'en'; };
let uiLang = UI_LANGS.some((x) => x.id === localStorage.getItem('sus.lang')) ? localStorage.getItem('sus.lang') : guessLang();
let t = makeT(uiLang);
const tr = (text) => (uiLang === 'en' ? text : translateText(String(text), uiLang) ?? text);
const ask = (msg) => confirm(tr(msg));
function setUiLang(l) {
  uiLang = l;
  t = makeT(l);
  localStorage.setItem('sus.lang', l);
  document.documentElement.lang = l;
}
document.documentElement.lang = uiLang;
// First visit: words in the same language as the menus, if we have them.
if (!store.get('settings', null) && LANGS.some((l) => l.id === uiLang)) S.settings = normalizeSettings({ ...S.settings, lang: uiLang });
const langInfo = (id) => UI_LANGS.find((l) => l.id === id) || UI_LANGS[0];
setStoryTranslator((el) => { if (uiLang !== 'en') translateDOM(el, uiLang); });

// ---------------------------------------------------------------- theme
let themeId = THEME_MAP[localStorage.getItem('sus.theme')] ? localStorage.getItem('sus.theme') : 'noir';
const theme = () => THEME_MAP[themeId];
function applyTheme(id) {
  themeId = THEME_MAP[id] ? id : 'noir';
  localStorage.setItem('sus.theme', themeId);
  document.body.dataset.theme = themeId;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme().color);
  setMusicStyle(themeId);
}
applyTheme(themeId);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const avatarAt = (i) => cleanAvatar(S.avatars[i], i);
const av = (p, i) => (p && p.avatar) || defaultAvatar(i);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = tr(msg);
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
  if (S.screen === 'tv') return S.tv && S.tv.state ? 'tv-' + S.tv.state.phase : 'tv-connecting';
  if (S.screen !== 'online') return S.screen;
  const st = S.on && S.on.state;
  if (!st) return 'o-connecting';
  return 'o-' + st.phase;
}

function render() {
  if (holding || (board && board.drawing)) { pendingRender = true; return; }
  const scr = currentScreen();
  const fn = SCREENS[scr] || SCREENS.home;
  const same = scr === lastScreen;
  const active = document.activeElement;
  const focusId = active && active.id;
  const sel = active && typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd] : null;
  const vals = {};
  $app.querySelectorAll('input[id], textarea[id]').forEach((i) => { vals[i.id] = i.value; });
  const chatBox = $app.querySelector('.chat-list');
  const chatAtEnd = !chatBox || chatBox.scrollTop + chatBox.clientHeight >= chatBox.scrollHeight - 30;
  const scroll = window.scrollY;

  $app.innerHTML = `<div class="screen ${same ? '' : 'enter'}" data-screen="${scr}">${fn()}</div>${S.modal ? modalHTML() : ''}`;
  if (uiLang !== 'en') translateDOM($app, uiLang);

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
  document.body.classList.toggle('tv-mode', scr.startsWith('tv'));
  const cl = $app.querySelector('.chat-list');
  if (cl && chatAtEnd) cl.scrollTop = cl.scrollHeight;
  afterRender(scr, same ? scr : prev);
}

function go(screen) { S.screen = screen; S.modal = null; render(); }

// Offline readiness: true once every file the app needs is in the SW cache.
let offlineReady = null; // null = checking, false = not yet, true = ready
// Every module the app imports: if one is missing from the cache, it won't start offline.
const OFFLINE_FILES = ['/', '/css/style.css', '/js/app.js', '/js/online.js', '/js/sfx.js', '/js/themes.js', '/js/story.js', '/js/draw.js', '/js/draw-colors.js',
  '/js/packs.js', '/js/shared/packs-core.js', '/js/shared/night.js', '/js/shared/game.js', '/js/shared/bank.js', '/js/shared/words.js', '/js/shared/words-es.js', '/js/shared/words-fr.js', '/js/shared/questions.js',
  '/js/shared/questions-intl.js', '/js/shared/i18n.js', '/js/shared/lang/es.js', '/js/shared/lang/fr.js', '/js/shared/offline-code.js', '/js/vendor/qrcode.js'];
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

const MUSIC_SCREENS = new Set(['discuss', 'o-discuss', 'tv-discuss']);
function syncMusic(scr = currentScreen()) {
  if (MUSIC_SCREENS.has(scr) && document.visibilityState === 'visible') startMusic();
  else stopMusic();
}
document.addEventListener('visibilitychange', () => syncMusic());

function afterRender(scr, prev) {
  document.querySelectorAll('.card-stage').forEach((stage) => bindHold(stage));
  mountBoard();
  syncMusic(scr);
  tick();
  if ((scr === 'results' || scr === 'o-results' || scr === 'tv-results')) {
    const ost = scr === 'tv-results' ? S.tv.state : scr === 'o-results' ? S.on.state : null;
    const key = scr === 'results' ? S.game && S.game.round.id + (S.game.guess ? S.game.guess.right : '') : ost.round && ost.round.id + (ost.outcome && ost.outcome.reason);
    if (key && afterRender.confetti !== key && !storyOpen()) {
      afterRender.confetti = key;
      const outcome = scr === 'results' ? S.game.outcome : ost.outcome;
      const type = outcome && outcome.type;
      if (type === 'crew' || type === 'teams') { play.win(); vibrate([60, 50, 60, 50, 120]); confetti(); }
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
  } else if ((scr === 'verdict' || scr === 'o-guess') && !storyOpen()) { play.caught(); vibrate([60, 40, 120]); }
  else if (scr === 'o-reveal' || scr === 'o-vote') { play.pop(); }
  if (scr === 'awards' || scr === 'o-awards' || scr === 'tv-awards') { play.win(); confetti(); }
  if (scr === 'tally' || scr === 'o-tally' || scr === 'tv-tally') {
    const n = +(document.querySelector('.tally')?.dataset.votes || 0);
    for (let i = 0; i < n; i++) setTimeout(() => { play.pop(); vibrate(10); }, 500 + i * 450);
    setTimeout(() => { play.stamp(); vibrate(40); }, 700 + n * 450);
  }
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
    const g = S.game;
    if (b) b.disabled = g.round.mode === 'questions' && !g.answers[g.players[g.idx].id];
  },
  online() {
    if (S.on && S.on.state && S.on.state.round) S.on.seenRound = S.on.state.round.id;
    const b = document.querySelector('[data-act="oReady"]');
    if (b) b.disabled = S.on.state.round.mode === 'questions' && !(S.on.answer || '').trim();
  },
};

const FINGERPRINT = `<svg viewBox="0 0 64 64" fill="none" stroke="#2b2318" stroke-width="2.4" stroke-linecap="round">
<path d="M18 26c2-8 8-12 14-12s12 4 14 12"/><path d="M14 34c0-12 8-22 18-22"/><path d="M50 34c0-6-2-11-6-15"/>
<path d="M22 44c-1-4-2-8-2-12 0-7 5-12 12-12s12 5 12 12c0 3 0 6-1 9"/><path d="M27 50c-2-5-3-11-3-18 0-4 3-8 8-8s8 4 8 8c0 6-1 12-3 17"/>
<path d="M32 32c0 8 1 15 4 22"/><path d="M44 46c1-3 1-6 1-9"/></svg>`;

function dossier(card) {
  const word = card.word
    ? `<div class="dossier-word ${card.question ? 'q' : ''}" translate="no">${esc(card.word)}</div>`
    : `<div class="dossier-word imp">🤫 No word</div>`;
  let meta = '';
  if (card.category) meta += `<div class="dossier-meta">Topic: <b>${esc(card.category)}</b></div>`;
  else if (card.role === 'imposter') meta += `<div class="dossier-meta">No clues. You're flying blind.</div>`;
  if (card.hint) meta += `<div class="dossier-hint">Hint: <b>${esc(card.hint)}</b></div>`;
  if (card.board && card.cell != null) meta += miniBoard(card.cell);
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
        <div class="folder-label"><span>${theme().file} #${String(caseNo).padStart(3, '0')}</span><span>${esc(name).toUpperCase()}</span></div>
        <div class="big-stamp">${theme().secret}</div>
        <div class="fingerprint">${FINGERPRINT}</div>
        <div class="front-hint">Press &amp; hold to open</div>
      </div>
      <div class="face back tone-${card.tone}">${dossier(card)}</div>
    </div>
  </div>`;
}
const HOLD_BTN = '<button class="hold-btn" type="button">🔍 Press &amp; hold to reveal</button>';

// ---------------------------------------------------------------- Evidence Board
/** The 4×4 board. cell = square to highlight, pick = selected square, act = makes squares tappable. */
function boardHTML(board, { cell = null, pick = null, act = null, guess = null } = {}) {
  if (!board) return '';
  const cols = '<span></span>' + [1, 2, 3, 4].map((c) => `<span class="eb-h">${c}</span>`).join('');
  const rows = [0, 1, 2, 3].map((r) => `<span class="eb-h">${'ABCD'[r]}</span>` + [0, 1, 2, 3].map((c) => {
    const i = r * 4 + c;
    const cls = [i === cell ? 'secret' : '', i === pick ? 'pick' : '', i === guess ? 'guess' : ''].join(' ');
    const tag = act ? 'button' : 'div';
    return `<${tag} class="eb-cell ${cls}" ${act ? `data-act="${act}" data-arg="${i}"` : ''} translate="no">${esc(board[i])}</${tag}>`;
  }).join('')).join('');
  return `<div class="eb-grid">${cols}${rows}</div>`;
}
function miniBoard(cell) {
  return `<div class="eb-mini" aria-label="Square ${boardCell(cell)}">${Array.from({ length: BOARD_SIZE }, (_, i) => `<i class="${i === cell ? 'on' : ''}"></i>`).join('')}<b>${boardCell(cell)}</b></div>`;
}
function boardPanel(round, extra = '') {
  return `<section class="group"><h3 class="group-title">📌 The evidence board <span class="muted">${esc(round.categoryLabel || round.categoryName || '')}</span></h3>
    ${boardHTML(round.board)}${extra}</section>`;
}

// Rival Teams: a tag showing which word someone had.
function teamTag(round, id) {
  const tm = teamOf(round, id);
  if (!tm) return '';
  return `<span class="role-tag role-team${tm}" translate="no">${tm === 'A' ? '🔵' : '🟠'} ${esc(tm === 'A' ? round.word : round.alt)}</span>`;
}

// ---------------------------------------------------------------- shared UI bits
function topbar(title, { back = null, right = '' } = {}) {
  return `<div class="topbar">
    ${back ? `<button class="icon-btn" data-act="${back}" aria-label="Back">${back === 'quit' || back === 'oLeave' ? '✕' : '←'}</button>` : '<div class="spacer"></div>'}
    <h2>${title}</h2>
    ${right || '<div class="spacer"></div>'}
  </div>`;
}

function seatingTable(players, starterId, centerText, order = null) {
  const n = players.length;
  if (!n) return '';
  const seats = players.map((p, i) => {
    const a = (-90 + (i * 360) / n) * (Math.PI / 180);
    const x = 50 + 41 * Math.cos(a);
    const y = 50 + 41 * Math.sin(a);
    const k = order ? order.indexOf(p.id) : -1;
    return `<div class="seat ${p.id === starterId ? 'starter' : ''}" style="left:${x}%;top:${y}%"><div class="av">${esc(av(p, i))}${k >= 0 ? `<b class="order-n">${k + 1}</b>` : ''}</div><span>${esc(p.name || '—')}</span></div>`;
  }).join('');
  return `<div class="table-wrap"><div class="table">${centerText || ''}</div>${seats}</div>`;
}

function modeList(selected, act) {
  return `<div class="mode-list">${MODES.map((m) => `
    <button class="mode-card ${m.id === selected ? 'selected' : ''}" data-act="${act}" data-arg="${m.id}">
      <div class="emoji">${m.icon}</div>
      <div><b>${m.name}</b><div class="tag">${m.tag}</div></div>
      <span class="chev">›</span>
    </button>`).join('')}</div>`;
}

function seatPreview() {
  const seats = S.names.map((name, i) => ({ id: i, name: name.trim(), avatar: avatarAt(i) })).filter((p) => p.name);
  return seatingTable(seats, null, 'THE TABLE');
}

function curSettings() {
  return S.screen === 'online' && S.on && S.on.state ? S.on.state.settings : S.settings;
}

function settingsHTML(st, n, editable, { online = false } = {}) {
  const night = st.night.on;
  const modes = night ? st.night.modes : [st.mode];
  const mode = night ? 'classic' : st.mode;
  const has = (m) => modes.includes(m);
  const any = (list) => modes.some((m) => list.includes(m));
  const maxI = maxImposters(Math.max(n, MIN_PLAYERS), mode);
  const seg = (key, opts) => `<div class="seg">${opts.map(([v, l]) => `<button class="${st[key] === v ? 'on' : ''}" data-act="setSetting" data-key="${key}" data-arg="${v}">${l}</button>`).join('')}</div>`;
  const sw = (on, act, arg = '') => `<button class="switch ${on ? 'on' : ''}" data-act="${act}" data-arg="${arg}" aria-pressed="${on}" aria-label="toggle"></button>`;
  const row = (title, sub, control) => `<div class="set-row"><div class="txt"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</div>${control}</div>`;
  const stepper = (val, act, min, max) => `<div class="stepper sm">
      <button data-act="${act}" data-arg="-1" ${val <= min ? 'disabled' : ''} aria-label="Fewer">−</button>
      <div class="val">${val}</div>
      <button data-act="${act}" data-arg="1" ${val >= max ? 'disabled' : ''} aria-label="More">+</button></div>`;

  let html = `<div class="settings ${editable ? '' : 'readonly'}">`;

  // Game night (online lobby: switch it on here; pass & play has its own screen)
  if (online) {
    html += `<section class="group"><h3 class="group-title">🌙 Game night</h3><div class="panel tight">
      ${row('Play a game night', 'Several cases in a row, a different mode each time, then awards', sw(night, 'toggleNight'))}
      ${night ? nightConfigHTML(st.night) : ''}</div></section>`;
  } else if (night) {
    html += `<section class="group"><h3 class="group-title">🌙 Game night <span class="group-actions"><button class="btn-link small" data-act="go" data-arg="night">Change</button></span></h3>
      <div class="panel tight">${row(`${st.night.rounds} cases`, st.night.shuffle ? 'Modes in a random order' : 'Modes in this order', `<span class="sum-val">${st.night.modes.map((m) => MODE_MAP[m].icon).join(' ')}</span>`)}</div></section>`;
  }

  // Group 1: the imposters (Rival Teams has none)
  if (modes.some((m) => m !== 'teams')) {
    let g1 = row(
      mode === 'mystery' ? 'Max imposters' : 'Imposters',
      mode === 'mystery' ? 'The real number is random, from 0 up to this' : `Up to ${maxI} for ${Math.max(n, MIN_PLAYERS)} players`,
      stepper(st.imposters, 'impDelta', 1, night ? 15 : maxI),
    );
    if (any(['classic', 'mystery', 'blitz', 'draw'])) {
      g1 += `<div class="set-row col"><div class="txt"><b>What the imposter sees</b><small>${st.clue === 'none' ? 'Nothing at all. Hard mode.' : st.clue === 'category' ? 'Just the topic, e.g. “🦁 Animals”.' : 'The topic plus a loose hint word.'}</small></div>
        ${seg('clue', [['none', 'Nothing'], ['category', 'Topic'], ['hint', 'Topic + hint']])}</div>`;
    }
    if (has('board') && !night) g1 += '<p class="help" style="margin:0">The imposter sees the board too, just not which square it is.</p>';
    if ((st.imposters > 1 || has('mystery')) && any(['classic', 'mystery', 'blitz', 'draw', 'board'])) g1 += row('Imposters know each other', '', sw(st.knowEachOther, 'toggleKnow'));
    html += `<section class="group"><h3 class="group-title">🦹 Imposters</h3><div class="panel tight">${g1}</div></section>`;
  } else {
    html += `<section class="group"><h3 class="group-title">⚔️ Rival Teams</h3><div class="panel tight"><p class="help" style="margin:0">No imposters this time. About half of you get one word, the rest get a similar one. Nobody knows who is on which team.</p></div></section>`;
  }

  // Topics (not used by Questions mode) + community packs
  if (modes.some((m) => m !== 'questions')) {
    const cats = visibleCats(st);
    const packs = packChips(st);
    const nBuilt = st.categories.filter((id) => !isPackId(id)).length;
    html += `<section class="group"><h3 class="group-title">🗂️ Topics <span class="muted">${nBuilt} of ${cats.length}${packs.on ? ` + ${packs.on} 🌍` : ''}</span>
        <span class="group-actions"><button class="btn-link small" data-act="catsAll">All</button><button class="btn-link small" data-act="catsNone">None</button></span></h3>
      <div class="chips">${cats.map((c) => `<button class="chip ${st.categories.includes(c.id) ? 'on' : ''} ${c.adult ? 'adult' : ''}" data-act="toggleCat" data-arg="${c.id}">${c.icon} ${esc(c.name)}</button>`).join('')}</div>
      <div class="pack-row"><span class="pack-row-title">🌍 Community word packs</span>
        <div class="chips">${packs.html}${editable ? '<button class="chip add" data-act="packsOpen">＋ Find or make a pack</button>' : ''}</div></div>
      ${has('board') ? '<p class="help" style="margin:0">Evidence Board only uses topics and packs with at least 16 words.</p>' : ''}</section>`;
  }

  // Draw mode
  if (has('draw')) {
    html += `<section class="group"><h3 class="group-title">🎨 Drawing</h3><div class="panel tight">
      <div class="set-row col"><div class="txt"><b>Each turn</b><small>${st.drawRule === 'line' ? 'One stroke, then it passes automatically.' : 'Draw as much as you like, then tap Done.'}</small></div>
        ${seg('drawRule', [['line', '✏️ One line'], ['free', '🖌️ Free draw']])}</div>
      ${row('Times round the table', 'Then it\'s time to vote', stepper(st.drawLaps, 'lapsDelta', 1, 4))}
    </div></section>`;
  }

  // Playing apart (online only)
  if (online) {
    html += `<section class="group"><h3 class="group-title">🌍 Playing apart?</h3><div class="panel tight">
      ${row('Type clues instead of saying them', 'For video calls or playing from different places. Everyone types their clue in turn, and there\'s a chat.', sw(st.apart, 'toggleApart'))}
      ${st.apart ? row('Clue rounds', 'Times round for typed clues', stepper(st.clueLaps, 'clueLapsDelta', 1, 3)) : ''}
    </div></section>`;
  }

  // Timer
  html += `<section class="group"><h3 class="group-title">⏱️ Discussion timer</h3>
    ${mode === 'blitz' && !night ? '<div class="panel tight"><p class="help" style="margin:0">Blitz always uses a 90 second timer.</p></div>'
    : seg('timer', [[0, 'Off'], [60, '1 min'], [120, '2 min'], [180, '3 min'], [300, '5 min']])}</section>`;

  // Extra roles (Classic): one compact row each
  if (has('classic')) {
    const extras = extraRoleCount({ ...st, mode: 'classic' });
    html += `<section class="group"><h3 class="group-title">🎭 Extra roles <span class="muted">${extras ? `${extras} on` : 'optional'}${night ? ' · Classic cases' : ''}</span></h3>
      <div class="panel tight role-list">${EXTRA_ROLES.map((r) => `
        <button class="role-row ${st.roles[r.id] ? 'on' : ''}" data-act="toggleRole" data-arg="${r.id}" aria-pressed="${!!st.roles[r.id]}">
          <span class="rr-icon">${r.icon}</span>
          <span class="rr-txt"><b>${r.name} <span class="team team-${r.team.toLowerCase()}">${r.team}</span></b><small>${r.short}</small></span>
          <span class="switch ${st.roles[r.id] ? 'on' : ''}" aria-hidden="true"></span>
        </button>`).join('')}</div></section>`;
  }

  // Words & content
  html += `<section class="group"><h3 class="group-title">🔞 Words &amp; content</h3><div class="panel tight">
    <div class="set-row col"><div class="txt"><b>Who's playing?</b><small>${{ family: 'Family friendly: nothing grown-up, great with kids.', standard: 'The normal mix.', spicy: 'Adds 18+ party topics and questions (dating, nights out, awkward moments). Nothing explicit.' }[st.content]}</small></div>
      ${seg('content', [['family', '👨‍👩‍👧 Family'], ['standard', '🙂 Standard'], ['spicy', '🌶️ Spicy 18+']])}</div>
    <div class="set-row col"><div class="txt"><b>Word language</b></div>
      <div class="seg" translate="no">${LANGS.map((l) => `<button class="${st.lang === l.id ? 'on' : ''}" data-act="setSetting" data-key="lang" data-arg="${l.id}">${langInfo(l.id).flag} ${langInfo(l.id).name}</button>`).join('')}</div></div>
  </div></section>`;
  html += '</div>';
  return html;
}

/** Game night options: how many cases, which modes, shuffled or not. */
function nightConfigHTML(cfg) {
  return `<div class="set-row col"><div class="txt"><b>Number of cases</b></div>
      <div class="seg">${NIGHT_LENGTHS.map((k) => `<button class="${cfg.rounds === k ? 'on' : ''}" data-act="nightRounds" data-arg="${k}">${k}</button>`).join('')}</div></div>
    <div class="set-row col"><div class="txt"><b>Modes</b><small>Tap to add or remove. Each case uses the next one.</small></div>
      <div class="chips">${MODES.map((m) => `<button class="chip ${cfg.modes.includes(m.id) ? 'on' : ''}" data-act="nightModeToggle" data-arg="${m.id}">${m.icon} ${m.name}</button>`).join('')}</div></div>
    <button class="set-row pref" data-act="nightShuffle" aria-pressed="${cfg.shuffle}"><div class="txt"><b>🔀 Mix up the order</b></div><span class="switch ${cfg.shuffle ? 'on' : ''}" aria-hidden="true"></span></button>`;
}

/** Chips for community packs: every pack kept on this phone, plus any the room knows about. */
function packChips(st) {
  const cache = Packs.cachedPacks();
  const info = (S.screen === 'online' && S.on && S.on.state && S.on.state.packInfo) || {};
  const ids = [...new Set([...st.categories.filter(isPackId).map((id) => id.slice(5)), ...Object.keys(cache)])];
  let on = 0;
  const html = ids.map((id) => {
    const p = cache[id] || info[`pack:${id}`];
    if (!p) return '';
    const sel = st.categories.includes(`pack:${id}`);
    if (sel) on += 1;
    const blocked = (p.rating === 'adult' && st.content !== 'spicy') || (p.rating !== 'family' && st.content === 'family');
    return `<button class="chip pack ${sel ? 'on' : ''} ${blocked ? 'blocked' : ''}" data-act="togglePack" data-arg="${id}" translate="no">${esc(p.icon)} ${esc(p.name)}${p.lang && p.lang !== st.lang ? ` ${langInfo(p.lang).flag}` : ''}${p.rating === 'adult' ? ' 🌶️' : ''}</button>`;
  }).join('');
  return { html, on };
}

function visibleCats(st) {
  return categoriesFor(st.lang).filter((c) => st.content === 'spicy' || !c.adult);
}

/** Built-in topics as icons, community packs by name (names are players' own text). */
function topicsSummary(st) {
  const info = (S.on && S.on.state && S.on.state.packInfo) || {};
  const icons = st.categories.filter((id) => !isPackId(id)).map((id) => (CATEGORIES.find((c) => c.id === id) || {}).icon).filter(Boolean).join(' ');
  const packs = st.categories.filter(isPackId).map((id) => {
    const p = info[id] || Packs.cachedPacks()[id.slice(5)] || {};
    if (p.gone) return '';
    return `<span translate="no">${esc(p.icon || '🌍')} ${esc(p.name || id.slice(5))}</span>`;
  }).filter(Boolean).join(', ');
  return [icons, packs].filter(Boolean).join(' · ') || 'None';
}

function rulesSummary(st) {
  const roles = st.mode === 'classic' ? EXTRA_ROLES.filter((r) => st.roles[r.id]) : [];
  const timer = st.mode === 'blitz' ? 90 : st.timer;
  const clue = { none: 'Nothing', category: 'The topic', hint: 'Topic + hint' }[st.clue];
  const row = (k, v) => `<div class="set-row"><div class="txt"><b>${k}</b></div><span class="sum-val">${v}</span></div>`;
  return `<section class="group"><h3 class="group-title">📜 Case rules <span class="muted">set by the host</span></h3>
    <div class="panel tight">
      ${st.mode === 'teams' && !st.night.on ? row('Imposters', 'None: two teams') : row(st.mode === 'mystery' ? 'Max imposters' : 'Imposters', st.imposters)}
      ${!['undercover', 'questions', 'teams', 'board'].includes(st.mode) ? row('Imposter sees', clue) : ''}
      ${st.mode === 'classic' ? row('Extra roles', roles.length ? roles.map((r) => `${r.icon} ${t(r.name)}`).join(', ') : 'None') : ''}
      ${st.night.on ? row('🌙 Game night', `${st.night.rounds} cases · ${st.night.modes.map((m) => MODE_MAP[m].icon).join(' ')}`) : ''}
      ${st.mode !== 'questions' || st.night.on ? row('Topics', topicsSummary(st)) : ''}
      ${st.apart ? row('🌍 Playing apart', `Typed clues · ${st.clueLaps}× round`) : ''}
      ${row('Content', { family: '👨‍👩‍👧 Family', standard: '🙂 Standard', spicy: '🌶️ Spicy 18+' }[st.content])}
      ${st.mode === 'draw' ? row('Drawing', `${st.drawRule === 'line' ? '✏️ One line a turn' : '🖌️ Free draw'} · ${st.drawLaps}× round`) : ''}
      ${row('Timer', timer ? `${timer / 60 >= 1 && timer % 60 === 0 ? timer / 60 + ' min' : timer + ' s'}` : 'Off')}
    </div></section>`;
}

function suspectsGrid(players, selected, { act = 'toggleSuspect', tally = null, roles = null, stamp = 'SUSPECT' } = {}) {
  return `<div class="suspects">${players.map((p, i) => {
    const rot = ((i * 37) % 7) - 3;
    const count = tally ? tally[p.id] || 0 : 0;
    return `<button class="suspect ${selected.includes(p.id) ? 'on' : ''}" style="--rot:${rot}deg" data-act="${act}" data-arg="${p.id}">
      ${tally && count ? `<span class="votes-n">${count}</span>` : ''}
      <div class="mug">${esc(av(p, i))}</div>
      <div class="nm">${esc(p.name)}</div>
      ${roles ? `<div class="role-reveal">${roleTag(roles[p.id])}</div>` : ''}
      <span class="tag-stamp ${stamp === 'SUSPECT' ? '' : 'mate'}">${stamp}</span>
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

const TIPS_BOARD = `<ul class="tips">
  <li><span>📌</span><span>Everyone can see the board. The secret word is <b>one of the 16</b>.</span></li>
  <li><span>🗣️</span><span>Each person says <b>one word</b> linked to the secret one.</span></li>
  <li><span>🦹</span><span><b>Imposter:</b> work out which square it is. If you're caught, you get one guess on the board.</span></li>
</ul>`;
const TIPS_TEAMS = `<ul class="tips">
  <li><span>⚔️</span><span>Half of you have one word, half have a similar one. <b>Which team are you on?</b></span></li>
  <li><span>🗣️</span><span>Each person says <b>one word</b> about their word. Too obvious and the other team learns it.</span></li>
  <li><span>🤝</span><span>At the end, everyone secretly picks their teammates and guesses the other word.</span></li>
</ul>`;
function tipsFor(mode) { return mode === 'board' ? TIPS_BOARD : mode === 'teams' ? TIPS_TEAMS : TIPS; }

function roundTitle(no, night) {
  return night ? `Case ${Math.min(night.idx + 1, night.rounds)}/${night.rounds}` : `Round ${no}`;
}

/** Results buttons during a game night. */
function nightFooter(night, nextAct, awardsAct) {
  const last = night.idx + 1 >= night.rounds;
  if (last) return `<button class="btn btn-gold" data-act="${awardsAct}">🏆 Game over! See the awards</button>`;
  const next = MODE_MAP[night.order[night.idx + 1]];
  return `<div class="night-next"><span class="muted small">Next up</span><b>${next.icon} ${next.name}</b></div>
    <button class="btn btn-gold" data-act="${nextAct}">🔁 Next case (${night.idx + 2}/${night.rounds})</button>`;
}

/** The night so far: one icon per case, who won it. */
function nightStrip(night) {
  return `<div class="night-strip">${night.order.map((m, i) => {
    const h = night.history[i];
    return `<span class="${h ? 'done' : i === night.idx ? 'cur' : ''}" title="${esc(MODE_MAP[m].name)}"><i>${MODE_MAP[m].icon}</i>${h ? `<b>${sideIcon(h.side)}</b>` : ''}</span>`;
  }).join('')}</div>`;
}

function awardsHTML(awards, night) {
  return `<div class="awards-hero"><div class="kicker">🌙 Game night</div><h1 class="typed">The awards</h1>
      <p class="muted small" style="margin:0">${night.rounds} cases · ${new Date().toLocaleDateString(uiLang)}</p></div>
    ${nightStrip(night)}
    <div class="awards">${awards.map((a, i) => `
      <div class="award" style="animation-delay:${0.25 + i * 0.18}s">
        <div class="aw-icon">${a.icon}</div>
        <div class="aw-txt"><b>${esc(a.title)}</b><small>${esc(a.line)}</small></div>
        <div class="aw-who" translate="no">${a.winners.map((w) => `<span>${esc(w.avatar || '🙂')} ${esc(w.name)}</span>`).join('')}</div>
      </div>`).join('')}</div>`;
}

/** Awards as a picture to share. */
function awardsPNG(awards, night) {
  const cs = getComputedStyle(document.body);
  const v = (k, d) => cs.getPropertyValue(k).trim() || d;
  const W = 1080;
  const H = 360 + awards.length * 150 + 80;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, v('--bg2', '#2a2118')); g.addColorStop(1, v('--bg', '#15110c'));
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.textAlign = 'center';
  x.fillStyle = v('--gold2', '#f3cd7a');
  x.font = '700 40px Georgia, serif';
  x.fillText(`🌙 ${APP_NAME.toUpperCase()} · ${tr('Game night')}`, W / 2, 90);
  x.font = '700 84px Georgia, serif';
  x.fillText(tr('The awards'), W / 2, 190);
  x.font = '48px sans-serif';
  x.fillText(night.order.map((m, i) => (night.history[i] ? sideIcon(night.history[i].side) : MODE_MAP[m].icon)).join(' '), W / 2, 275);
  awards.forEach((a, i) => {
    const y = 340 + i * 150;
    x.fillStyle = 'rgba(255,255,255,.07)';
    x.beginPath(); x.roundRect(60, y, W - 120, 128, 24); x.fill();
    x.textAlign = 'left';
    x.font = '72px sans-serif';
    x.fillText(a.icon, 90, y + 90);
    x.fillStyle = v('--gold2', '#f3cd7a');
    x.font = '700 40px sans-serif';
    x.fillText(tr(a.title), 200, y + 55);
    x.fillStyle = v('--ink', '#efe6d2');
    x.font = '34px sans-serif';
    const who = a.winners.map((w) => `${w.avatar || ''} ${w.name}`).join(', ');
    x.fillText(who.length > 44 ? who.slice(0, 43) + '…' : who, 200, y + 102);
  });
  x.textAlign = 'center';
  x.fillStyle = v('--muted', '#a99c84');
  x.font = '28px sans-serif';
  x.fillText(location.host, W / 2, H - 40);
  return c.toDataURL('image/png');
}

async function sharePNG(url, filename, toastMsg = '🖼️ Picture saved') {
  try {
    const blob = await (await fetch(url)).blob();
    const file = new File([blob], filename, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: APP_NAME }); return; }
  } catch { /* fall back to download */ }
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  toast(toastMsg);
}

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
  const cs = getComputedStyle(document.body);
  const colors = ['--gold2', '--gold', '--red', '--ink', '--green'].map((v) => cs.getPropertyValue(v).trim() || '#f3cd7a');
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
function secretsHTML(list, answer) {
  const items = [...(list || [])];
  if (answer) items.push({ icon: '✍️', text: `Answered: “${answer}”` });
  if (!items.length) return '';
  return `<div class="res-secrets">${items.map((x) => `<span><i>${x.icon}</i>${esc(x.text)}</span>`).join('')}</div>`;
}

function resultsHTML({ outcome, round, players, accused, points, guess, scoreRows, canOverride, footer, strokes = null, secrets = null, answers = null, clues = null }) {
  const txt = outcomeText(outcome, round, t);
  const teams = round.mode === 'teams';
  const cls = outcome.type === 'crew' || teams ? 'win' : outcome.type === 'jester' ? 'jest' : 'lose';
  // Imposter side first, then everyone else in seating order. Rival Teams: winners first.
  const side = (id) => (teams ? (teamOf(round, id) === outcome.winner ? 0 : 1) : ['imposter', 'mole', 'accomplice'].includes(round.roles[id]) ? 0 : round.roles[id] === 'jester' ? 1 : 2);
  const sorted = players.slice().sort((a, b) => side(a.id) - side(b.id));
  const said = (id) => (clues || []).filter((c) => c.p === id && c.text).map((c) => `“${c.text}”`).join(' ');
  const rows = sorted.map((p, i) => `
    <div class="res-row" style="animation-delay:${0.06 * i}s">
      <span class="row-av">${esc(p.avatar || defaultAvatar(players.indexOf(p)))}</span>
      <span class="nm">${esc(p.name)}${accused && accused.includes(p.id) ? ' <span title="Accused">🎯</span>' : ''}</span>
      ${teams ? teamTag(round, p.id) : roleTag(round.roles[p.id], round.mode)}
      ${secretsHTML([...(secrets && secrets[p.id]) || [], ...(said(p.id) ? [{ icon: '🗣️', text: tr('Clues:') + ' ' + said(p.id) }] : [])], answers && answers[p.id])}
    </div>`).join('');
  const guessCell = round.board && guess ? round.board.indexOf(guess.word) : null;
  const wordBlock = teams
    ? `<div class="word-reveal"><div class="lbl">THE TWO WORDS</div>
        <div class="two-words" translate="no"><span>🔵 ${esc(round.word)}</span><i>vs</i><span>🟠 ${esc(round.alt)}</span></div>
        <div class="small" style="opacity:.75">${esc(round.categoryLabel || '')}</div></div>`
    : `<div class="word-reveal">
      <div class="lbl">${round.mode === 'questions' ? 'THE QUESTION WAS' : 'THE SECRET WORD WAS'}</div>
      <div class="w ${round.mode === 'questions' ? 'q' : ''}" translate="no">${esc(round.word)}</div>
      ${round.mode !== 'questions' ? `<div class="small" style="opacity:.75">${esc(round.categoryLabel || '')}${round.board ? ` · ${tr('Square')} ${boardCell(round.board.indexOf(round.word))}` : ''}</div>` : ''}
      ${round.mode === 'undercover' && round.alt ? `<div class="small" style="margin-top:6px">Undercover word: <b>${esc(round.alt)}</b></div>` : ''}
      ${round.mode === 'questions' && round.alt ? `<div class="small" style="margin-top:6px">The imposter's question: <b>${esc(round.alt)}</b></div>` : ''}
    </div>`;
  const guessBlock = guess ? `<div class="guess-line">
      Imposter's guess: <b>“${esc(guess.word || 'said out loud')}”</b> ${guess.right ? '✅' : '❌'}
      ${canOverride && !round.board ? `<button class="btn-link small" data-act="${canOverride}" data-arg="${guess.right ? 0 : 1}">${guess.right ? 'Mark as wrong' : 'Count it as correct'}</button>` : ''}
    </div>` : '';
  return `
    <div class="verdict">
      <div class="verdict-stamp ${cls}">${esc(txt.stamp)}</div>
      <h1>${esc(txt.title)}</h1>
      <p class="muted" style="margin:0">${esc(txt.line)}</p>
    </div>
    ${wordBlock}
    ${guessBlock}
    ${round.board ? `<section class="group"><h3 class="group-title">📌 The evidence board</h3>${boardHTML(round.board, { cell: round.board.indexOf(round.word), guess: guessCell })}</section>` : ''}
    ${round.mode === 'draw' && strokes && strokes.length ? `<section class="group"><h3 class="group-title">🎨 The masterpiece</h3>
      <div class="res-drawing"><canvas id="res-canvas" width="600" height="800" data-strokes='${esc(JSON.stringify(strokes))}'></canvas></div>
      <div class="btn-row"><button class="btn btn-ghost small" data-act="resReplay">▶ Replay</button><button class="btn btn-ghost small" data-act="drawSave" data-src="thumb" data-caption="${esc(`${APP_NAME} · ${round.word}`)}">💾 Save picture</button></div></section>` : ''}
    <section class="group"><h3 class="group-title">📋 Who had what ${teams ? '' : '<span class="muted">🎯 accused</span>'}</h3>
      <div class="res-list">${rows}</div>
    </section>
    <div class="sticky-bottom">${footer}</div>`;
}

// ---------------------------------------------------------------- story moments
function showIntro(round, roundNo, nPlayers) {
  const m = MODE_MAP[round.mode] || MODE_MAP.classic;
  const imp = round.mode === 'teams' ? '⚔️ 2 teams' : round.mode === 'mystery' ? '? imposters' : `${round.count} imposter${round.count === 1 ? '' : 's'}`;
  caseIntro({
    fileLabel: theme().file, no: roundNo, intro: theme().intro, modeIcon: m.icon, modeName: m.name,
    players: `${nPlayers} suspects`, impLine: imp,
  });
}

function verdictOf(role, mode) {
  if (role === 'imposter') return { verdict: 'imposter', label: mode === 'undercover' ? 'Undercover' : 'Imposter' };
  if (role === 'jester') return { verdict: 'jester', label: 'Jester' };
  if (role === 'mole' || role === 'accomplice') return { verdict: 'side', label: ROLES[role].name };
  return { verdict: 'innocent', label: 'Innocent' };
}

function finaleFor(reason, many) {
  switch (reason) {
    case 'caught': return { good: true, title: 'Caught!', line: `…but ${many ? 'they' : 'the imposter'} can still steal the win by guessing the word.` };
    case 'no-imposters': return { good: true, title: 'No imposters!', line: 'You trusted each other, and you were right.' };
    case 'framed': return { good: false, title: 'Framed!', line: 'There were no imposters at all…' };
    case 'jester': return { good: false, title: 'Jester wins!', line: 'That was exactly what they wanted.' };
    default: return { good: false, title: 'Wrong!', line: `The imposter${many ? 's got' : ' got'} away with it.` };
  }
}

/** accused: ids, roles: id->role (may be partial), players: [{id,name,avatar}] */
function showAccusation({ accused, roles, imposters, players, mode, reason, onDone }) {
  const find = (id) => players.find((p) => p.id === id) || { name: '?', avatar: '❔' };
  let headline = 'The group accuses…';
  let ids = accused;
  if (!accused.length) {
    headline = imposters.length ? 'You accused nobody… but the imposters were' : 'You accused nobody…';
    ids = imposters;
  }
  const items = ids.map((id, i) => {
    const p = find(id);
    const role = roles ? roles[id] : (imposters.includes(id) ? 'imposter' : 'crew');
    return { avatar: p.avatar || defaultAvatar(i), name: p.name, ...verdictOf(role, mode) };
  });
  accusationReveal({ headline, items, finale: finaleFor(reason, imposters.length > 1), onDone });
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
        <button class="home-card" data-act="nightStart"><div class="emoji">🌙</div><div><b>Game night</b><small>A run of cases in different modes, then awards</small></div><span class="chev">›</span></button>
        <button class="home-card" data-act="packsFromHome"><div class="emoji">🌍</div><div><b>Word packs</b><small>Play packs made by other players, or make your own</small></div><span class="chev">›</span></button>
        <button class="home-card" data-act="go" data-arg="howto"><div class="emoji">📜</div><div><b>How to play</b><small>Rules, modes &amp; roles</small></div><span class="chev">›</span></button>
        ${canInstall ? `<button class="home-card" data-act="install"><div class="emoji">📲</div><div><b>Add to home screen</b><small>Install it like an app, works offline</small></div><span class="chev">›</span></button>` : ''}
      </div>
      <div class="fx-toggles">
        <button class="fx-btn on" data-act="prefsModal">⚙️ Settings <span class="fx-sum" translate="no">${soundEnabled() ? '🔊' : '🔇'} ${musicEnabled() ? '🎵' : ''} ${theme().icon} ${langInfo(uiLang).flag}</span></button>
      </div>
      ${offlineBadge()}
      <p class="center muted small" style="margin-top:auto">3–${MAX_PLAYERS} players · ${categoriesFor(S.settings.lang).length} topics · ${categoriesFor(S.settings.lang).reduce((s, c) => s + c.words.length, 0)} words</p>`;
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
    const night = S.settings.night.on;
    return `${topbar(night ? '🌙 Game night' : `${m.icon} ${m.name}`, { back: night ? 'go:night' : 'go:mode' })}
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
    return `${topbar(st.night.on ? '🌙 Game night' : `${m.icon} ${m.name}`, { back: 'go:setup' })}
      ${steps(2)}
      <div class="intro">
        <h1 class="h-title">Case rules</h1>
        <p class="muted">${n} players${offline ? ' · 📴 offline game, you\'ll get a code for every phone' : ''}</p>
      </div>
      ${settingsHTML(st, n, true)}
      <div class="sticky-bottom">
        <div class="err">${err ? esc(err) : ''}</div>
        <button class="btn btn-gold" data-act="startLocal" ${err ? 'disabled' : ''}>${offline ? '🔑 Create game code' : st.night.on ? '🌙 Start the game night' : '🗂️ Open the case'}</button>
      </div>`;
  },

  reveal() {
    const g = S.game;
    const p = g.players[g.idx];
    const next = g.players[g.idx + 1];
    const card = cardFor(g.round, p.id, (id) => g.players.find((x) => x.id === id).name, t);
    return `${topbar(`Case file ${g.idx + 1}/${g.players.length}`, { back: 'quit' })}
      <div class="progress-dots">${g.players.map((_, i) => `<i class="${i < g.idx ? 'done' : i === g.idx ? 'cur' : ''}"></i>`).join('')}</div>
      <div class="reveal">
        <div class="pass-to"><div class="kicker">Pass the phone to</div><div class="who"><span class="who-av">${esc(av(p, g.idx))}</span> ${esc(p.name)}</div></div>
        ${cardStage(card, p.name, 'local', g.roundNo)}
      </div>
      <div class="sticky-bottom">
        ${g.round.mode === 'questions' ? `<input id="answer-${g.idx}" class="text-input answer-input" data-input="answer" placeholder="✍️ Your secret answer…" maxlength="60" autocomplete="off" value="${esc(g.answers[p.id] || '')}" />` : ''}
        ${HOLD_BTN}
        <button class="btn btn-gold" data-act="nextReveal" ${g.seen && (g.round.mode !== 'questions' || g.answers[p.id]) ? '' : 'disabled'}>${next ? `Done, pass to ${esc(next.name)} →` : '🔎 Start the investigation'}</button>
      </div>`;
  },

  discuss() {
    const g = S.game;
    const starter = g.players.find((p) => p.id === g.round.starter);
    const r = g.round;
    const extra = r.mode === 'board' ? boardPanel({ ...r, categoryLabel: `${r.categoryIcon} ${r.categoryName}` }) : '';
    return `${topbar(roundTitle(g.roundNo, S.night), { back: 'quit', right: musicBtn() })}
      ${g.round.mode === 'draw' ? (g.blockUsed ? shieldNote(g.players.find((p) => p.id === g.round.protectedId)) : '') + drawPanel() : `${g.blockUsed ? shieldNote(g.players.find((p) => p.id === g.round.protectedId)) : starterBanner(starter.name, false, g.round.mode, g.round.direction)}
      ${seatingTable(g.players, g.round.starter, dirCenter(g.round.direction), drawOrder(g.round))}`}
      ${timerHTML(g.endsAt, g.round.timer)}
      ${extra}
      ${g.round.mode === 'questions' ? answersBoard(g.players, g.offline ? null : g.answers, g.qRevealed ? g.round.word : null, { canReveal: 'revealQLocal' }) : g.round.mode === 'draw' ? '' : `<div class="panel">${tipsFor(r.mode)}</div>`}
      <button class="btn btn-ghost" data-act="peek">👁️ Forgot your word? Check your card</button>
      <div class="sticky-bottom">
        ${r.mode === 'teams' ? (g.offline ? '<p class="center muted small" style="margin:0">Rival Teams: each player picks their team on the host\'s phone at the end.</p>' : '') + '<button class="btn btn-red" data-act="picksStart">🤝 Pick your teams</button>'
          : `<button class="btn btn-red" data-act="go" data-arg="vote">🔍 Guess imposter${g.round.count === 1 && g.round.mode !== 'mystery' ? '' : 's'}</button>`}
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
      <button class="btn btn-ghost" data-act="startBallot">🗳️ Secret ballot instead: pass the phone, everyone votes in private</button>
      <div class="sticky-bottom">
        <button class="btn btn-red" data-act="accuseLocal" ${ok ? '' : 'disabled'}>⚖️ ${label}</button>
      </div>`;
  },

  ballot() {
    const g = S.game;
    const b = g.ballot;
    const p = g.players[b.idx];
    const need = g.round.count;
    const mystery = g.round.mode === 'mystery';
    const ok = mystery || b.sel.length === need;
    if (!b.open) {
      return `${topbar(`Secret ballot ${b.idx + 1}/${g.players.length}`, { back: 'go:vote' })}
        <div class="progress-dots">${g.players.map((_, i) => `<i class="${i < b.idx ? 'done' : i === b.idx ? 'cur' : ''}"></i>`).join('')}</div>
        <div class="pass-to" style="margin:auto 0"><div class="kicker">Pass the phone to</div><div class="who"><span class="who-av">${esc(av(p, b.idx))}</span> ${esc(p.name)}</div>
          <p class="muted small">Nobody else look! Your vote stays secret until the tally.</p></div>
        <div class="sticky-bottom"><button class="btn btn-gold" data-act="ballotOpen">🤫 I'm ${esc(p.name)}: vote in secret</button></div>`;
    }
    return `${topbar(`${esc(p.name)}'s secret vote`)}
      <div class="center"><p class="muted" style="margin:0">${mystery ? 'Tap everyone you suspect, or nobody.' : `Pick <b>${need}</b> suspect${need > 1 ? 's' : ''}.`}</p></div>
      ${suspectsGrid(g.players.filter((x) => x.id !== p.id), b.sel, { act: 'ballotToggle' })}
      <div class="sticky-bottom"><button class="btn btn-red" data-act="ballotCast" ${ok ? '' : 'disabled'}>🗳️ ${mystery && !b.sel.length ? 'Vote: no imposters' : 'Cast my secret vote'}</button></div>`;
  },

  tally() {
    const g = S.game;
    const need = g.round.mode === 'mystery' ? null : g.round.count;
    const top = topFromTally(tallyVotes(g.ballot.votes), g.players.length, need);
    const pickable = need == null || top.length === need;
    const names = top.map((id) => g.players.find((p) => p.id === id).name);
    return `${topbar('The votes are in')}
      <div class="center"><h1 class="typed" style="font-weight:400;font-size:28px">The tally</h1>
        ${!pickable ? '<p class="muted small" style="margin:4px 0 0">It\'s a tie! Talk it out, then pick who to accuse.</p>' : ''}</div>
      ${tallyHTML(g.players, g.ballot.votes, need)}
      <div class="sticky-bottom">
        ${pickable ? `<button class="btn btn-red" data-act="accuseTop">⚖️ ${names.length ? `Accuse ${esc(names.join(' & '))}` : 'Accuse no one'}</button>` : ''}
        <button class="btn ${pickable ? 'btn-ghost' : 'btn-gold'}" data-act="tallyPick">${pickable ? 'Pick someone else' : '⚖️ Choose who to accuse'}</button>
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
    if (g.round.board) {
      return `${topbar('Last chance')}
        <div class="center"><div class="kicker">${esc(names.join(' & '))}</div>
          <h1 class="typed" style="font-weight:400;font-size:28px;margin-top:6px">Which square is it?</h1>
          <p class="muted">One guess only. Tap the word you think is the secret one.</p></div>
        ${boardHTML(g.round.board, { pick: g.boardPick ?? null, act: 'boardPick' })}
        <div class="sticky-bottom"><button class="btn btn-red" data-act="boardGuessLocal" ${g.boardPick == null ? 'disabled' : ''}>🎯 ${g.boardPick == null ? 'Tap a square' : `Guess “${esc(g.round.board[g.boardPick])}”`}</button></div>`;
    }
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
    return `${topbar(S.night ? `${tr('Case report')} ${g.roundNo}/${S.night.rounds}` : 'Case report', { back: 'quit' })}${resultsHTML({
      outcome: g.outcome,
      round: { ...r, categoryLabel: `${r.categoryIcon} ${r.categoryName}` },
      players: g.players,
      accused: g.accused,
      points: g.points,
      guess: g.guess,
      scoreRows,
      canOverride: 'overrideLocal',
      strokes: g.draw && g.draw.strokes,
      secrets: Object.fromEntries(g.players.map((p) => [p.id, playerSecrets(r, p.id, (id) => (g.players.find((x) => x.id === id) || {}).name, t, g.outcome && g.outcome.score)])),
      answers: r.mode === 'questions' && !g.offline ? g.answers : null,
      footer: S.night ? nightFooter(S.night, 'nextLocal', 'nightAwardsLocal') + '<button class="btn btn-ghost" data-act="home">🏠 Home</button>'
        : `<button class="btn btn-gold" data-act="startLocal">${g.offline ? '🔁 Next case (new round code)' : '🔁 Next case (same players)'}</button>
        <div class="btn-row"><button class="btn btn-ghost" data-act="go" data-arg="setup">⚙️ Edit setup</button><button class="btn btn-ghost" data-act="home">🏠 Home</button></div>`,
    })}`;
  },

  // ------------------------------------------------ game night (pass & play)
  night() {
    const cfg = S.settings.night;
    return `${topbar('🌙 Game night', { back: 'nightBack' })}
      <div class="intro"><h1 class="h-title">Plan the night</h1>
        <p class="muted">Play several cases in a row, each in a different mode. At the end everyone gets an award.</p></div>
      <div class="panel tight">${nightConfigHTML(cfg)}</div>
      <div class="panel howto"><h3>Awards include</h3><p style="margin:0">🏆 Night MVP · 🎭 Master of Disguise · 🔎 Sherlock · 🧠 Mind Reader · 😬 Most Suspicious · 🤡 Easily Fooled… and something for everyone.</p></div>
      <p class="help center" style="margin:0">Tip: use the 🗳️ secret ballot when you vote, so the awards know who voted for whom.</p>
      <div class="sticky-bottom"><button class="btn btn-gold" data-act="go" data-arg="setup">Next: players →</button></div>`;
  },

  picks() {
    const g = S.game;
    const b = g.picks;
    const p = g.players[b.idx];
    if (!b.open) {
      return `${topbar(`Pick your team ${b.idx + 1}/${g.players.length}`, { back: 'picksBack' })}
        <div class="progress-dots">${g.players.map((_, i) => `<i class="${i < b.idx ? 'done' : i === b.idx ? 'cur' : ''}"></i>`).join('')}</div>
        <div class="pass-to" style="margin:auto 0"><div class="kicker">Pass the phone to</div><div class="who"><span class="who-av">${esc(av(p, b.idx))}</span> ${esc(p.name)}</div>
          <p class="muted small">Nobody else look! Your picks stay secret until the end.</p></div>
        <div class="sticky-bottom"><button class="btn btn-gold" data-act="picksOpen">🤫 I'm ${esc(p.name)}: pick in secret</button></div>`;
    }
    const myWord = teamOf(g.round, p.id) === 'A' ? g.round.word : g.round.alt;
    return `${topbar(`${esc(p.name)}'s picks`)}
      <div class="center"><p class="muted" style="margin:0">Your word was <b translate="no">${esc(myWord)}</b>.</p>
        <h2 class="typed" style="font-weight:400;margin:8px 0 0">Who had the same word as you?</h2>
        <p class="muted small" style="margin:4px 0 0">+1 for each right teammate, −1 for each wrong one.</p></div>
      ${suspectsGrid(g.players.filter((x) => x.id !== p.id), b.sel, { act: 'pickToggle', stamp: 'TEAMMATE' })}
      <div class="panel"><div class="txt" style="margin-bottom:8px"><b>What was the other team's word?</b><small class="muted"> +2 if you're right</small></div>
        <input id="teamguess-${b.idx}" class="text-input" placeholder="Your guess (optional)" maxlength="40" autocomplete="off" data-keep="no" /></div>
      <div class="sticky-bottom"><button class="btn btn-red" data-act="picksCast">🤝 Lock in my picks</button></div>`;
  },

  awards() {
    const n = S.night;
    const players = (S.game ? S.game.players : []).map((p) => ({ key: streakKey(p.name), name: p.name, avatar: p.avatar }));
    const awards = nightAwards(n, players);
    return `${topbar('Game night', { back: 'home' })}
      ${awardsHTML(awards, n)}
      <div class="sticky-bottom">
        <button class="btn btn-gold" data-act="shareAwards">📤 Share the awards</button>
        <div class="btn-row"><button class="btn btn-ghost" data-act="nightAgain">🌙 Another night</button><button class="btn btn-ghost" data-act="home">🏠 Home</button></div>
      </div>`;
  },

  // ------------------------------------------------ community word packs
  packs() {
    const P = S.packs;
    const st = packSettings();
    const lang = P.lang || st.lang;
    const admin = !!Packs.adminKey();
    const tabs = [['popular', '🔥 Popular'], ['new', '✨ New'], ['mine', '👤 Mine'], ...(admin ? [['reported', '🚩 Reported']] : [])];
    let list;
    if (P.loading && !P.list) list = '<div class="waiting"><div class="spinner"></div><div>Loading packs…</div></div>';
    else if (P.error) {
      const kept = Object.values(Packs.cachedPacks());
      list = `<p class="offline-badge warn">${esc(P.error)}</p>${kept.length ? `<h3 class="group-title">📱 On this phone</h3><div class="pack-list">${kept.map((p) => packCard({ ...p, words: p.words.length }, st)).join('')}</div>` : ''}`;
    } else if (P.list && !P.list.length) {
      list = `<div class="panel center"><div style="font-size:40px">🌱</div><p class="muted" style="margin:6px 0 0">${P.tab === 'mine' ? 'You haven\'t made any packs yet.' : P.q ? 'No packs match that search.' : 'No packs in this language yet. Be the first to make one!'}</p></div>`;
    } else if (P.list) {
      list = `<div class="pack-list">${P.list.map((p) => packCard(p, st)).join('')}</div>${P.more ? '<button class="btn btn-ghost" data-act="packsMore">Show more</button>' : ''}`;
    }
    return `${topbar('🌍 Word packs', { back: 'packsBack' })}
      <p class="center muted" style="margin:0">Word packs made by Alibi players. Add one to your game, or make your own and let friends add to it.</p>
      <button class="btn btn-gold" data-act="packNew">＋ Make a word pack</button>
      <div class="seg">${tabs.map(([k, l]) => `<button class="${P.tab === k ? 'on' : ''}" data-act="packsTab" data-arg="${k}">${l}</button>`).join('')}</div>
      ${P.tab === 'mine' || P.tab === 'reported' ? '' : `<div class="btn-row"><input id="packq" class="text-input" placeholder="🔎 Search packs" maxlength="30" autocomplete="off" enterkeyhint="search" value="${esc(P.q)}" />
        <button class="btn btn-ghost" style="flex:none;width:auto;min-height:56px" data-act="packsSearch">Go</button></div>
      <div class="seg" translate="no">${LANGS.map((l) => `<button class="${lang === l.id ? 'on' : ''}" data-act="packsLang" data-arg="${l.id}">${langInfo(l.id).flag} ${langInfo(l.id).name}</button>`).join('')}</div>`}
      ${list || ''}
      <div class="center" style="margin-top:auto"><button class="btn-link small" data-act="modModal">${admin ? '🛡️ Moderator mode on' : 'Moderators'}</button></div>`;
  },

  pack() {
    const P = S.pack;
    const back = topbar('Word pack', { back: 'packBack' });
    if (!P || (P.loading && !P.data)) return `${back}<div class="waiting" style="margin:auto"><div class="spinner"></div><div>Loading…</div></div>`;
    if (!P.data) return `${back}<p class="offline-badge warn">${esc(P.error || 'Could not load this pack.')}</p>`;
    const d = P.data;
    const st = packSettings();
    const on = st.categories.includes(`pack:${d.id}`);
    const admin = !!Packs.adminKey();
    const owner = d.mine || admin;
    const rating = { family: '👨‍👩‍👧 Family', standard: '🙂 Everyone', adult: '🌶️ 18+' }[d.rating];
    const words = d.words.map((w) => `<button class="chip word ${w.hidden ? 'hidden' : ''}" data-act="${owner ? 'packRemoveWord' : 'noop'}" data-arg="${esc(w.word)}" translate="no">${esc(w.word)}${w.hint ? ` <small>· ${esc(w.hint)}</small>` : ''}${owner ? ' <i>✕</i>' : ''}</button>`).join('');
    return `${topbar(`${esc(d.icon)} <span translate="no">${esc(d.name)}</span>`, { back: 'packBack' })}
      <div class="pack-head">
        <div class="pack-icon">${esc(d.icon)}</div>
        <div><b translate="no">${esc(d.name)}</b>
          <small>${metaLine([wordsText(d.words.length), langInfo(d.lang).flag, rating, `played ${d.plays || 0}×`])}</small>
          <small>${metaLine([d.open ? '✏️ Anyone can add words' : '🔒 Only the maker adds words', d.mine && '👤 Your pack', d.hidden && '🚩 Hidden after reports'])}</small></div>
      </div>
      ${P.offline ? '<p class="offline-badge">📴 Saved copy. Connect to see new words.</p>' : ''}
      <button class="btn ${on ? 'btn-ghost' : 'btn-gold'}" data-act="packUse" data-arg="${d.id}">${on ? '✓ In your game (tap to remove)' : '＋ Use in my game'}</button>
      ${d.words.length < BOARD_SIZE ? `<p class="help center" style="margin:0">Add ${BOARD_SIZE - d.words.length} more word${BOARD_SIZE - d.words.length === 1 ? '' : 's'} to use it in Evidence Board too.</p>` : ''}
      <section class="group"><h3 class="group-title">🔤 Words${owner ? ' <span class="muted">tap ✕ to remove</span>' : ''}</h3><div class="chips">${words}</div></section>
      ${d.canAdd && !P.offline ? `<section class="group"><h3 class="group-title">＋ Add words</h3>
        <textarea id="packadd" class="text-input area" rows="4" placeholder="One word per line. Add a hint after a | if you like:
Pizza | Italian"></textarea>
        ${P.msg ? `<p class="help" style="margin:0">${P.msg}</p>` : ''}
        <button class="btn btn-ghost" data-act="packAddWords">＋ Add to the pack</button></section>` : !P.offline ? '<p class="help center">Only the person who made this pack can add words.</p>' : ''}
      ${P.offline ? '' : `<div class="btn-row">
        ${d.mine ? '' : '<button class="btn btn-ghost small" data-act="packReportModal">🚩 Report</button>'}
        ${owner ? '<button class="btn btn-ghost small" data-act="packEditModal">✏️ Edit</button><button class="btn btn-ghost small" data-act="packDelete">🗑️ Delete</button>' : ''}
        ${admin ? '<button class="btn btn-ghost small" data-act="packRestore">♻️ Restore</button>' : ''}
      </div>`}`;
  },

  'pack-new'() {
    const N = newPackDraft();
    const words = parseWordLines(N.words);
    const { bad } = screenWords(words, N.rating);
    const ok = words.length - bad.length;
    const ai = S.ai || {};
    const aiBox = ai.enabled ? `
      <section class="panel tight ai-box">
        <div class="set-row col"><div class="txt"><b>✨ Make it with AI</b><small>Type any topic and the AI writes the words and hints for you, in the language and for the people you picked above. Check them before you publish.</small></div>
          <div class="ai-row"><input id="aitheme" class="text-input" data-input="aitheme" maxlength="40" placeholder="e.g. Harry Potter, 90s cartoons, the beach" value="${esc(ai.theme || '')}" autocomplete="off" />
          <button class="btn btn-gold small" data-act="aiMake" ${ai.busy ? 'disabled' : ''}>${ai.busy ? '⏳ Thinking…' : '✨ Make words'}</button></div>
          ${ai.existing ? `<button class="btn btn-ghost small" data-act="packOpen" data-arg="${esc(ai.existing.id)}">📦 There's already a pack called “${esc(ai.existing.name)}”. Open it</button>` : ''}
          ${ai.made ? `<p class="help" style="margin:0">✨ The AI wrote these words in ${esc(langInfo(N.lang).name)}. Fix or delete anything that's wrong.</p>
          <button class="btn btn-ghost small" data-act="aiFresh" ${ai.busy ? 'disabled' : ''}>🔄 Ask for more words</button>` : ''}
        </div>
      </section>` : '';
    return `${topbar('Make a word pack', { back: 'go:packs' })}
      <div class="panel tight">
        <div class="set-row col"><div class="txt"><b>Name</b></div>
          <input id="pname" class="text-input" data-input="pname" maxlength="${PACK_LIMITS.nameMax}" placeholder="e.g. Our School, Marvel, Family in-jokes" value="${esc(N.name)}" autocomplete="off" /></div>
        <div class="set-row col"><div class="txt"><b>Icon</b></div>
          <div class="icon-grid">${PACK_ICONS.map((ic) => `<button class="${N.icon === ic ? 'on' : ''}" data-act="packIcon" data-arg="${ic}">${ic}</button>`).join('')}</div></div>
        <div class="set-row col"><div class="txt"><b>Language</b></div>
          <div class="seg" translate="no">${LANGS.map((l) => `<button class="${N.lang === l.id ? 'on' : ''}" data-act="packLang" data-arg="${l.id}">${langInfo(l.id).flag} ${langInfo(l.id).name}</button>`).join('')}</div></div>
        <div class="set-row col"><div class="txt"><b>Who is it for?</b></div>
          <div class="seg">${[['family', '👨‍👩‍👧 Family'], ['standard', '🙂 Everyone'], ['adult', '🌶️ 18+']].map(([k, l]) => `<button class="${N.rating === k ? 'on' : ''}" data-act="packRating" data-arg="${k}">${l}</button>`).join('')}</div></div>
        <button class="set-row pref" data-act="packOpenToggle" aria-pressed="${N.open}"><div class="txt"><b>✏️ Let anyone add words</b><small>Turn off if only you should add words.</small></div><span class="switch ${N.open ? 'on' : ''}" aria-hidden="true"></span></button>
      </div>${aiBox}
      <section class="group"><h3 class="group-title">🔤 Words <span class="muted" id="pcount">${esc(tr(wordCountText(ok)))}</span></h3>
        <textarea id="pwords" class="text-input area" data-input="pwords" rows="9" placeholder="One word per line. Add a hint for the imposter after a | if you like:
Mr Jones | maths
School trip
Fire drill">${esc(N.words)}</textarea>
        <div id="pbad">${badWordsHTML(bad)}</div></section>
      <p class="help" style="margin:0">🌍 Everyone who uses Alibi can see and play your pack. <b>Don't add full names, addresses or anything private.</b> Rude packs get reported and removed.</p>
      <div class="sticky-bottom"><button class="btn btn-gold" data-act="packPublish" ${N.busy ? 'disabled' : ''}>🌍 Publish the pack</button></div>`;
  },

  // ------------------------------------------------ multi-phone chooser
  multi() {
    return `${topbar('Multiple phones', { back: 'home' })}
      <p class="center muted" style="margin:0">Everyone plays on their own phone.</p>
      <div class="home-actions" style="margin-top:4px">
        <button class="home-card primary" data-act="playOnline"><div class="emoji">📡</div><div><b>Online room</b><small>Join with a room code. Live voting on every phone. Needs internet.</small></div><span class="chev">›</span></button>
        <button class="home-card primary" data-act="hostOffline"><div class="emoji">📴</div><div><b>Host offline game</b><small>No internet needed. Your phone makes a code everyone types in.</small></div><span class="chev">›</span></button>
        <button class="home-card" data-act="go" data-arg="off-join"><div class="emoji">🔑</div><div><b>Join offline game</b><small>Type the code from the host's phone</small></div><span class="chev">›</span></button>
        <button class="home-card" data-act="go" data-arg="tv-join"><div class="emoji">📺</div><div><b>TV screen</b><small>Show an online room on a TV or laptop for everyone to watch</small></div><span class="chev">›</span></button>
      </div>
      <div class="panel howto"><h3>How offline works</h3>
        <p style="margin:0">Every phone works out the same secret round from the host's code, with nothing sent over the internet. Each phone only needs to have opened Alibi once with a connection (adding it to your home screen is best). After that it works in airplane mode.</p>
      </div>`;
  },

  'off-host'() {
    const g = S.game;
    const url = joinUrl(location.origin, g.code, g.players.map((p) => p.name), g.players.map((p) => p.avatar));
    const me = g.mySeat && g.players.find((p) => p.id === g.mySeat);
    const card = me ? cardFor(g.round, me.id, (id) => g.players.find((x) => x.id === id).name, t) : null;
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
      <input id="offcode" class="code-input code-long" placeholder="XXXXXX-XXXXXX-XXXXXX" maxlength="20" autocomplete="off" autocapitalize="characters" spellcheck="false" />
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
      const card = cardFor(G.round, me.id, (id) => players.find((x) => x.id === id).name, t);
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
    const err = settings.night.on ? nightError(settings, st.players.length) : validate(settings, st.players.length);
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
        <button class="btn-link small tv-link" data-act="tvModal">📺 ${st.tvs ? `TV connected (${st.tvs})` : 'Show it on a TV or laptop'}</button>
      </div>
      ${hostOffline ? '<button class="btn btn-ghost" data-act="oClaimHost">👑 Host went offline. Take over as host</button>' : ''}
      ${settings.night.on ? `<div class="mode-pill"><span style="font-size:24px">🌙</span><b>Game night · ${settings.night.rounds} cases</b></div>`
        : `<button class="mode-pill" data-act="${host ? 'oModeModal' : 'noop'}"><span style="font-size:24px">${m.icon}</span><b>${m.name} mode</b>${host ? '<span class="gold small">Change</span>' : ''}</button>`}
      <div class="panel">
        <div class="section-title"><h3>Suspects</h3><span class="muted">${st.players.length} joined</span></div>
        <p class="help">${host ? 'Put players <b>in seating order</b> (clockwise) with the arrows.' : 'The host arranges everyone in seating order.'} Tap your own face to change your character.</p>
        <div class="players">${rows}</div>
      </div>
      ${chatPanel(st)}
      ${host ? settingsHTML(settings, st.players.length, true, { online: true }) : rulesSummary(settings)}
      <div class="sticky-bottom">
        ${host
          ? `<div class="err">${err ? esc(err) : ''}</div><button class="btn btn-gold" data-act="oStart" ${err ? 'disabled' : ''}>${settings.night.on ? '🌙 Start the game night' : '🗂️ Open the case'}</button>`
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
        ${st.round.mode === 'questions' ? (ready ? `<p class="center muted" style="margin:0">Your answer: <b>“${esc(st.myAnswer || '')}”</b></p>` : `<input id="oanswer" class="text-input answer-input" data-input="answer" placeholder="✍️ Your secret answer…" maxlength="60" autocomplete="off" value="${esc(S.on.answer || '')}" />`) : ''}
        ${ready ? '' : HOLD_BTN}
        <div class="who-list">${inRound.map((p) => `<span class="${st.ready.includes(p.id) ? 'ok' : ''}">${st.ready.includes(p.id) ? '✓ ' : ''}${esc(p.name)}</span>`).join('')}</div>
        ${ready ? '<button class="btn btn-ghost" disabled>Waiting for the others…</button>'
          : `<button class="btn btn-gold" data-act="oReady" ${seen && (st.round.mode !== 'questions' || (S.on.answer || '').trim()) ? '' : 'disabled'}>${st.round.mode === 'questions' ? '📨 Lock in my answer' : '👍 Got it'}</button>`}
        ${host ? '<button class="btn-link small" data-act="oSend" data-arg="skipReveal">Skip waiting and start the discussion</button>' : ''}
      </div>`;
  },

  'o-discuss'() {
    const st = S.on.state;
    const host = st.hostId === st.you;
    const r = st.round;
    const hostP = st.players.find((p) => p.id === st.hostId);
    const teams = r.mode === 'teams';
    return `${topbar(roundTitle(st.roundNo, st.night), { back: 'oLeave', right: musicBtn() })}
      ${discussTop(st)}
      ${timerHTML(st.endsAt, r.timer, st.skew)}
      ${discussExtras(st, { canReveal: host ? 'oRevealQ' : null })}
      ${chatPanel(st)}
      ${st.card ? '<button class="btn btn-ghost" data-act="peekSelf">👁️ Check my card again</button>' : ''}
      <div class="sticky-bottom">
        ${host ? (teams ? '<button class="btn btn-red" data-act="oSend" data-arg="callTeams">🤝 Pick your teams</button>'
          : `<button class="btn btn-red" data-act="oVoteCall">🔍 Guess imposter${r.voteCount === 1 ? '' : 's'}: start the vote</button>`)
          : `<p class="center muted small" style="margin:0">When you're ready, ${esc(hostP ? hostP.name : 'the host')} ${teams ? 'starts the team picks' : 'starts the vote'}.</p>`}
      </div>`;
  },

  'o-teams'() {
    const st = S.on.state;
    const host = st.hostId === st.you;
    const inRound = st.players.filter((p) => st.round.playerIds.includes(p.id));
    const done = st.teamsDone || [];
    const list = `<div class="who-list">${inRound.map((p) => `<span class="${done.includes(p.id) ? 'ok' : ''}">${done.includes(p.id) ? '✓ ' : ''}${esc(p.name)}</span>`).join('')}</div>`;
    if (st.card && !done.includes(st.you)) {
      return `${topbar('Pick your team', { right: statusPill() })}
        <div class="center"><p class="muted" style="margin:0">Your word was <b translate="no">${esc(st.card.word)}</b>.</p>
          <h2 class="typed" style="font-weight:400;margin:8px 0 0">Who had the same word as you?</h2>
          <p class="muted small" style="margin:4px 0 0">+1 for each right teammate, −1 for each wrong one.</p></div>
        ${suspectsGrid(inRound.filter((p) => p.id !== st.you), S.on.sel, { act: 'oTeamToggle', stamp: 'TEAMMATE' })}
        <div class="panel"><div class="txt" style="margin-bottom:8px"><b>What was the other team's word?</b><small class="muted"> +2 if you're right</small></div>
          <input id="oteamguess" class="text-input" placeholder="Your guess (optional)" maxlength="40" autocomplete="off" /></div>
        ${list}
        <div class="sticky-bottom"><button class="btn btn-red" data-act="oTeamPick">🤝 Lock in my picks</button></div>`;
    }
    return `${topbar('Picking teams', { right: statusPill() })}
      <div class="waiting" style="margin:auto 0"><div style="font-size:56px">🤝</div><div>Everyone is secretly picking their teammates…</div></div>
      ${list}
      <div class="sticky-bottom">${host ? '<button class="btn-link small" data-act="oFinishTeams">Finish now (count the picks so far)</button>' : ''}</div>`;
  },

  'o-awards'() {
    const st = S.on.state;
    const host = st.hostId === st.you;
    return `${topbar('Game night', { back: 'oLeave', right: statusPill() })}
      ${awardsHTML(st.awards || [], st.night)}
      <div class="sticky-bottom">
        <button class="btn btn-gold" data-act="shareAwards">📤 Share the awards</button>
        ${host ? '<button class="btn btn-ghost" data-act="oSend" data-arg="lobby">⚙️ Back to the lobby</button>' : ''}
      </div>`;
  },

  'o-vote'() {
    const st = S.on.state;
    const host = st.hostId === st.you;
    const inRound = st.players.filter((p) => st.round.playerIds.includes(p.id));
    const need = st.round.voteCount;
    const mystery = need == null;
    const k = S.on.sel.length;
    const canVote = !!st.card;
    const ok = mystery || k === need;
    const voted = !!st.myVote;
    const nVoted = inRound.filter((p) => st.voted.includes(p.id)).length;
    return `${topbar('The vote', { back: host ? 'oBackDiscuss' : null, right: statusPill() })}
      <div class="center">
        <h1 class="typed" style="font-weight:400;font-size:28px">Who's the imposter?</h1>
        <p class="muted" style="margin:6px 0 0">${mystery ? 'Tap everyone you suspect, or nobody.' : `Pick <b>${need}</b> suspect${need > 1 ? 's' : ''}.`} 🤫 Your vote is secret until everyone has voted.</p>
      </div>
      ${suspectsGrid(inRound.filter((p) => p.id !== st.you), S.on.sel, { act: canVote ? 'oToggle' : 'noop' })}
      <div class="who-list">${inRound.map((p) => `<span class="${st.voted.includes(p.id) ? 'ok' : ''}">${st.voted.includes(p.id) ? '✓ ' : ''}${esc(p.name)}</span>`).join('')}</div>
      <div class="sticky-bottom">
        ${canVote ? `<button class="btn ${voted ? 'btn-ghost' : 'btn-gold'}" data-act="oVote" ${ok ? '' : 'disabled'}>${voted ? '🔄 Update my vote' : mystery && !k ? '🗳️ Vote: no imposters' : '🗳️ Lock in my vote'}</button>` : ''}
        ${host ? `<button class="btn-link small" data-act="oSend" data-arg="revealVotes">Reveal the votes now (${nVoted}/${inRound.length} voted)</button>` : '<p class="center muted small" style="margin:0">The votes are revealed once everyone has voted.</p>'}
      </div>`;
  },

  'o-tally'() {
    const st = S.on.state;
    const host = st.hostId === st.you;
    const inRound = st.players.filter((p) => st.round.playerIds.includes(p.id));
    const top = topVoted(st);
    const names = top.map((id) => (inRound.find((p) => p.id === id) || {}).name).filter(Boolean);
    return `${topbar('The votes are in', { right: statusPill() })}
      <div class="center"><h1 class="typed" style="font-weight:400;font-size:28px">The tally</h1></div>
      ${tallyHTML(inRound, st.votes, st.round.voteCount)}
      <div class="sticky-bottom">
        ${host ? `<button class="btn btn-red" data-act="oAccuseModal">⚖️ ${names.length ? `Accuse ${esc(names.join(' & '))}` : 'Make the final accusation'}</button>
          <button class="btn-link small" data-act="oBackDiscuss">↩ Back to the discussion</button>`
          : `<p class="center muted small" style="margin:0">${esc((st.players.find((p) => p.id === st.hostId) || {}).name || 'The host')} makes the final accusation.</p>`}
      </div>`;
  },

  'o-guess'() {
    const st = S.on.state;
    const imps = st.round.imposters || [];
    const names = imps.map((id) => (st.players.find((p) => p.id === id) || {}).name || '?');
    const mine = imps.includes(st.you);
    if (mine && st.round.board) {
      const pick = S.on.boardPick ?? null;
      return `${topbar('Last chance', { right: statusPill() })}
        <div class="verdict"><div class="verdict-stamp lose">CAUGHT!</div>
          <h1>They found you</h1><p class="muted" style="margin:0">Tap the square you think is the secret word to steal the win. One shot.</p></div>
        ${boardHTML(st.round.board, { pick, act: 'oBoardPick' })}
        <div class="sticky-bottom"><button class="btn btn-red" data-act="oGuessCell" ${pick == null ? 'disabled' : ''}>🎯 ${pick == null ? 'Tap a square' : `Guess “${esc(st.round.board[pick])}”`}</button></div>`;
    }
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
      </div>
      ${st.round.board ? boardHTML(st.round.board) : ''}`;
  },

  'o-results'() {
    const st = S.on.state;
    const host = st.hostId === st.you;
    const r = st.round;
    const inRound = st.players.filter((p) => r.playerIds.includes(p.id));
    const scoreRows = st.players.map((p) => ({ name: p.name, avatar: p.avatar, score: p.score || 0 })).sort((a, b) => b.score - a.score);
    const hostP = st.players.find((p) => p.id === st.hostId);
    return `${topbar(st.night ? `${tr('Case report')} ${st.night.idx + 1}/${st.night.rounds}` : 'Case report', { back: 'oLeave', right: statusPill() })}${resultsHTML({
      outcome: st.outcome,
      round: { ...r, categoryLabel: r.categoryName },
      players: inRound,
      accused: st.accused,
      points: st.points,
      guess: st.guess,
      scoreRows,
      canOverride: host ? 'oOverride' : null,
      strokes: st.draw && st.draw.strokes,
      secrets: st.secrets,
      answers: st.answers,
      clues: st.clues && st.clues.list,
      footer: host
        ? (st.night ? nightFooter(st.night, 'oAgain', 'oAwards') : '<button class="btn btn-gold" data-act="oSend" data-arg="again">🔁 Next case</button>')
          + '<button class="btn btn-ghost" data-act="oLobby">⚙️ Back to lobby (change settings)</button>'
        : `<p class="center muted small" style="margin:0">Waiting for ${esc(hostP ? hostP.name : 'the host')} to ${st.night && st.night.last ? 'show the awards' : 'start the next case'}…</p>`,
    })}${chatPanel(st)}`;
  },

  // ------------------------------------------------ TV screen
  'tv-join'() {
    return `${topbar('📺 TV screen', { back: 'go:multi' })}
      <div class="intro"><h1 class="h-title">Show the game on a big screen</h1>
        <p class="muted">Open Alibi on a TV, laptop or tablet that everyone can see. Players join the room on their phones. This screen shows the table, the timer, the votes and the big reveals.</p></div>
      <div class="panel" style="display:flex;flex-direction:column;gap:12px">
        <input id="tvcode" class="code-input" placeholder="CODE" maxlength="4" autocomplete="off" autocapitalize="characters" data-input="tvcode" />
        <button class="btn btn-gold" data-act="tvJoin">📺 Show this room</button>
      </div>
      <div class="center muted small typed" style="letter-spacing:3px">— OR —</div>
      <button class="btn btn-ghost" data-act="tvHost">🗂️ Start a new room on this screen</button>
      <p class="help center" style="margin:0">With a new room, the first phone to join becomes the host and picks the mode and rules.</p>`;
  },
  'tv-connecting'() {
    return `<div class="tv-top">${tvBrand()}<button class="icon-btn" data-act="tvLeave" aria-label="Close">✕</button></div>
      <div class="waiting" style="margin:auto"><div class="spinner"></div><div>${S.tv && S.tv.status === 'reconnecting' ? 'Reconnecting…' : 'Connecting to the room…'}</div></div>`;
  },
  'tv-lobby'() {
    const st = S.tv.state;
    const settings = normalizeSettings(st.settings);
    const m = MODE_MAP[settings.mode];
    const url = `${location.origin}/?room=${st.code}`;
    return tvFrame(st, `
      <div class="tv-join-card">
        <div class="lbl">JOIN ON YOUR PHONE</div>
        <div class="tv-url">${esc(location.host)}</div>
        <div class="tv-code" translate="no">${esc(st.code)}</div>
        <div class="qr-wrap">${qrSVG(url)}</div>
      </div>`, `
      <div class="mode-pill">${settings.night.on ? `<span>🌙</span><b>Game night · ${settings.night.rounds} cases</b>` : `<span>${m.icon}</span><b>${m.name} mode</b>`}</div>
      <div class="tv-players">${st.players.map((p, i) => `<div class="tv-player ${p.connected ? '' : 'off'}"><span class="av">${esc(av(p, i))}</span><b translate="no">${esc(p.name)}</b>${p.id === st.hostId ? '<i>👑</i>' : ''}</div>`).join('') || '<p class="muted">Nobody has joined yet.</p>'}</div>
      <div class="waiting"><div class="spinner"></div><div>${st.players.length ? `Waiting for ${esc((st.players.find((p) => p.id === st.hostId) || {}).name || 'the host')} to start…` : 'The first phone to join will be the host.'}</div></div>
      ${chatPanel(st, { tv: true })}`);
  },
  'tv-reveal'() {
    const st = S.tv.state;
    const inRound = st.players.filter((p) => st.round.playerIds.includes(p.id));
    const m = MODE_MAP[st.round.mode];
    return tvFrame(st, `<div class="tv-big"><div class="tv-emoji">🤫</div><h1>Everyone, check your phone</h1>
        <p class="muted">Press and hold to see your secret card. Don't let anyone see!</p>
        <div class="mode-pill"><span>${m.icon}</span><b>${m.name}</b></div></div>`,
      `<div class="tv-players">${inRound.map((p, i) => `<div class="tv-player ${st.ready.includes(p.id) ? 'ready' : ''}"><span class="av">${esc(av(p, i))}</span><b translate="no">${esc(p.name)}</b>${st.ready.includes(p.id) ? '<i>✓</i>' : ''}</div>`).join('')}</div>`);
  },
  'tv-discuss'() {
    const st = S.tv.state;
    return tvFrame(st, discussTop(st, { tv: true }), `${timerHTML(st.endsAt, st.round.timer, st.skew)}${discussExtras(st, { tv: true })}${chatPanel(st, { tv: true })}`);
  },
  'tv-vote'() {
    const st = S.tv.state;
    const inRound = st.players.filter((p) => st.round.playerIds.includes(p.id));
    return tvFrame(st, `<div class="tv-big"><div class="tv-emoji">🗳️</div><h1>Time to vote!</h1><p class="muted">Vote on your phone. Votes stay secret until everyone has voted.</p></div>`,
      `<div class="tv-players">${inRound.map((p, i) => `<div class="tv-player ${st.voted.includes(p.id) ? 'ready' : ''}"><span class="av">${esc(av(p, i))}</span><b translate="no">${esc(p.name)}</b>${st.voted.includes(p.id) ? '<i>✓</i>' : ''}</div>`).join('')}</div>`);
  },
  'tv-tally'() {
    const st = S.tv.state;
    const inRound = st.players.filter((p) => st.round.playerIds.includes(p.id));
    return tvFrame(st, `<div class="tv-big"><div class="tv-emoji">🗳️</div><h1 class="typed">The votes are in</h1>
        <p class="muted">Who will ${esc((st.players.find((p) => p.id === st.hostId) || {}).name || 'the host')} accuse?</p></div>`, tallyHTML(inRound, st.votes, st.round.voteCount));
  },
  'tv-guess'() {
    const st = S.tv.state;
    const imps = st.round.imposters || [];
    const names = imps.map((id) => (st.players.find((p) => p.id === id) || {}).name || '?');
    return tvFrame(st, `<div class="tv-big"><div class="verdict-stamp win">CAUGHT!</div><h1>${esc(names.join(' & '))}</h1>
        <div class="waiting"><div class="spinner"></div><div>${imps.length > 1 ? 'are' : 'is'} guessing the secret word…</div></div></div>`,
      st.round.board ? boardHTML(st.round.board) : '');
  },
  'tv-teams'() {
    const st = S.tv.state;
    const inRound = st.players.filter((p) => st.round.playerIds.includes(p.id));
    const done = st.teamsDone || [];
    return tvFrame(st, `<div class="tv-big"><div class="tv-emoji">🤝</div><h1>Picking teams…</h1><p class="muted">Everyone secretly picks who had the same word.</p></div>`,
      `<div class="tv-players">${inRound.map((p, i) => `<div class="tv-player ${done.includes(p.id) ? 'ready' : ''}"><span class="av">${esc(av(p, i))}</span><b translate="no">${esc(p.name)}</b>${done.includes(p.id) ? '<i>✓</i>' : ''}</div>`).join('')}</div>`);
  },
  'tv-results'() {
    const st = S.tv.state;
    const r = st.round;
    const inRound = st.players.filter((p) => r.playerIds.includes(p.id));
    return `<div class="tv-top">${tvBrand(st)}<button class="icon-btn" data-act="tvLeave" aria-label="Close">✕</button></div>
      <div class="tv-results">${resultsHTML({
        outcome: st.outcome, round: { ...r, categoryLabel: r.categoryName }, players: inRound, accused: st.accused, points: st.points, guess: st.guess,
        scoreRows: [], canOverride: null, strokes: st.draw && st.draw.strokes, secrets: st.secrets, answers: st.answers, clues: st.clues && st.clues.list, footer: '',
      })}</div>`;
  },
  'tv-awards'() {
    const st = S.tv.state;
    return `<div class="tv-top">${tvBrand(st)}<button class="icon-btn" data-act="tvLeave" aria-label="Close">✕</button></div>
      <div class="tv-results">${awardsHTML(st.awards || [], st.night)}</div>`;
  },
};

/** Top of the discussion screen (online and TV): drawing, typed clues, or who goes first. */
function discussTop(st, { tv = false } = {}) {
  const r = st.round;
  const inRound = st.players.filter((p) => r.playerIds.includes(p.id));
  const shield = st.blocked ? shieldNote(st.players.find((p) => p.id === st.blocked)) : '';
  if (r.mode === 'draw') return shield + drawPanel();
  if (st.clues) return shield + cluesPanel(st, { tv });
  const starter = st.players.find((p) => p.id === r.starter) || { name: '?' };
  return `${shield || starterBanner(starter.name, !tv && starter.id === st.you, r.mode, r.direction)}
    ${seatingTable(inRound, r.starter, dirCenter(r.direction), drawOrder({ ...r, playerIds: inRound.map((p) => p.id) }))}`;
}
/** Board, answers or tips under the timer. */
function discussExtras(st, { canReveal = null, tv = false } = {}) {
  const r = st.round;
  const inRound = st.players.filter((p) => r.playerIds.includes(p.id));
  let html = r.board ? boardPanel(r) : '';
  if (r.mode === 'questions') html += answersBoard(inRound, st.answers, st.question, { canReveal });
  else if (r.mode !== 'draw' && !st.clues && !tv) html += `<div class="panel">${tipsFor(r.mode)}</div>`;
  return html;
}

/** Play apart: everyone types their clue in turn. */
function cluesPanel(st, { tv = false } = {}) {
  const c = st.clues;
  const players = st.players;
  const P = (id) => players.find((p) => p.id === id) || { name: '?' };
  const mine = !tv && !c.done && c.pid === st.you;
  const host = !tv && st.hostId === st.you;
  const who = P(c.pid);
  const order = drawOrder(st.round).map((id) => P(id).name);
  const status = c.done
    ? `<div class="turn-pill done">✅ All clues are in! Talk it over${st.round.mode === 'teams' ? '' : ', then vote'}.</div>`
    : `<div class="turn-pill ${mine ? 'mine' : ''}"><span>${mine ? '<b>Your turn!</b> Type one clue' : `<b>${esc(who.name)}</b> is thinking of a clue…`}</span><span class="lap">Lap ${c.lap}/${c.laps}</span></div>`;
  const input = mine ? `<div class="clue-input"><input id="clue" class="text-input" maxlength="40" placeholder="Your clue…" autocomplete="off" enterkeyhint="send" /><button class="btn btn-gold" data-act="sendClue">Send</button></div>` : '';
  const laps = [];
  for (const x of c.list) (laps[x.lap - 1] ||= []).push(x);
  const feed = laps.map((list, i) => `<div class="clue-lap"><span class="lap-lbl">Lap ${i + 1}</span>${list.map((x) => {
    const p = P(x.p);
    return `<div class="clue ${x.text ? '' : 'skip'}"><span class="row-av">${esc(p.avatar || '🙂')}</span><b translate="no">${esc(p.name)}</b><span class="ct" ${x.text ? 'translate="no"' : ''}>${x.text ? `“${esc(x.text)}”` : 'skipped'}</span></div>`;
  }).join('')}</div>`).join('');
  return `<section class="group clue-panel"><h3 class="group-title">🗣️ Clues <span class="muted" translate="no">${esc(order.join(' → '))}</span></h3>
    ${status}${input}
    <div class="clue-feed">${feed || '<p class="muted small" style="margin:0">No clues yet.</p>'}</div>
    ${host && !c.done && !mine ? `<button class="btn-link small" data-act="skipClue">Skip ${esc(who.name)}'s turn</button>` : ''}</section>`;
}

function chatPanel(st, { tv = false } = {}) {
  if (!st.chat) return '';
  const P = (id) => st.players.find((p) => p.id === id) || { name: '?', avatar: '🙂' };
  const msgs = st.chat.slice(-40).map((m) => `<div class="chat-msg ${m.p === st.you ? 'me' : ''}"><span class="row-av">${esc(P(m.p).avatar || '🙂')}</span><span translate="no"><b>${esc(P(m.p).name)}</b> ${esc(m.text)}</span></div>`).join('');
  return `<section class="group chat"><h3 class="group-title">💬 Chat</h3>
    <div class="chat-list">${msgs || '<p class="muted small" style="margin:0">No messages yet. Say hi!</p>'}</div>
    ${tv ? '' : '<div class="clue-input"><input id="chatmsg" class="text-input" maxlength="80" placeholder="Message…" autocomplete="off" enterkeyhint="send" /><button class="btn btn-ghost" data-act="sendChat">Send</button></div>'}</section>`;
}

function tvBrand(st = null) {
  return `<div class="tv-brand"><svg class="logo" viewBox="0 0 120 120" aria-hidden="true">${LOGO_INNER}</svg><b>ALIBI</b>${st ? `<span class="tv-room">${esc(location.host)} · <b translate="no">${esc(st.code)}</b></span>` : ''}</div>`;
}
function tvFrame(st, left, right) {
  const night = st.night ? `<div class="tv-night">${nightStrip(st.night)}</div>` : '';
  return `<div class="tv-top">${tvBrand(st)}${st.round && st.phase !== 'lobby' ? `<span class="tv-round">${esc(tr(roundTitle(st.roundNo, st.night)))}</span>` : ''}<button class="icon-btn" data-act="tvLeave" aria-label="Close">✕</button></div>
    ${night}<div class="tv-grid"><div class="tv-col">${left}</div><div class="tv-col">${right}</div></div>`;
}

function answersBoard(players, answers, question, { canReveal = null } = {}) {
  const rows = players.map((p, i) => `<div class="ans-row" style="animation-delay:${0.08 * i}s"><span class="row-av">${esc(av(p, i))}</span><span class="nm">${esc(p.name)}</span><span class="ans">${answers && answers[p.id] ? `“${esc(answers[p.id])}”` : '<i class="muted">said out loud</i>'}</span></div>`).join('');
  const q = question
    ? `<div class="q-reveal"><div class="lbl">THE REAL QUESTION</div><div class="q">${esc(question)}</div><p class="small">One answer doesn't fit… who got a different question?</p></div>`
    : canReveal ? `<button class="btn btn-gold" data-act="${canReveal}">👁️ Reveal the real question</button>`
      : '<p class="center muted small" style="margin:0">The host will reveal the real question.</p>';
  return `<section class="group"><h3 class="group-title">💬 The answers</h3><div class="ans-list">${rows}</div></section>${q}`;
}

// ---------------------------------------------------------------- draw mode
let board = null;
let boardKey = null;
function getBoard(key) {
  if (!board || boardKey !== key) {
    boardKey = key;
    board = new DrawBoard({
      onStroke: (stroke) => (S.screen === 'tv' ? null : S.screen === 'online' ? onlineStroke(stroke) : localStroke(stroke)),
      onInk: (stroke) => { if (S.screen === 'online') S.on.client.send({ t: 'ink', stroke: { pts: stroke.pts, w: stroke.w } }); },
      onIdle: () => { if (pendingRender) { pendingRender = false; render(); } },
    });
  }
  return board;
}

/** Everything a draw screen needs, for either game type. */
function drawCtx() {
  if (S.screen === 'online' || S.screen === 'tv') {
    const tv = S.screen === 'tv';
    const st = tv ? S.tv.state : S.on.state;
    const players = st.players.filter((p) => st.round.playerIds.includes(p.id));
    const d = st.draw || { strokes: [], turn: 0, done: false };
    return {
      key: (tv ? 't' : 'o') + st.round.id, online: true, tv, players, strokes: d.strokes, turn: d, rule: st.round.drawRule,
      me: tv ? null : st.you, canDraw: !tv && !d.done && d.pid === st.you, colorOf: (pid) => inkFor(st.round.playerIds.indexOf(pid)),
      host: !tv && st.hostId === st.you, curtain: false,
    };
  }
  const g = S.game;
  const d = g.draw;
  const t = drawTurn(g.round, d.turn);
  return {
    key: 'l' + g.round.id, online: false, players: g.players, strokes: d.strokes, turn: t, rule: g.round.drawRule,
    me: t.pid, canDraw: !t.done, colorOf: (pid) => inkFor(g.round.playerIds.indexOf(pid)), host: true, curtain: d.curtain && !t.done,
  };
}

function drawPanel() {
  const c = drawCtx();
  const t = c.turn;
  const who = c.players.find((p) => p.id === t.pid);
  const i = who ? c.players.indexOf(who) : 0;
  const mine = c.online ? t.pid === c.me : true;
  const myLast = c.strokes.length && c.strokes[c.strokes.length - 1];
  const turnNo = c.online ? t.turn : S.game.draw.turn;
  const canUndo = !!myLast && (c.online
    ? myLast.p === c.me && myLast.t === (c.rule === 'line' ? turnNo - 1 : turnNo)
    : (c.rule === 'line' ? S.game.draw.curtain || (t.done && myLast.t === turnNo - 1) : myLast.t === turnNo));
  const status = t.done
    ? '<div class="turn-pill done">🎨 Masterpiece finished! Time to find the imposter.</div>'
    : `<div class="turn-pill ${mine && c.online ? 'mine' : ''}" style="--ink:${c.colorOf(t.pid)}"><span class="ink-dot"></span><span>${c.online && mine ? '<b>Your turn!</b>' : `<b>${esc(who ? who.name : '?')}</b>'s turn`}${c.rule === 'line' ? ' · one line' : ''}</span><span class="lap">Lap ${t.lap}/${t.laps}</span></div>`;
  const sizes = ['S', 'M', 'L'].map((k) => `<button class="tool ${board && board.size === k ? 'on' : ''}" data-act="brush" data-arg="${k}" aria-label="Brush ${k}"><i style="width:${{ S: 5, M: 9, L: 15 }[k]}px;height:${{ S: 5, M: 9, L: 15 }[k]}px"></i></button>`).join('');
  const legend = c.players.map((p, k) => `<button class="legend-chip ${board && board.highlightId === p.id ? 'on' : ''}" data-act="highlight" data-arg="${p.id}" style="--ink:${c.colorOf(p.id)}"><span class="ink-dot"></span>${esc(av(p, k))} ${esc(p.name)}</button>`).join('');
  return `${status}
    ${c.tv ? '' : `<div class="toolbar">
      <div class="tool-group">${sizes}</div>
      <button class="tool wide" data-act="drawUndo" ${canUndo ? '' : 'disabled'}>↶ Undo</button>
      ${c.rule === 'free' && !t.done ? `<button class="tool wide gold" data-act="drawDone" ${(c.online ? mine : true) ? '' : 'disabled'}>✅ Done</button>` : ''}
      <button class="tool" data-act="drawReplay" aria-label="Replay">▶</button>
      <button class="tool" data-act="drawFull" aria-label="Full screen">⛶</button>
      <button class="tool" data-act="drawSave" aria-label="Save picture">💾</button>
    </div>`}
    <div id="board-slot" class="board-slot"></div>
    <div class="legend"><span class="muted small">Tap a name to see only their lines:</span>${legend}</div>
    ${c.online && c.host && !t.done && !mine ? '<button class="btn-link small" data-act="drawSkip">Skip this player\'s turn</button>' : ''}`;
}

function resStrokes() {
  const c = document.getElementById('res-canvas');
  try { return c ? JSON.parse(c.dataset.strokes) : null; } catch { return null; }
}
function resultsBoardPNG(caption) {
  const strokes = resStrokes();
  if (!strokes) return null;
  const b = new DrawBoard({});
  b.strokes = strokes;
  return b.toPNG(caption);
}

function mountBoard() {
  const rc = document.getElementById('res-canvas');
  if (rc && !rc.dataset.painted) { rc.dataset.painted = '1'; paint(rc, resStrokes() || []); }
  const slot = document.getElementById('board-slot');
  if (!slot) return;
  const c = drawCtx();
  const b = getBoard(c.key);
  const next = c.players.find((p) => p.id === c.turn.pid);
  b.update({
    strokes: c.strokes,
    canDraw: c.canDraw,
    color: c.colorOf(c.turn.pid),
    me: c.online ? c.me : c.turn.pid,
    curtain: c.curtain && next ? `<div class="curtain-card"><div class="kicker">${t('Pass the phone to')}</div><div class="who" translate="no">${esc(av(next, c.players.indexOf(next)))} ${esc(next.name)}</div><button class="btn btn-gold" data-act="drawGo">✏️ ${t("I'm ready: my turn")}</button></div>` : null,
  });
  b.mount(slot);
  if (uiLang !== 'en') translateDOM(slot, uiLang);
}

function localStroke(stroke) {
  const g = S.game;
  const d = g.draw;
  stroke.p = drawTurn(g.round, d.turn).pid;
  stroke.c = inkFor(g.round.playerIds.indexOf(stroke.p));
  stroke.t = d.turn;
  d.strokes.push(stroke);
  play.tap();
  if (g.round.drawRule === 'line') endLocalTurn();
  else render();
}
function endLocalTurn() {
  const g = S.game;
  g.draw.turn += 1;
  const t = drawTurn(g.round, g.draw.turn);
  g.draw.curtain = !t.done;
  if (t.done) { play.caught(); vibrate([40, 40, 80]); } else { play.next(); vibrate(20); }
  render();
}
function onlineStroke(stroke) {
  S.on.client.send({ t: 'stroke', stroke: { pts: stroke.pts, w: stroke.w } });
  play.tap();
}

function musicBtn() {
  return `<button class="icon-btn" data-act="toggleMusic" aria-label="${musicEnabled() ? 'Mute music' : 'Play music'}">${musicEnabled() ? '🎵' : '🔇'}</button>`;
}

function dirWord(dir) { return dir === -1 ? 'anticlockwise ↺' : 'clockwise ↻'; }
function dirCenter(dir) { return dir === -1 ? '↺<br>anticlockwise' : '↻<br>clockwise'; }

function starterBanner(name, isYou = false, mode = 'classic', dir = 1) {
  const sub = {
    questions: 'Look at everyone\'s answers, then start the debate. Who answered a <b>different question</b>?',
    draw: `Add your line to the drawing, then pass it on <b>${dirWord(dir)}</b>`,
  }[mode] || `Say your word, then pass it on <b>${dirWord(dir)}</b> around the table. Follow the numbers.`;
  return `<div class="starter-banner">
    <div class="kicker">The investigation begins</div>
    <div class="starter-mic">${mode === 'draw' ? '✏️' : mode === 'questions' ? '💬' : '🎙️'}</div>
    <div class="starter-name">${isYou ? (mode === 'questions' ? 'You start the debate!' : 'You go first!') : mode === 'questions' ? `${esc(name)} starts the debate` : `${esc(name)} goes first`}</div>
    <div class="starter-sub">${sub}</div>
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

/** Animated tally board: voter faces fly onto each suspect one at a time. */
function tallyHTML(players, votes, need) {
  const tally = tallyVotes(votes);
  const order = Object.keys(votes || {});
  const top = new Set(topFromTally(tally, order.length, need));
  let k = 0;
  const chipsFor = {};
  order.forEach((voter) => (votes[voter] || []).forEach((target) => {
    const v = players.find((p) => p.id === voter);
    (chipsFor[target] ||= []).push(`<span class="vchip" style="animation-delay:${0.5 + 0.45 * k++}s" title="${esc(v ? v.name : '')}">${esc(v ? v.avatar || '🙂' : '🙂')}</span>`);
  }));
  const done = 0.5 + 0.45 * k + 0.3;
  const sorted = players.slice().sort((a, b) => (tally[b.id] || 0) - (tally[a.id] || 0));
  return `<div class="tally" data-votes="${k}">${sorted.map((p, i) => `
    <div class="tally-row ${top.has(p.id) ? 'top' : ''}" style="--done:${done}s">
      <span class="row-av">${esc(av(p, i))}</span>
      <span class="nm">${esc(p.name)}</span>
      <span class="vchips">${(chipsFor[p.id] || []).join('')}</span>
      <span class="tally-n" style="animation-delay:${done}s">${tally[p.id] || 0}</span>
      ${top.has(p.id) ? `<span class="tally-stamp" style="animation-delay:${done + 0.2}s">MOST VOTES</span>` : ''}
    </div>`).join('')}</div>`;
}

function topFromTally(tally, voters, need) {
  const ids = Object.keys(tally).sort((a, b) => tally[b] - tally[a]);
  if (need == null) return ids.filter((id) => tally[id] > (voters || 1) / 2);
  if (!ids.length) return [];
  // Include everyone tied with the last place that makes the cut.
  const cut = tally[ids[Math.min(need, ids.length) - 1]];
  return ids.filter((id) => tally[id] >= cut && tally[id] > 0);
}

function tallyVotes(votes) {
  const t = {};
  for (const arr of Object.values(votes || {})) for (const id of arr) t[id] = (t[id] || 0) + 1;
  return t;
}

function topVoted(st) {
  const tally = tallyVotes(st.votes);
  const need = st.round.voteCount;
  const top = topFromTally(tally, Object.keys(st.votes || {}).length, need);
  return need == null ? top : top.slice(0, need);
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

// ---------------------------------------------------------------- community packs
/** The settings packs are added to: the online room (host) or this phone's game. */
/** The pack being written on the "Make a word pack" screen (kept if you leave and come back). */
function newPackDraft() {
  S.newPack = S.newPack || { name: '', icon: '🎲', lang: packSettings().lang, rating: 'standard', open: true, words: '' };
  return S.newPack;
}

/** Asks the AI helper for words on S.ai.theme and puts them in the new-pack draft. */
async function makeWithAi(fresh) {
  const N = newPackDraft();
  const ai = S.ai;
  const theme = (ai.theme || '').trim();
  if (theme.length < 2) { toast('Type a topic first.'); return; }
  if (!navigator.onLine) { toast('The AI helper needs internet.'); return; }
  ai.busy = true;
  render();
  try {
    const r = await Packs.aiTopic(theme, N.lang, N.rating, fresh);
    // Keep anything the person already typed, then add the AI's words.
    const mine = parseWordLines(N.words);
    const have = new Set(mine.map((w) => wordKey(w.word)));
    const extra = r.words.filter((w) => !have.has(wordKey(w.word)));
    N.words = [...mine, ...extra].map((w) => (w.hint ? `${w.word} | ${w.hint}` : w.word)).join('\n');
    if (!N.name.trim()) N.name = r.name;
    if (N.icon === '🎲') N.icon = r.icon;
    Object.assign(ai, { made: true, cached: !!r.cached, existing: r.existing || null });
    // render() keeps what's typed in the boxes, so put the new text in them too.
    const box = document.getElementById('pwords'); if (box) box.value = N.words;
    const nm = document.getElementById('pname'); if (nm) nm.value = N.name;
    play.reveal();
  } catch (e) {
    toast(e.message);
  }
  ai.busy = false;
  if (S.screen === 'pack-new') render();
}

/** "3 words (need at least 6)" / "✓ 12 words" for the new-pack counter. */
function wordCountText(n) {
  const words = wordsText(n);
  return n >= PACK_LIMITS.minWords ? `✓ ${words}` : `${words} (need at least ${PACK_LIMITS.minWords})`;
}

function packSettings() {
  return S.packs.ret === 'online' && S.on && S.on.state ? normalizeSettings(S.on.state.settings) : S.settings;
}
/** "a · b · c" where each piece is its own text, so each one can be translated. */
function metaLine(parts) {
  return parts.filter(Boolean).map((x) => `<span>${x}</span>`).join(' · ');
}
const wordsText = (n) => `${n} word${n === 1 ? '' : 's'}`;

function packCard(p, st) {
  const on = st.categories.includes(`pack:${p.id}`);
  const rating = p.rating === 'adult' ? '🌶️ 18+' : p.rating === 'family' ? '👨‍👩‍👧' : '';
  return `<div class="pack-card ${p.hidden ? 'hidden' : ''}">
    <button class="pc-main" data-act="packOpen" data-arg="${p.id}"><span class="pc-icon">${esc(p.icon)}</span>
      <span class="pc-txt"><b translate="no">${esc(p.name)}</b><small>${metaLine([wordsText(p.words), p.plays && `played ${p.plays}×`, langInfo(p.lang).flag, rating, p.mine && '👤'])}</small></span></button>
    <button class="pc-use ${on ? 'on' : ''}" data-act="packUse" data-arg="${p.id}">${on ? '✓' : '＋'}</button>
  </div>`;
}
function badWordsHTML(bad) {
  if (!bad.length) return '';
  return `<div class="bad-words">${bad.slice(0, 8).map((b) => `<span><b translate="no">${esc(b.word)}</b> ${esc(tr(b.why))}</span>`).join('')}</div>`;
}
async function loadPackList({ more = false } = {}) {
  const P = S.packs;
  const st = packSettings();
  P.loading = true;
  P.error = null;
  if (!more) P.list = null;
  render();
  try {
    const res = await Packs.listPacks({
      lang: P.tab === 'mine' || P.tab === 'reported' ? '' : (P.lang || st.lang), q: P.q, sort: P.tab === 'new' ? 'new' : 'popular',
      mine: P.tab === 'mine', reported: P.tab === 'reported', offset: more ? (P.list || []).length : 0,
    });
    P.list = more ? [...(P.list || []), ...res.packs] : res.packs;
    P.more = res.more;
  } catch (e) {
    P.error = e.message;
  }
  P.loading = false;
  if (S.screen === 'packs') render();
}
async function openPack(id) {
  const kept = Packs.cachedPacks()[id];
  S.pack = { id, data: kept ? { ...kept, open: false, canAdd: false, plays: 0 } : null, loading: true, offline: false, msg: '' };
  go('pack');
  try {
    const { pack } = await Packs.getPack(id);
    S.pack.data = pack;
    // Keep our copy fresh if we use this pack.
    if (Packs.cachedPacks()[id]) Packs.keepPack(pack);
  } catch (e) {
    S.pack.error = e.message;
    if (S.pack.data && e.offline) S.pack.offline = true;
    else if (e.status === 404) { S.pack.data = null; Packs.forgetPack(id); }
  }
  S.pack.loading = false;
  if (S.screen === 'pack') render();
}
/** Add or remove a pack from the game the packs screen was opened from. */
async function setPackInGame(id, want) {
  const st = packSettings();
  const key = `pack:${id}`;
  const cats = st.categories.filter((c) => c !== key);
  if (want) {
    if (cats.filter(isPackId).length >= 8) { toast('You can use up to 8 packs at once.'); return; }
    if (!Packs.cachedPacks()[id]) {
      try { Packs.keepPack((await Packs.getPack(id)).pack); } catch (e) { toast(e.message); return; }
    }
    const p = Packs.cachedPacks()[id];
    if (p.rating === 'adult' && st.content !== 'spicy') toast('🌶️ This pack is 18+. It only plays with Spicy content on.');
    else if (p.rating !== 'family' && st.content === 'family') toast('👨‍👩‍👧 Family mode only plays Family packs.');
    else toast('✓ Added to your game');
    cats.push(key);
  }
  if (S.packs.ret === 'online' && S.on && S.on.state) oSettings({ categories: cats });
  else { S.settings = normalizeSettings({ ...S.settings, categories: cats }); saveSettings(); render(); }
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
      body = `<div class="reveal">${cardStage(cardFor(g.round, p.id, (id) => g.players.find((x) => x.id === id).name, t), p.name, '', g.roundNo)}${HOLD_BTN}</div>`;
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
      ${suspectsGrid(inRound, m.sel, { act: 'accuseToggle', tally: st.votes ? tallyVotes(st.votes) : null })}
      <button class="btn btn-red" data-act="oAccuse" ${ok ? '' : 'disabled'}>⚖️ Accuse${m.sel.length ? '' : ' no one'}</button>`;
  } else if (m.type === 'avatar') {
    const current = m.target === 'me' ? (S.myAvatar || AVATARS[0]) : avatarAt(+m.target);
    const who = m.target === 'me' ? 'yourself' : (S.names[+m.target] || '').trim() || `seat ${+m.target + 1}`;
    body = `<h2 class="typed" style="font-weight:400">Pick a character for ${esc(who)}</h2>
      <div class="av-grid">${AVATARS.map((a) => `<button class="av-pick ${a === current ? 'on' : ''}" data-act="setAvatar" data-arg="${a}">${a}</button>`).join('')}</div>`;
  } else if (m.type === 'theme') {
    body = `<h2 class="typed" style="font-weight:400">Pick a theme</h2>
      <p class="muted small" style="margin:0">Changes the colours, fonts, background and music.</p>
      <div class="theme-grid">${THEMES.map((t) => `
        <button class="theme-card ${t.id === themeId ? 'on' : ''}" data-act="setTheme" data-arg="${t.id}" style="background:linear-gradient(160deg, ${t.swatch[0]}, ${t.swatch[0]}ee);color:${t.swatch[2]}">
          <span class="th-icon">${t.icon}</span><b>${t.name}</b><small>${t.sub}</small>
          <span class="sw">${t.swatch.map((c) => `<i style="background:${c}"></i>`).join('')}</span>
        </button>`).join('')}</div>`;
  } else if (m.type === 'prefs') {
    const sw = (on, act) => `<span class="switch ${on ? 'on' : ''}" aria-hidden="true"></span>`;
    const tog = (icon, label, sub, on, act) => `<button class="set-row pref" data-act="${act}" aria-pressed="${on}"><div class="txt"><b>${icon} ${label}</b>${sub ? `<small>${sub}</small>` : ''}</div>${sw(on)}</button>`;
    body = `<h2 class="typed" style="font-weight:400">Settings</h2>
      <div class="panel tight">
        ${tog('🔊', 'Sounds', '', soundEnabled(), 'toggleSound')}
        ${tog('🎵', 'Music', 'Plays during the discussion', musicEnabled(), 'toggleMusic')}
        ${canVibrate() ? tog('📳', 'Vibration', '', vibeEnabled(), 'toggleVibe') : ''}
      </div>
      <h3 class="group-title" style="margin:6px 0 0">🎨 Theme</h3>
      <div class="theme-grid">${THEMES.map((t) => `
        <button class="theme-card ${t.id === themeId ? 'on' : ''}" data-act="setTheme" data-arg="${t.id}" style="background:linear-gradient(160deg, ${t.swatch[0]}, ${t.swatch[0]}ee);color:${t.swatch[2]}">
          <span class="th-icon">${t.icon}</span><b>${t.name}</b><small>${t.sub}</small>
          <span class="sw">${t.swatch.map((c) => `<i style="background:${c}"></i>`).join('')}</span>
        </button>`).join('')}</div>
      <h3 class="group-title" style="margin:6px 0 0">🌐 Language</h3>
      <div class="seg" translate="no">${UI_LANGS.map((l) => `<button class="${l.id === uiLang ? 'on' : ''}" data-act="setLang" data-arg="${l.id}">${l.flag} ${l.name}</button>`).join('')}</div>`;
  } else if (m.type === 'lang') {
    body = `<h2 class="typed" style="font-weight:400">Pick a language</h2>
      <p class="muted small" style="margin:0">Menus and buttons. Word lists are chosen in the case rules.</p>
      <div class="lang-list">${UI_LANGS.map((l) => `<button class="home-card ${l.id === uiLang ? 'primary' : ''}" data-act="setLang" data-arg="${l.id}" translate="no"><div class="emoji">${l.flag}</div><div><b>${l.name}</b></div>${l.id === uiLang ? '<span class="chev">✓</span>' : ''}</button>`).join('')}</div>`;
  } else if (m.type === 'tv') {
    const code = S.on.state.code;
    body = `<h2 class="typed" style="font-weight:400">📺 Show it on a TV</h2>
      <p class="muted small" style="margin:0">On a TV, laptop or tablet everyone can see, open this link:</p>
      <div class="room-code"><div class="code code-long" style="font-size:22px;letter-spacing:1px" translate="no">${esc(location.host)}/?tv=${esc(code)}</div></div>
      <p class="muted small" style="margin:0">Or open Alibi there, tap <b>Multiple phones → TV screen</b> and type <b translate="no">${esc(code)}</b>. Everyone keeps playing on their phones.</p>
      <button class="btn btn-ghost" data-act="copyTvLink">📋 Copy the TV link</button>`;
  } else if (m.type === 'packEdit') {
    const d = S.pack.data;
    const e = m.edit;
    body = `<h2 class="typed" style="font-weight:400">Edit pack</h2>
      <input id="pename" class="text-input" data-input="pename" maxlength="${PACK_LIMITS.nameMax}" value="${esc(e.name)}" />
      <div class="icon-grid">${PACK_ICONS.map((ic) => `<button class="${e.icon === ic ? 'on' : ''}" data-act="peIcon" data-arg="${ic}">${ic}</button>`).join('')}</div>
      <div class="seg">${[['family', '👨‍👩‍👧 Family'], ['standard', '🙂 Everyone'], ['adult', '🌶️ 18+']].map(([k, l]) => `<button class="${e.rating === k ? 'on' : ''}" data-act="peRating" data-arg="${k}">${l}</button>`).join('')}</div>
      <button class="set-row pref" data-act="peOpen" aria-pressed="${e.open}"><div class="txt"><b>✏️ Let anyone add words</b></div><span class="switch ${e.open ? 'on' : ''}" aria-hidden="true"></span></button>
      <button class="btn btn-gold" data-act="packSave">💾 Save</button>
      <p class="muted small" style="margin:0" translate="no">${esc(d.name)}</p>`;
  } else if (m.type === 'packReport') {
    const d = S.pack.data;
    const reasons = [['rude', '🤬 Rude or mean'], ['private', '🔒 Private info (real names, addresses)'], ['spam', '🗑️ Spam or nonsense'], ['adult', '🌶️ Should be 18+']];
    body = `<h2 class="typed" style="font-weight:400">🚩 Report</h2>
      <p class="muted small" style="margin:0">Packs and words with several reports are hidden until a moderator checks them.</p>
      <div class="chips">${reasons.map(([k, l]) => `<button class="chip ${m.reason === k ? 'on' : ''}" data-act="repReason" data-arg="${k}">${l}</button>`).join('')}</div>
      <h3 class="group-title" style="margin:6px 0 0">Which word? <span class="muted">optional</span></h3>
      <div class="chips"><button class="chip ${!m.word ? 'on' : ''}" data-act="repWord" data-arg="">The whole pack</button>${d.words.slice(0, 120).map((w) => `<button class="chip ${m.word === w.word ? 'on' : ''}" data-act="repWord" data-arg="${esc(w.word)}" translate="no">${esc(w.word)}</button>`).join('')}</div>
      <button class="btn btn-red" data-act="packReport" ${m.reason ? '' : 'disabled'}>🚩 Send report</button>`;
  } else if (m.type === 'mod') {
    body = `<h2 class="typed" style="font-weight:400">🛡️ Moderators</h2>
      <p class="muted small" style="margin:0">For whoever runs this Alibi site: enter the ADMIN_KEY you set on the server to remove or restore packs.</p>
      <input id="modkey" class="text-input" type="password" autocomplete="off" placeholder="Moderator key" value="" />
      <div class="btn-row"><button class="btn btn-gold" data-act="modSave">Save</button>${Packs.adminKey() ? '<button class="btn btn-ghost" data-act="modClear">Turn off</button>' : ''}</div>`;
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
  const st = S.settings;
  const usesTopics = st.night.on ? st.night.modes.some((m) => m !== 'questions') : st.mode !== 'questions';
  if (usesTopics && st.categories.length && st.categories.every(isPackId)) {
    if (S.flow === 'offline') return "Offline games can't use community packs yet. Pick at least one built-in topic too.";
    if (!Object.keys(Packs.packsFor(st)).length) return "Your word packs aren't saved on this phone yet. Connect to the internet once, or pick a built-in topic.";
  }
  if (st.night.on && S.flow !== 'offline') return nightError(st, names.length);
  return validate(st, names.length);
}

/** Game night: add the finished case to the night (once). */
function recordLocal() {
  const g = S.game;
  if (!S.night || !g || g.recorded || !g.outcome) return;
  g.recorded = true;
  const keyOf = (id) => streakKey((g.players.find((p) => p.id === id) || {}).name);
  recordRound(S.night, { round: g.round, outcome: g.outcome, accused: g.accused || [], votes: g.ballot ? g.ballot.votes : null, keyOf });
}

function updateNightCfg(patch, rerender = true) {
  const night = { ...curSettings().night, ...patch };
  if (S.screen === 'online') { oSettings({ night }); return; }
  S.settings = normalizeSettings({ ...S.settings, night });
  saveSettings();
  if (rerender) render();
}

function saveSettings() { store.set('settings', S.settings); }

function startLocal({ fresh = false } = {}) {
  if (S.screen === 'rules' || S.screen === 'setup') { const e = setupError(); if (e) { toast(e); return; } }
  const seated = S.names.map((n, i) => ({ name: n.trim(), avatar: avatarAt(i) })).filter((p) => p.name);
  const players = seated.map((p, i) => ({ id: 'p' + i, name: p.name, avatar: p.avatar }));
  const offline = S.flow === 'offline';
  // Game night: a new night from the rules screen, otherwise the next case of this one.
  const nightOn = S.settings.night.on && !offline;
  if (!nightOn) S.night = null;
  else if (fresh || !S.night || S.night.done) { S.night = newNight(S.settings.night); if (fresh) S.game = null; }
  let settings = S.settings;
  if (S.night) {
    settings = nightSettings(S.settings, nightMode(S.night), players.length);
    if (validate(settings, players.length)) settings = nightSettings(S.settings, 'classic', players.length);
  }
  let round;
  let seed = null;
  if (offline) ({ seed, round } = chooseSeed(players, withoutPacks(settings), S.streaks, S.recent));
  else round = createRound(players, settings, { streaks: S.streaks, recent: S.recent, packs: Packs.packsFor(settings) });
  Packs.refreshPacks(Packs.packIdsIn(settings)); // fresh copies for next time
  S.streaks = updateStreaks(S.streaks, players, round);
  S.recent = pushRecent(S.recent, round.word);
  store.set('streaks', S.streaks);
  store.set('recent', S.recent);
  store.set('names', S.names);
  S.game = {
    players, round, idx: 0, seen: false, sel: [], accused: [], outcome: null, guess: null, points: null, endsAt: null,
    answers: {}, qRevealed: false, draw: { strokes: [], turn: 0, curtain: true },
    picks: null, boardPick: null, recorded: false,
    roundNo: (S.game ? S.game.roundNo : 0) + 1,
    offline,
    seed,
    code: offline ? encodeSetup(withoutPacks(settings), players.length, seed) : null,
    mySeat: null,
  };
  if (offline) {
    const mine = players.find((p) => streakKey(p.name) === streakKey(S.myName));
    S.game.mySeat = mine ? mine.id : null;
  }
  keepAwake();
  go(offline ? 'off-host' : 'reveal');
  showIntro(round, S.game.roundNo, players.length);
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

function localGuessReveal() {
  const g = S.game;
  const names = g.accused.map((id) => g.players.find((p) => p.id === id).name).join(' & ');
  guessReveal({ who: `${names} guesses…`, word: g.guess.word, right: g.guess.right, secret: g.round.word, onDone: () => render() });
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
      if (phaseKey !== on.lastPhaseKey && on.state) onlineStory(on.state, st);
      if (on.state && st.clues && on.state.clues && st.clues.list.length > on.state.clues.list.length) {
        if (!st.clues.done && st.clues.pid === st.you) { play.begin(); vibrate([40, 30, 40]); } else play.pop();
      }
      if (phaseKey !== on.lastPhaseKey) {
        on.boardPick = null;
        on.sel = st.myVote ? st.myVote.slice() : st.myPick ? st.myPick.mates.slice() : [];
        if (st.phase === 'reveal') on.answer = '';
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
    onInk(pid, stroke) { if (S.on === on && board && boardKey === 'o' + (on.state && on.state.round && on.state.round.id)) board.ink(pid, stroke); },
    onKicked() { toast('You were removed from the room.'); S.on = null; history.replaceState(null, '', '/'); go('home'); },
  });
  history.replaceState(null, '', `/?room=${code}`);
  S.screen = 'online';
  S.modal = null;
  render();
}

function onlineStory(prev, st) {
  const players = st.players;
  const r = st.round;
  if (!r) return;
  if (st.phase === 'reveal' && (!prev.round || prev.round.id !== r.id)) {
    showIntro({ mode: r.mode, count: r.voteCount ?? 0 }, st.roundNo, r.playerIds.length);
  } else if (['vote', 'tally'].includes(prev.phase) && ['guess', 'results'].includes(st.phase) && st.accused) {
    const reason = st.phase === 'guess' ? 'caught' : st.outcome && st.outcome.reason;
    showAccusation({ accused: st.accused, roles: r.roles, imposters: r.imposters || [], players, mode: r.mode, reason, onDone: () => render() });
  } else if (prev.phase === 'guess' && st.phase === 'results' && st.guess) {
    const who = (players.find((p) => p.id === st.guess.by) || { name: '?' }).name;
    guessReveal({ who: `${who} guesses…`, word: st.guess.word, right: st.guess.right, secret: r.word, onDone: () => render() });
  }
}

function leaveOnline() {
  if (S.on && S.on.client) S.on.client.leave();
  S.on = null;
  history.replaceState(null, '', '/');
  go('home');
}

function startTV(code) {
  if (S.tv && S.tv.client) S.tv.client.close();
  S.tv = { code, state: null, status: 'connecting', lastPhaseKey: null };
  const tvs = S.tv;
  tvs.client = new OnlineClient({
    code,
    watch: true,
    onState(st) {
      if (S.tv !== tvs) return;
      const phaseKey = st.phase + ':' + (st.round ? st.round.id : '');
      if (phaseKey !== tvs.lastPhaseKey && tvs.state) onlineStory(tvs.state, st);
      if (tvs.state && st.clues && tvs.state.clues && st.clues.list.length > tvs.state.clues.list.length) play.pop();
      tvs.lastPhaseKey = phaseKey;
      tvs.state = st;
      keepAwake();
      render();
    },
    onStatus(s) { if (S.tv !== tvs) return; tvs.status = s; render(); },
    onError(msg, fatal) {
      toast(msg);
      if (fatal && S.tv === tvs) { S.tv = null; history.replaceState(null, '', '/'); go('tv-join'); }
    },
    onInk(pid, stroke) { if (S.tv === tvs && board && boardKey === 't' + (tvs.state && tvs.state.round && tvs.state.round.id)) board.ink(pid, stroke); },
  });
  history.replaceState(null, '', `/?tv=${code}`);
  S.screen = 'tv';
  S.modal = null;
  unlock();
  render();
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
  quit() { if (ask('End this case and go home?')) { S.game = null; go('home'); } },
  closeModal() { S.modal = null; render(); },

  playLocal() { S.flow = 'local'; if (S.settings.night.on) updateNightCfg({ on: false }, false); go('mode'); },
  toggleSound() { setSound(!soundEnabled()); render(); },
  toggleMusic() {
    setMusic(!musicEnabled());
    if (musicEnabled()) unlock();
    render();
    if (!S.modal) toast(musicEnabled() ? '🎵 Music on (plays during the discussion)' : '🔇 Music off');
  },
  toggleVibe() { setVibe(!vibeEnabled()); render(); },
  themeModal() { S.modal = { type: 'theme' }; render(); },
  prefsModal() { S.modal = { type: 'prefs' }; render(); },
  langModal() { S.modal = { type: 'lang' }; render(); },
  setLang(el) {
    const l = el.dataset.arg;
    const prev = uiLang;
    setUiLang(l);
    // Words follow the menus unless the player picked a different word language.
    if (S.settings.lang === prev && LANGS.some((x) => x.id === l)) { S.settings = normalizeSettings({ ...S.settings, lang: l }); saveSettings(); }
    if (S.on && S.on.client) S.on.client.send({ t: 'lang', lang: l });
    if (!S.modal || S.modal.type !== 'prefs') S.modal = null;
    render();
  },
  setTheme(el) {
    applyTheme(el.dataset.arg);
    vibrate(15);
    render();
    if (!MUSIC_SCREENS.has(currentScreen())) previewMusic(5);
  },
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
  catsAll() { updateSettings({ categories: [...visibleCats(curSettings()).map((c) => c.id), ...curSettings().categories.filter(isPackId)] }); },
  lapsDelta(el) { updateSettings({ drawLaps: curSettings().drawLaps + +el.dataset.arg }); },
  catsNone() { updateSettings({ categories: curSettings().categories.filter(isPackId) }); },
  startLocal() { startLocal({ fresh: S.screen === 'rules' }); },

  // game night
  nightStart() { S.flow = 'local'; updateNightCfg({ on: true }, false); go('night'); },
  nightBack() { updateNightCfg({ on: false }, false); go('home'); },
  toggleNight() { updateNightCfg({ on: !curSettings().night.on }); },
  nightRounds(el) { updateNightCfg({ rounds: +el.dataset.arg }); },
  nightShuffle() { updateNightCfg({ shuffle: !curSettings().night.shuffle }); },
  nightModeToggle(el) {
    const cur = curSettings().night.modes;
    const id = el.dataset.arg;
    if (cur.includes(id) && cur.length === 1) { toast('Keep at least one mode.'); return; }
    updateNightCfg({ modes: cur.includes(id) ? cur.filter((m) => m !== id) : [...cur, id] });
  },
  nextLocal() { recordLocal(); startLocal(); },
  nightAwardsLocal() { recordLocal(); go('awards'); },
  nightAgain() { startLocal({ fresh: true }); },
  shareAwards() {
    let awards;
    let night;
    if (S.screen === 'online') ({ awards, night } = S.on.state);
    else { night = S.night; awards = nightAwards(night, S.game.players.map((p) => ({ key: streakKey(p.name), name: p.name, avatar: p.avatar }))); }
    sharePNG(awardsPNG(awards || [], night), 'alibi-awards.png');
  },

  // Rival Teams (pass & play)
  picksStart() { S.game.picks = { idx: 0, open: false, sel: [], data: {} }; go('picks'); },
  picksBack() { S.game.picks = null; go('discuss'); },
  picksOpen() { S.game.picks.open = true; vibrate(20); render(); },
  pickToggle(el) {
    const b = S.game.picks;
    const id = el.dataset.arg;
    b.sel = b.sel.includes(id) ? b.sel.filter((x) => x !== id) : [...b.sel, id];
    render();
  },
  picksCast() {
    const g = S.game;
    const b = g.picks;
    const guess = (document.getElementById(`teamguess-${b.idx}`) || {}).value || '';
    b.data[g.players[b.idx].id] = { mates: b.sel.slice(), guess: guess.trim() };
    b.sel = [];
    b.open = false;
    if (b.idx < g.players.length - 1) { b.idx += 1; lastScreen = null; render(); return; }
    finishLocal(teamOutcome(g.round, b.data));
  },

  // Evidence Board (pass & play)
  boardPick(el) { S.game.boardPick = +el.dataset.arg; render(); },
  boardGuessLocal() {
    const g = S.game;
    if (g.boardPick == null) return;
    const word = g.round.board[g.boardPick];
    g.guess = { word, right: word === g.round.word };
    finishLocal(finalOutcomeAfterGuess(g.guess.right));
    localGuessReveal();
  },

  // community packs
  packsOpen() { S.packs.ret = S.screen === 'online' ? 'online' : S.screen; S.packs.lang = null; S.packs.tab = 'popular'; go('packs'); loadPackList(); },
  packsFromHome() { S.packs.ret = 'home'; S.packs.lang = null; go('packs'); loadPackList(); },
  packsBack() { go(S.packs.ret || 'home'); },
  packsTab(el) { S.packs.tab = el.dataset.arg; S.packs.q = ''; loadPackList(); },
  packsLang(el) { S.packs.lang = el.dataset.arg; loadPackList(); },
  packsSearch() { S.packs.q = (document.getElementById('packq') || {}).value || ''; loadPackList(); },
  packsMore() { loadPackList({ more: true }); },
  packOpen(el) { openPack(el.dataset.arg); },
  packBack() { go('packs'); if (!S.packs.list) loadPackList(); },
  packUse(el) { const id = el.dataset.arg; setPackInGame(id, !packSettings().categories.includes(`pack:${id}`)); },
  togglePack(el) {
    S.packs.ret = S.screen === 'online' ? 'online' : S.screen;
    const id = el.dataset.arg;
    setPackInGame(id, !curSettings().categories.includes(`pack:${id}`));
  },
  packNew() {
    newPackDraft();
    S.ai = { ...(S.ai || {}), busy: false, existing: null };
    go('pack-new');
    if (S.ai.enabled == null && navigator.onLine) {
      Packs.aiStatus().then((r) => { S.ai.enabled = !!r.enabled; if (S.screen === 'pack-new') render(); }).catch(() => {});
    }
  },
  aiMake() { makeWithAi(false); },
  aiFresh() { makeWithAi(true); },
  packIcon(el) { S.newPack.icon = el.dataset.arg; render(); },
  packLang(el) { S.newPack.lang = el.dataset.arg; render(); },
  packRating(el) { S.newPack.rating = el.dataset.arg; render(); },
  packOpenToggle() { S.newPack.open = !S.newPack.open; render(); },
  async packPublish() {
    const N = S.newPack;
    const meta = checkPackMeta(N);
    if (meta.error) { toast(meta.error); return; }
    const words = parseWordLines(N.words);
    const { ok, bad } = screenWords(words, N.rating);
    if (bad.length) { toast(`Remove the words that aren't allowed first (${bad.length}).`); return; }
    if (ok.length < PACK_LIMITS.minWords) { toast(`Add at least ${PACK_LIMITS.minWords} words.`); return; }
    N.busy = true;
    render();
    let pack;
    try {
      ({ pack } = await Packs.createPack({ ...meta, open: N.open, words: ok }));
    } catch (e) {
      N.busy = false;
      toast(e.message);
      if (e.status === 409 && e.data && e.data.id) openPack(e.data.id); else render();
      return;
    }
    Packs.keepPack(pack);
    S.newPack = null;
    S.packs.list = null;
    S.pack = { id: pack.id, data: pack, loading: false, msg: '' };
    go('pack');
    await setPackInGame(pack.id, true);
    toast('🌍 Your pack is live for everyone!');
  },
  async packAddWords() {
    const el = document.getElementById('packadd');
    const words = parseWordLines(el ? el.value : '');
    if (!words.length) { toast('Type at least one word.'); return; }
    try {
      const res = await Packs.addWords(S.pack.id, words);
      S.pack.data = res.pack;
      if (Packs.cachedPacks()[S.pack.id]) Packs.keepPack(res.pack);
      const skipped = res.skipped.map((x) => `<b translate="no">${esc(x.word)}</b> (${esc(tr(x.why))})`).join(', ');
      S.pack.msg = `${esc(tr(`Added ${res.added} word${res.added === 1 ? '' : 's'}.`))}${skipped ? ` ${esc(tr('Skipped:'))} ${skipped}` : ''}`;
      if (el) el.value = '';
      if (res.added) { play.stamp(); vibrate(20); }
      render();
    } catch (e) { toast(e.message); }
  },
  async packRemoveWord(el) {
    const w = el.dataset.arg;
    if (!ask(`Remove “${w}” from the pack?`)) return;
    try {
      const res = await Packs.removeWord(S.pack.id, w);
      S.pack.data = res.pack;
      if (Packs.cachedPacks()[S.pack.id]) Packs.keepPack(res.pack);
      render();
    } catch (e) { toast(e.message); }
  },
  packEditModal() { const d = S.pack.data; S.modal = { type: 'packEdit', edit: { name: d.name, icon: d.icon, rating: d.rating, open: d.open } }; render(); },
  peIcon(el) { S.modal.edit.icon = el.dataset.arg; render(); },
  peRating(el) { S.modal.edit.rating = el.dataset.arg; render(); },
  peOpen() { S.modal.edit.open = !S.modal.edit.open; render(); },
  async packSave() {
    try {
      const res = await Packs.editPack(S.pack.id, S.modal.edit);
      S.pack.data = res.pack;
      if (Packs.cachedPacks()[S.pack.id]) Packs.keepPack(res.pack);
      S.modal = null;
      toast('Saved');
      render();
    } catch (e) { toast(e.message); }
  },
  async packDelete() {
    if (!ask("Delete this pack for everyone? This can't be undone.")) return;
    try {
      await Packs.deletePack(S.pack.id);
      Packs.forgetPack(S.pack.id);
      if (packSettings().categories.includes(`pack:${S.pack.id}`)) await setPackInGame(S.pack.id, false);
      toast('Pack deleted');
      go('packs');
      loadPackList();
    } catch (e) { toast(e.message); }
  },
  packReportModal() { S.modal = { type: 'packReport', reason: null, word: '' }; render(); },
  repReason(el) { S.modal.reason = el.dataset.arg; render(); },
  repWord(el) { S.modal.word = el.dataset.arg; render(); },
  async packReport() {
    try {
      await Packs.reportPack(S.pack.id, S.modal.word || null, S.modal.reason);
      S.modal = null;
      toast('Thanks! Report sent.');
      render();
    } catch (e) { toast(e.message); }
  },
  async packRestore() {
    try { S.pack.data = (await Packs.restorePack(S.pack.id)).pack; toast('Restored'); render(); } catch (e) { toast(e.message); }
  },
  modModal() { S.modal = { type: 'mod' }; render(); },
  modSave() {
    const k = (document.getElementById('modkey') || {}).value || '';
    Packs.setAdminKey(k.trim());
    S.modal = null;
    toast('Moderator key saved');
    loadPackList();
  },
  modClear() { Packs.setAdminKey(''); S.modal = null; S.packs.tab = 'popular'; loadPackList(); },

  // reveal + play
  nextReveal() {
    const g = S.game;
    if (!g.seen) return;
    if (g.round.mode === 'questions' && !g.answers[g.players[g.idx].id]) { toast('Type your answer first'); return; }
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
  brush(el) { board?.setSize(el.dataset.arg); render(); },
  highlight(el) { board?.setHighlight(el.dataset.arg); render(); },
  drawGo() { S.game.draw.curtain = false; vibrate(15); render(); },
  drawUndo() {
    if (S.screen === 'online') { S.on.client.send({ t: 'undo' }); return; }
    const g = S.game;
    const d = g.draw;
    if (!d.strokes.length) return;
    if (g.round.drawRule === 'line' && (d.curtain || drawTurn(g.round, d.turn).done)) { d.strokes.pop(); d.turn -= 1; d.curtain = false; }
    else if (d.strokes[d.strokes.length - 1].p === drawTurn(g.round, d.turn).pid) d.strokes.pop();
    render();
  },
  drawDone() {
    if (S.screen === 'online') { S.on.client.send({ t: 'pass' }); return; }
    endLocalTurn();
  },
  drawSkip() { if (ask('Skip this player\'s turn?')) S.on.client.send({ t: 'pass' }); },
  drawReplay() { board?.replay(); },
  resReplay() {
    const c = document.getElementById('res-canvas');
    const strokes = resStrokes();
    if (!c || !strokes) return;
    const total = strokes.reduce((n, x) => n + x.pts.length, 0);
    const per = Math.max(1, Math.ceil(total / 240));
    let i = 0;
    let k = 0;
    const step = () => {
      k += per;
      while (i < strokes.length && k > strokes[i].pts.length) { k -= strokes[i].pts.length; i += 1; }
      if (i >= strokes.length) { paint(c, strokes); return; }
      paint(c, strokes, { upto: i + 1, partial: k });
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  },
  drawFull() {
    const el = board && board.el;
    if (!el) return;
    el.classList.toggle('full');
    document.body.classList.toggle('board-full', el.classList.contains('full'));
    if (el.classList.contains('full') && !el.querySelector('.board-exit')) {
      const x = document.createElement('button');
      x.className = 'board-exit';
      x.textContent = '✕';
      x.dataset.act = 'drawFull';
      el.appendChild(x);
    }
    setTimeout(() => board.resize(), 50);
  },
  async drawSave(el) {
    const caption = el && el.dataset.caption ? el.dataset.caption : `${APP_NAME} · ${new Date().toLocaleDateString()}`;
    const url = (el && el.dataset.src === 'thumb' ? resultsBoardPNG(caption) : board?.toPNG(caption));
    if (!url) return;
    try {
      const blob = await (await fetch(url)).blob();
      const file = new File([blob], 'alibi-drawing.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: APP_NAME }); return; }
    } catch { /* fall back to download */ }
    const a = document.createElement('a');
    a.href = url;
    a.download = 'alibi-drawing.png';
    a.click();
    toast('🖼️ Picture saved');
  },
  revealQLocal() { S.game.qRevealed = true; play.caught(); vibrate(40); render(); },
  oRevealQ() { S.on.client.send({ t: 'revealQuestion' }); },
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
    showAccusation({ accused: g.accused, roles: g.round.roles, imposters: g.round.imposters, players: g.players, mode: g.round.mode, reason: res.reason, onDone: () => render() });
  },
  startBallot() {
    const g = S.game;
    g.ballot = { idx: 0, open: false, sel: [], votes: {} };
    go('ballot');
  },
  ballotOpen() { S.game.ballot.open = true; vibrate(20); render(); },
  ballotToggle(el) {
    const g = S.game;
    const b = g.ballot;
    const id = el.dataset.arg;
    if (b.sel.includes(id)) b.sel = b.sel.filter((x) => x !== id);
    else {
      if (g.round.mode !== 'mystery' && b.sel.length >= g.round.count) b.sel.shift();
      b.sel.push(id);
    }
    render();
  },
  ballotCast() {
    const g = S.game;
    const b = g.ballot;
    b.votes[g.players[b.idx].id] = b.sel.slice();
    b.sel = [];
    b.open = false;
    if (b.idx < g.players.length - 1) { b.idx += 1; lastScreen = null; render(); } else go('tally');
  },
  accuseTop() {
    const g = S.game;
    const need = g.round.mode === 'mystery' ? null : g.round.count;
    g.sel = topFromTally(tallyVotes(g.ballot.votes), g.players.length, need);
    A.accuseLocal();
  },
  tallyPick() {
    const g = S.game;
    const need = g.round.mode === 'mystery' ? null : g.round.count;
    const top = topFromTally(tallyVotes(g.ballot.votes), g.players.length, need);
    g.sel = need == null ? top : top.slice(0, need);
    go('vote');
  },
  submitGuessLocal() {
    const el = document.getElementById('guess');
    const word = (el && el.value.trim()) || '';
    if (!word) { toast('Type a guess first'); return; }
    const right = checkGuess(word, S.game.round.word);
    S.game.guess = { word, right };
    finishLocal(finalOutcomeAfterGuess(right));
    localGuessReveal();
  },
  judgeLocal(el) {
    const right = el.dataset.arg === '1';
    S.game.guess = { word: '', right };
    finishLocal(finalOutcomeAfterGuess(right));
    localGuessReveal();
  },
  overrideLocal(el) {
    const right = el.dataset.arg === '1';
    undoLocalPoints();
    S.game.guess = { ...S.game.guess, right };
    finishLocal(finalOutcomeAfterGuess(right));
  },
  resetScores() {
    if (!ask('Reset the leaderboard?')) return;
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
    if (S.settings.night.on) updateNightCfg({ on: false }, false);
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
    if (!id && !ask('Pick a different player? Only do this if you tapped the wrong name.')) return;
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
    if (!ask('Leave this offline game?')) return;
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
  oLeave() { if (ask('Leave this room?')) leaveOnline(); },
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
    if (p && ask(`Remove ${p.name} from the room?`)) S.on.client.send({ t: 'kick', pid: p.id });
  },
  oClaimHost() { S.on.client.send({ t: 'claimHost' }); },
  oStart() { S.on.client.send({ t: 'start' }); },
  oReady() {
    if (S.on.seenRound !== S.on.state.round.id) { toast('Hold the button to see your card first'); return; }
    if (S.on.state.round.mode === 'questions') {
      const answer = (S.on.answer || '').trim();
      if (!answer) { toast('Type your answer first'); return; }
      S.on.client.send({ t: 'ready', answer });
      return;
    }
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
  oVoteCall() {
    const c = S.on.state.clues;
    if (c && !c.done && !ask('Not everyone has given a clue yet. Start the vote anyway?')) return;
    S.on.client.send({ t: 'callVote' });
  },
  sendClue() {
    const el = document.getElementById('clue');
    const text = (el && el.value.trim()) || '';
    if (!text) { toast('Type a clue first'); return; }
    S.on.client.send({ t: 'clue', text });
    el.value = '';
    play.stamp();
  },
  skipClue() { if (ask("Skip this player's turn?")) S.on.client.send({ t: 'passClue' }); },
  sendChat() {
    const el = document.getElementById('chatmsg');
    const text = (el && el.value.trim()) || '';
    if (!text) return;
    S.on.client.send({ t: 'chat', text });
    el.value = '';
  },
  oTeamToggle(el) {
    const id = el.dataset.arg;
    S.on.sel = S.on.sel.includes(id) ? S.on.sel.filter((x) => x !== id) : [...S.on.sel, id];
    render();
  },
  oTeamPick() {
    const guess = ((document.getElementById('oteamguess') || {}).value || '').trim();
    S.on.client.send({ t: 'teamPick', mates: S.on.sel, guess });
    vibrate(30);
    toast('Picks locked in');
  },
  oFinishTeams() { if (ask('Finish now? Anyone who hasn\'t picked scores nothing.')) S.on.client.send({ t: 'finishTeams' }); },
  oBoardPick(el) { S.on.boardPick = +el.dataset.arg; render(); },
  oGuessCell() { if (S.on.boardPick != null) S.on.client.send({ t: 'guess', cell: S.on.boardPick }); },
  oAgain() { S.on.client.send({ t: 'again' }); },
  oAwards() { S.on.client.send({ t: 'awards' }); },
  oLobby() {
    if (S.on.state.night && !S.on.state.night.done && !ask('End the game night and go back to the lobby?')) return;
    S.on.client.send({ t: 'lobby' });
  },
  toggleApart() { updateSettings({ apart: !curSettings().apart }); },
  clueLapsDelta(el) { updateSettings({ clueLaps: curSettings().clueLaps + +el.dataset.arg }); },
  tvModal() { S.modal = { type: 'tv' }; render(); },
  async copyTvLink() {
    const url = `${location.origin}/?tv=${S.on.state.code}`;
    try { await navigator.clipboard.writeText(url); toast('TV link copied'); } catch { toast(url); }
  },

  // TV screen
  async tvJoin() {
    const code = ((document.getElementById('tvcode') || {}).value || '').trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(code)) { toast('Room codes are 4 letters'); return; }
    try {
      const st = await roomStatus(code);
      if (!st.exists) { toast(`No room called ${code}`); return; }
    } catch { toast('No connection to the server'); return; }
    startTV(code);
  },
  async tvHost() {
    try { toast('Creating room…'); startTV(await createRoom()); } catch (e) { toast(e.message || 'Could not create a room'); }
  },
  tvLeave() {
    if (!ask('Close the TV screen?')) return;
    if (S.tv && S.tv.client) S.tv.client.close();
    S.tv = null;
    history.replaceState(null, '', '/');
    go('home');
  },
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
const SILENT = new Set(['toggleSound', 'toggleVibe', 'toggleMusic', 'noop', 'closeModal', 'brush', 'highlight']);
function clickSound(act, el) {
  if (SILENT.has(act) || el.classList.contains('modal-back')) return;
  if (['toggleSuspect', 'oToggle', 'accuseToggle', 'pickToggle', 'oTeamToggle'].includes(act)) {
    if (el.classList.contains('on')) play.unstamp(); else { play.stamp(); vibrate(25); }
    return;
  }
  if (act === 'ballotToggle') { if (el.classList.contains('on')) play.unstamp(); else { play.stamp(); vibrate(25); } return; }
  if (act === 'accuseLocal' || act === 'oAccuse' || act === 'oVote' || act === 'ballotCast' || act === 'accuseTop') { play.stamp(); vibrate([50, 30, 50]); return; }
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
    if (errEl) errEl.innerHTML = `<span data-filled="${S.names.filter((n) => n.trim()).length}"></span>${esc(err ? tr(err) : '')}`;
    const btn = document.getElementById('toRules');
    if (btn) btn.disabled = !!err;
    const prev = document.getElementById('seatPreview');
    if (prev) { prev.innerHTML = seatPreview(); if (uiLang !== 'en') translateDOM(prev, uiLang); }
  } else if (kind === 'answer') {
    const v = el.value.replace(/\s+/g, ' ').trimStart();
    if (S.screen === 'online') {
      S.on.answer = v;
      const b = document.querySelector('[data-act="oReady"]');
      if (b) b.disabled = !(v.trim() && S.on.seenRound === S.on.state.round.id);
    } else {
      const g = S.game;
      g.answers[g.players[g.idx].id] = v.trim();
      const b = document.querySelector('[data-act="nextReveal"]');
      if (b) b.disabled = !(g.seen && v.trim());
    }
  } else if (kind === 'myName') {
    S.myName = el.value;
    store.set('myName', S.myName);
  } else if (el.id === 'offcode' || el.id === 'roundcode') {
    const raw = cleanCode(el.value);
    el.value = el.id === 'offcode' && raw.length > 4 ? formatSetupCode(raw).replace(/-+$/, '') : raw;
  } else if (kind === 'joinCode' || kind === 'tvcode') {
    el.value = el.value.toUpperCase().replace(/[^A-Z]/g, '');
    if (kind === 'joinCode') S.joinCode = el.value;
  } else if (kind === 'aitheme') {
    S.ai.theme = el.value;
  } else if (kind === 'pname') {
    S.newPack.name = el.value;
  } else if (kind === 'pename') {
    if (S.modal && S.modal.edit) S.modal.edit.name = el.value;
  } else if (kind === 'pwords') {
    S.newPack.words = el.value;
    const words = parseWordLines(el.value);
    const { bad } = screenWords(words, S.newPack.rating);
    const c = document.getElementById('pcount');
    if (c) c.textContent = tr(wordCountText(words.length - bad.length));
    const b = document.getElementById('pbad');
    if (b) b.innerHTML = badWordsHTML(bad);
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
  } else if (el.id === 'clue') {
    e.preventDefault(); A.sendClue();
  } else if (el.id === 'chatmsg') {
    e.preventDefault(); A.sendChat();
  } else if (el.id === 'aitheme') {
    e.preventDefault();
    A.aiMake();
  } else if (el.id === 'packq') {
    e.preventDefault(); A.packsSearch();
  } else if (el.id === 'tvcode') {
    A.tvJoin();
  }
});

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  S.installEvt = e;
  if (S.screen === 'home') render();
});

const LOGO_INNER = `
  <defs><linearGradient id="lg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--gold2)"/><stop offset="1" style="stop-color:var(--gold)"/></linearGradient></defs>
  <path d="M22 44 Q60 30 98 44 L92 52 Q60 44 28 52 Z" fill="url(#lg)"/>
  <path d="M36 44 Q38 18 60 18 Q82 18 84 44 Z" fill="url(#lg)"/>
  <rect x="36" y="38" width="48" height="6" style="fill:var(--red-dk)"/>
  <circle cx="54" cy="74" r="20" fill="none" stroke="url(#lg)" stroke-width="7"/>
  <circle cx="54" cy="74" r="14" style="fill:var(--bg)" opacity=".6"/>
  <text x="54" y="82" text-anchor="middle" font-family="Georgia, serif" font-weight="700" font-size="22" style="fill:var(--gold2)">?</text>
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
  const tvRoom = (params.get('tv') || '').toUpperCase();
  if (/^[A-Z]{4}$/.test(tvRoom)) { startTV(tvRoom); return; }
  Packs.refreshPacks(Packs.packIdsIn(S.settings));
  const room = (params.get('room') || '').toUpperCase();
  if (/^[A-Z]{4}$/.test(room)) {
    const sess = loadSession();
    if (sess && sess.code === room) { A.rejoin(); render(); }
    else { S.joinCode = room; S.screen = 'online-menu'; }
  }
  if (S.screen !== 'online') render();
  if ('serviceWorker' in navigator && window.isSecureContext) {
    let hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        reg.update().catch(() => {});
        // Home-screen apps can stay open for days: look for updates whenever Alibi comes back.
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
      })
      .catch(() => {});
    // A new version took over: load it now if nothing would be lost, otherwise next time.
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) { hadController = true; return; } // first install, not an update
      const safe = ['home', 'packs', 'pack', 'multi', 'online-menu', 'mode', 'tv-join'].includes(S.screen) && !S.modal;
      if (safe) setTimeout(() => location.reload(), 800);
      else toast('🆕 A new version of Alibi is ready. It loads next time you open it.');
    });
    // Re-check once the new worker takes control and has filled its cache.
    navigator.serviceWorker.addEventListener('controllerchange', () => setTimeout(checkOfflineReady, 500));
    navigator.serviceWorker.addEventListener('message', (e) => { if (e.data === 'cached') checkOfflineReady(); });
    navigator.serviceWorker.ready.then(() => setTimeout(checkOfflineReady, 300));
    setTimeout(checkOfflineReady, 4000);
  } else {
    offlineReady = false;
  }
})();
