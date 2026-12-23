// Shared game logic — used by the browser (one-device mode) and the
// Cloudflare Durable Object (multi-device mode).
import { categoriesFor, CATEGORY_IDS, ADULT_IDS, questionPool, LANGS } from './bank.js';

export const APP_NAME = 'Alibi';

/** Default "translation": fills {placeholders}. Other languages pass their own t(). */
export const tEN = (s, v = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ''));

export const MODES = [
  {
    id: 'classic', name: 'Classic', icon: '🕵️', tag: "Find who doesn't know the word",
    desc: 'Everyone gets the secret word except the imposter. Add extra roles if you like.',
  },
  {
    id: 'undercover', name: 'Undercover', icon: '🎩', tag: 'One word is slightly different',
    desc: 'Nobody knows who has it, not even them. E.g. Pancakes vs Waffles.',
  },
  {
    id: 'mystery', name: 'Mystery', icon: '❓', tag: 'Unknown number of imposters',
    desc: 'Could be several. Could be none.',
  },
  {
    id: 'blitz', name: 'Blitz', icon: '⏱️', tag: '90 seconds on the clock',
    desc: 'One quick clue each, then vote before time runs out.',
  },
  // New modes go at the end: the order is part of offline game codes.
  {
    id: 'questions', name: 'Questions', icon: '💬', tag: 'Everyone answers a question',
    desc: "The imposter secretly got a different question. Spot the answer that doesn't fit.",
  },
  {
    id: 'draw', name: 'Draw', icon: '🎨', tag: 'Draw the word, one line at a time',
    desc: 'Everyone adds to one big drawing. The imposter has to fake it.',
  },
  {
    id: 'board', name: 'Evidence Board', icon: '📌', tag: 'The word is one of 16 on the board',
    desc: 'Everyone sees a board of 16 words from one topic. The crew know which one it is. The imposter has to work it out, and if caught, picks from the board.',
  },
  {
    id: 'teams', name: 'Rival Teams', icon: '⚔️', tag: 'Two teams, two words',
    desc: 'Half of you get one word, half get a similar one, and nobody knows who is on which team. Find your teammates without giving your word away.',
  },
];
// Offline codes store the mode in 3 bits.
if (MODES.length > 8) throw new Error('Too many modes for offline codes');
export const MODE_MAP = Object.fromEntries(MODES.map((m) => [m.id, m]));

export const ROLES = {
  crew: { name: 'Crew', icon: '🕵️', tone: 'crew', team: 'crew' },
  imposter: { name: 'Imposter', icon: '🦹', tone: 'imposter', team: 'imposters' },
  jester: { name: 'Jester', icon: '🃏', tone: 'jester', team: 'jester' },
  detective: { name: 'Detective', icon: '🔍', tone: 'detective', team: 'crew' },
  witness: { name: 'Witness', icon: '👁️', tone: 'detective', team: 'crew' },
  bodyguard: { name: 'Bodyguard', icon: '🛡️', tone: 'detective', team: 'crew' },
  twin: { name: 'Twin', icon: '👯', tone: 'crew', team: 'crew' },
  mole: { name: 'Mole', icon: '🐀', tone: 'imposter', team: 'imposters' },
  accomplice: { name: 'Accomplice', icon: '🤝', tone: 'imposter', team: 'imposters' },
  teamA: { name: 'Team 1', icon: '🔵', tone: 'crew', team: 'teamA' },
  teamB: { name: 'Team 2', icon: '🟠', tone: 'jester', team: 'teamB' },
};

// Optional extra roles (Classic mode). Order matters for offline codes.
export const EXTRA_ROLES = [
  { id: 'jester', short: 'Wants to be voted out. Wins alone if accused.', icon: '🃏', name: 'Jester', team: 'Solo', desc: 'Knows the word but wants to be accused. If the group votes for them, they win alone.' },
  { id: 'detective', short: 'Told that one of two players is an imposter.', icon: '🔍', name: 'Detective', team: 'Crew', desc: 'Gets a lead: one of two names is an imposter.' },
  { id: 'witness', short: 'Knows one player who is definitely innocent.', icon: '👁️', name: 'Witness', team: 'Crew', desc: 'Saw one player at the scene who is definitely not an imposter.' },
  { id: 'bodyguard', short: 'Secretly shields one player from the first accusation.', icon: '🛡️', name: 'Bodyguard', team: 'Crew', desc: 'Secretly protects one player. The first time that player is accused, the accusation is blocked.' },
  { id: 'twins', short: 'Two crew who know each other are innocent.', icon: '👯', name: 'Twins', team: 'Crew', desc: 'Two crew members who know each other are innocent. Takes 2 players.' },
  { id: 'mole', short: 'Knows the word but secretly helps the imposters.', icon: '🐀', name: 'Mole', team: 'Imposters', desc: "Knows the word but plays for the imposters. The imposters know who the Mole is; the Mole doesn't know them." },
  { id: 'accomplice', short: 'Knows who the imposters are and helps them.', icon: '🤝', name: 'Accomplice', team: 'Imposters', desc: "Knows the word AND who the imposters are, but they don't know the Accomplice." },
];
const CREW_TEAM = new Set(['crew', 'detective', 'witness', 'bodyguard', 'twin']);
const IMP_TEAM = new Set(['imposter', 'mole', 'accomplice']);

export const DEFAULT_SETTINGS = {
  mode: 'classic',
  imposters: 1,
  clue: 'category', // none | category | hint
  knowEachOther: true,
  categories: ['food', 'animals', 'places', 'jobs', 'household'],
  timer: 0, // seconds, 0 = off
  roles: { jester: false, detective: false, witness: false, bodyguard: false, twins: false, mole: false, accomplice: false },
  content: 'standard', // family | standard | spicy
  lang: 'en', // language of the words and questions
  drawRule: 'line', // line = one stroke per turn, free = draw until you tap Done
  drawLaps: 2, // times round the table in Draw mode
  apart: false, // online: players are apart (e.g. on a video call) and type their clues
  clueLaps: 2, // play apart: times round for typed clues
  night: { on: false, rounds: 8, modes: ['classic', 'undercover', 'board', 'questions', 'teams', 'mystery', 'draw', 'blitz'], shuffle: true },
};
export const NIGHT_LENGTHS = [5, 8, 10, 12];
export const MAX_PACKS = 8; // community packs picked at once
const PACK_ID = /^pack:[a-z0-9]{4,16}$/;
export const isPackId = (id) => PACK_ID.test(String(id));
export const CONTENT_LEVELS = ['family', 'standard', 'spicy'];

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 20;

// ---------- randomness ----------
function cryptoRand() {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] / 4294967296;
}
/** Deterministic PRNG (mulberry32), used by offline multi-phone mode. */
export function seededRng(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6D2B79F5) >>> 0;
    let x = t;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
export function randInt(n, rng = cryptoRand) { return Math.floor(rng() * n); }
export function pick(arr, rng = cryptoRand) { return arr[randInt(arr.length, rng)]; }
export function shuffle(arr, rng = cryptoRand) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1, rng);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------- settings ----------
export function normalizeSettings(s) {
  const out = { ...DEFAULT_SETTINGS, ...(s || {}) };
  out.roles = { ...DEFAULT_SETTINGS.roles, ...((s && s.roles) || {}) };
  if (!MODE_MAP[out.mode]) out.mode = 'classic'; // e.g. the old "party" mode
  for (const k of Object.keys(out.roles)) if (!(k in DEFAULT_SETTINGS.roles)) delete out.roles[k];
  for (const k of Object.keys(out.roles)) out.roles[k] = !!out.roles[k];
  if (!['none', 'category', 'hint'].includes(out.clue)) out.clue = 'category';
  if (!CONTENT_LEVELS.includes(out.content)) out.content = 'standard';
  if (!LANGS.some((l) => l.id === out.lang)) out.lang = 'en';
  if (!['line', 'free'].includes(out.drawRule)) out.drawRule = 'line';
  out.drawLaps = Math.max(1, Math.min(4, parseInt(out.drawLaps, 10) || 2));
  const chosen = Array.isArray(out.categories) ? out.categories : [];
  // Canonical order, and the 18+ topics only with the Spicy pack. Community packs go after.
  out.categories = [
    ...CATEGORY_IDS.filter((id) => chosen.includes(id) && (out.content === 'spicy' || !ADULT_IDS.includes(id))),
    ...[...new Set(chosen.filter(isPackId))].slice(0, MAX_PACKS),
  ];
  out.apart = !!out.apart;
  {
    const n = { ...DEFAULT_SETTINGS.night, ...((s && s.night) || {}) };
    const modes = MODES.map((m) => m.id).filter((id) => Array.isArray(n.modes) && n.modes.includes(id));
    out.night = { on: !!n.on, rounds: NIGHT_LENGTHS.includes(+n.rounds) ? +n.rounds : 8, modes: modes.length ? modes : ['classic'], shuffle: n.shuffle !== false };
  }
  out.clueLaps = Math.max(1, Math.min(3, parseInt(out.clueLaps, 10) || 2));
  out.imposters = Math.max(1, Math.min(15, parseInt(out.imposters, 10) || 1));
  out.timer = Math.max(0, Math.min(900, parseInt(out.timer, 10) || 0));
  out.knowEachOther = !!out.knowEachOther;
  return out;
}

// Mystery mode is a puzzle: the max can go right up to "everyone but one".
export function maxImposters(n, mode = 'classic') {
  if (mode === 'mystery') return Math.max(1, Math.min(15, n - 1));
  return Math.max(1, Math.floor((n - 1) / 2));
}

// Characters players can pick for themselves.
export const AVATARS = [
  '🕵️', '🧔', '👩', '🧑‍🦰', '👨‍🦳', '👱‍♀️', '🧑‍🎤', '👩‍🦱', '🧓', '👮', '🤠', '🧑‍🍳',
  '🥷', '🧙', '🧛', '🧟', '🤡', '👽', '🤖', '👻', '💀', '🎃', '🦸', '🦹',
  '🐱', '🐶', '🦊', '🐼', '🐸', '🐵', '🦉', '🐙', '🦄', '🐯', '🐧', '🦖',
];
export function defaultAvatar(i) { return AVATARS[i % AVATARS.length]; }
export function cleanAvatar(a, i = 0) { return AVATARS.includes(a) ? a : defaultAvatar(i); }

/** Built-in topics only (offline codes can't carry community packs). */
export function withoutPacks(settings) {
  return { ...settings, categories: (settings.categories || []).filter((id) => !isPackId(id)) };
}

export function extraRoleCount(settings) {
  if (settings.mode !== 'classic') return 0;
  return EXTRA_ROLES.reduce((n, r) => n + (settings.roles[r.id] ? (r.id === 'twins' ? 2 : 1) : 0), 0);
}

/** Returns an error string, or null if the game can start. */
export function validate(settings, n) {
  if (n < MIN_PLAYERS) return `You need at least ${MIN_PLAYERS} players.`;
  if (n > MAX_PLAYERS) return `Maximum ${MAX_PLAYERS} players.`;
  if (settings.mode !== 'questions' && !settings.categories.length) return 'Pick at least one topic.';
  if (settings.mode === 'teams') return n < 4 ? 'Rival Teams needs at least 4 players.' : null;
  if (settings.imposters > maxImposters(n, settings.mode)) {
    return `Too many imposters for ${n} players (max ${maxImposters(n, settings.mode)}).`;
  }
  if (settings.mode === 'classic' && extraRoleCount(settings)) {
    const extras = extraRoleCount(settings);
    if (settings.imposters + extras > n - 1) {
      return `Not enough players for ${settings.imposters} imposter(s) + ${extras} special role(s). Add players or turn some roles off.`;
    }
  }
  return null;
}

export function effectiveTimer(settings) {
  return settings.mode === 'blitz' ? 90 : settings.timer;
}

// ---------- word + imposter selection ----------
export const BOARD_SIZE = 16;
const usable = (c, content) => c.words.filter((w) => content !== 'family' || !w.mature);

/**
 * packs: { 'pack:id': { id, name, icon, adult, words: [{ word, hint, alt }] } } for community packs.
 * minWords: only topics with at least this many usable words (Evidence Board).
 */
export function pickWord(categoryIds, recent = [], rng = cryptoRand, { lang = 'en', content = 'standard', packs = null, minWords = 0 } = {}) {
  // Canonical order, so every phone builds the identical pool from a seed.
  const all = categoriesFor(lang).filter((c) => content === 'spicy' || !c.adult);
  const extra = categoryIds.filter(isPackId).map((id) => packs && packs[id])
    .filter((c) => c && c.words && (content === 'spicy' || !c.adult) && (content !== 'family' || c.family));
  const big = (c) => usable(c, content).length >= minWords;
  let cats = [...all.filter((c) => categoryIds.includes(c.id)), ...extra].filter(big);
  if (!cats.length) cats = all.filter(big);
  const pool = [];
  for (const c of cats) {
    for (const w of usable(c, content)) pool.push({ cat: c, w });
  }
  const recentSet = new Set(recent);
  let fresh = pool.filter((p) => !recentSet.has(p.w.word));
  if (!fresh.length) fresh = pool;
  return pick(fresh, rng);
}

export function streakKey(name) {
  return String(name || '').trim().toLowerCase();
}

// Weight by how many rounds in a row someone has already been imposter.
// Two in a row => very small chance of a third.
function streakWeight(streak) {
  if (streak >= 2) return 0.04;
  if (streak === 1) return 0.6;
  return 1;
}

export function pickImposters(players, count, streaks = {}, rng = cryptoRand) {
  const pool = players.map((p) => ({ id: p.id, w: streakWeight(streaks[streakKey(p.name)] || 0) }));
  const chosen = [];
  for (let i = 0; i < count && pool.length; i++) {
    const total = pool.reduce((s, p) => s + p.w, 0);
    let r = rng() * total;
    let idx = 0;
    for (; idx < pool.length - 1; idx++) {
      r -= pool[idx].w;
      if (r <= 0) break;
    }
    chosen.push(pool[idx].id);
    pool.splice(idx, 1);
  }
  return chosen;
}

/**
 * players: [{id, name}] in seating order.
 * ctx: { streaks, recent }
 */
export function createRound(players, rawSettings, ctx = {}) {
  const settings = normalizeSettings(rawSettings);
  const rng = ctx.rng || cryptoRand;
  const n = players.length;
  const mode = settings.mode;

  let count = mode === 'teams' ? 0 : Math.min(settings.imposters, maxImposters(n, mode));
  if (mode === 'mystery') {
    // Random count between 0 and the max chosen; 0 is a rare surprise.
    count = rng() < 0.12 ? 0 : 1 + randInt(count, rng);
  }

  let cat;
  let w;
  if (mode === 'questions') {
    const pool = questionPool(settings.lang, settings.content);
    const recentSet = new Set(ctx.recent || []);
    let fresh = pool.filter((q) => !recentSet.has(q.q));
    if (!fresh.length) fresh = pool;
    const q = pick(fresh, rng);
    cat = { id: 'questions', name: 'Questions', icon: '💬' };
    w = { word: q.q, alt: q.alt, hint: null };
  } else {
    ({ cat, w } = pickWord(settings.categories, ctx.recent || [], rng, { ...settings, packs: ctx.packs, minWords: mode === 'board' ? BOARD_SIZE : 0 }));
    w = { ...w };
    // Community words may come without an undercover word: borrow another word from the topic.
    if (!w.alt && (mode === 'undercover' || mode === 'teams')) {
      const others = usable(cat, settings.content).filter((x) => x.word !== w.word);
      w.alt = others.length ? pick(others, rng).word : w.word;
    }
  }
  let board = null;
  if (mode === 'board') {
    const others = shuffle(usable(cat, settings.content).filter((x) => x.word !== w.word), rng).slice(0, BOARD_SIZE - 1).map((x) => x.word);
    board = shuffle([w.word, ...others], rng);
  }
  const imposters = pickImposters(players, count, ctx.streaks || {}, rng);
  const roles = {};
  for (const p of players) roles[p.id] = imposters.includes(p.id) ? 'imposter' : 'crew';
  if (mode === 'teams') {
    const order = shuffle(players.map((p) => p.id), rng);
    const sizeA = rng() < 0.5 ? Math.floor(n / 2) : Math.ceil(n / 2);
    order.forEach((id, i) => { roles[id] = i < sizeA ? 'teamA' : 'teamB'; });
  }

  let detectiveClue = null;
  let witnessClue = null;
  let protectedId = null;
  let twins = null;
  if (mode === 'classic') {
    const R = settings.roles;
    const pool = shuffle(players.filter((p) => roles[p.id] === 'crew').map((p) => p.id), rng);
    // Always leave at least one ordinary crew member.
    const take = (k = 1) => (pool.length > k ? pool.splice(pool.length - k, k) : null);
    if (R.jester) { const t = take(); if (t) roles[t[0]] = 'jester'; }
    if (R.mole && imposters.length) { const t = take(); if (t) roles[t[0]] = 'mole'; }
    if (R.accomplice && imposters.length) { const t = take(); if (t) roles[t[0]] = 'accomplice'; }
    if (R.twins) { const t = take(2); if (t) { roles[t[0]] = 'twin'; roles[t[1]] = 'twin'; twins = t; } }
    if (R.bodyguard) {
      const t = take();
      if (t) {
        roles[t[0]] = 'bodyguard';
        protectedId = pick(players.filter((p) => p.id !== t[0]).map((p) => p.id), rng);
      }
    }
    if (R.detective) {
      const t = take();
      if (t) {
        roles[t[0]] = 'detective';
        const innocents = players.filter((p) => p.id !== t[0] && roles[p.id] !== 'imposter').map((p) => p.id);
        if (imposters.length && innocents.length) detectiveClue = shuffle([pick(imposters, rng), pick(innocents, rng)], rng);
      }
    }
    if (R.witness) {
      const t = take();
      if (t) {
        roles[t[0]] = 'witness';
        const innocents = players.filter((p) => p.id !== t[0] && roles[p.id] !== 'imposter').map((p) => p.id);
        if (innocents.length) witnessClue = pick(innocents, rng);
      }
    }
  }

  return {
    id: Math.floor(rng() * 2 ** 32).toString(36),
    mode,
    categoryId: cat.id,
    categoryName: cat.name,
    categoryIcon: cat.icon,
    word: w.word,
    hint: w.hint || null,
    alt: w.alt || null,
    board,
    imposters,
    count,
    roles,
    detectiveClue,
    witnessClue,
    protectedId,
    twins,
    starter: pick(players, rng).id,
    // Speaking order also goes a random way round, so it's harder to read anything into it.
    direction: rng() < 0.5 ? 1 : -1,
    lang: settings.lang,
    drawRule: settings.drawRule,
    drawLaps: settings.drawLaps,
    apart: settings.apart && !['questions', 'draw'].includes(mode),
    clueLaps: mode === 'blitz' ? 1 : settings.clueLaps,
    clue: mode === 'board' ? 'category' : settings.clue,
    knowEachOther: settings.knowEachOther,
    timer: effectiveTimer(settings),
    playerIds: players.map((p) => p.id),
  };
}

// ---------- Draw mode turns ----------
/** Speaking (and drawing) order: from the starter, the round's direction. */
export function drawOrder(round) {
  const ids = round.direction === -1 ? round.playerIds.slice().reverse() : round.playerIds;
  const i = Math.max(0, ids.indexOf(round.starter));
  return [...ids.slice(i), ...ids.slice(0, i)];
}
/** Whose turn it is after `turn` turns, and whether the drawing is finished. */
export function drawTurn(round, turn, present = null) {
  const order = drawOrder(round).filter((id) => !present || present.includes(id));
  const n = order.length || 1;
  const total = n * (round.drawLaps || 2);
  return { pid: turn < total ? order[turn % n] : null, lap: Math.min(Math.floor(turn / n) + 1, round.drawLaps || 2), laps: round.drawLaps || 2, total, done: turn >= total };
}
/** Play apart: whose turn it is to type a clue after `turn` clues. */
export function clueTurn(round, turn, present = null) {
  return drawTurn({ ...round, drawLaps: round.clueLaps || 2 }, turn, present);
}
export function cleanClue(text) {
  return String(text || '').replace(/[\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
}

/** Evidence Board coordinates: rows A–D, columns 1–4. */
export function boardCell(i) { return i < 0 ? '' : 'ABCD'[Math.floor(i / 4)] + ((i % 4) + 1); }

/** A stroke sent by a phone, checked and cleaned. */
export function cleanStroke(st, colors) {
  if (!st || !Array.isArray(st.pts) || !st.pts.length) return null;
  const pts = st.pts.slice(0, 320).map((p) => [Math.min(1, Math.max(0, +p[0] || 0)), Math.min(1, Math.max(0, +p[1] || 0))].map((v) => Math.round(v * 1000) / 1000));
  const w = [0.007, 0.014, 0.028].includes(+st.w) ? +st.w : 0.014;
  return { pts, w, c: colors };
}

/** What a single player sees on their secret card. t() translates. */
export function cardFor(round, id, nameOf = (x) => x, t = tEN) {
  if (!round || !round.roles[id]) return null;
  const role = round.roles[id];
  const cat = `${round.categoryIcon} ${t(round.categoryName)}`;
  const notes = [];

  if (round.mode === 'undercover') {
    const isImp = role === 'imposter';
    return {
      role: 'secret', tone: 'crew', stamp: t('CLASSIFIED'),
      title: t('Your secret word'), word: isImp ? round.alt : round.word,
      category: cat,
      notes: [t('Undercover mode: someone has a slightly different word, and it might be you!'), t('Listen for a clue that feels a little off.')],
    };
  }

  if (round.mode === 'teams') {
    return {
      role: 'secret', tone: 'crew', stamp: t('CLASSIFIED'),
      title: t('Your secret word'), word: role === 'teamA' ? round.word : round.alt, category: cat,
      notes: [t('About half of you have this word. The rest have a similar one.'), t('Find your teammates without giving your word away. At the end you pick your team and guess the other word.')],
    };
  }

  if (round.mode === 'board') {
    const cell = round.board.indexOf(round.word);
    if (role === 'imposter') {
      if (round.knowEachOther) {
        const partners = round.imposters.filter((x) => x !== id).map(nameOf);
        if (partners.length) notes.push(t(partners.length === 1 ? 'Fellow imposter: {names}' : 'Fellow imposters: {names}', { names: partners.join(', ') }));
      }
      notes.push(t('The secret word is one of the 16 on the board. Work out which one from the clues.'));
      return { role, tone: 'imposter', stamp: t('IMPOSTER'), title: t("You're the imposter"), word: null, category: cat, hint: null, board: round.board, cell: null, notes };
    }
    notes.push(t("It's square {cell} on the board.", { cell: boardCell(cell) }));
    notes.push(t('Give clues niche enough to clear you, but vague enough not to help the imposter.'));
    return { role, tone: 'crew', stamp: t('CREW'), title: t("You're crew"), word: round.word, category: cat, board: round.board, cell, notes };
  }

  if (round.mode === 'questions') {
    const isImp = role === 'imposter';
    return {
      role: 'secret', tone: 'crew', stamp: t('CLASSIFIED'), question: true,
      title: t('Your question'), word: isImp ? round.alt : round.word, category: null,
      notes: [t("Answer it honestly, but cleverly. Don't say the question out loud!"), t('Someone got a slightly different question, and it might be you.')],
    };
  }

  const drawNote = round.mode === 'draw' ? [t('Draw mode: on your turn, add ONE line to the picture. Crew: prove you know the word. Imposter: fake it!')] : [];

  if (role === 'imposter') {
    let category = null;
    let hint = null;
    if (round.clue === 'category' || round.clue === 'hint') category = cat;
    if (round.clue === 'hint') hint = round.hint;
    const mole = Object.keys(round.roles).find((x) => round.roles[x] === 'mole');
    if (mole) notes.push(t("Your Mole: {name}. They know the word and are on your side, but don't know you.", { name: nameOf(mole) }));
    if (round.knowEachOther) {
      const partners = round.imposters.filter((x) => x !== id).map(nameOf);
      if (partners.length === 1) notes.push(t('Fellow imposter: {names}', { names: partners.join(', ') }));
      else if (partners.length) notes.push(t('Fellow imposters: {names}', { names: partners.join(', ') }));
      else if (round.mode === 'mystery') notes.push(t("You're working alone this time."));
    }
    notes.push(...drawNote);
    notes.push(t("Blend in. Listen to the others' clues and bluff your way through."));
    return {
      role, tone: 'imposter', stamp: t('IMPOSTER'),
      title: t("You're the imposter"), word: null, category, hint, notes,
    };
  }

  const base = { role, category: cat, word: round.word };
  if (role === 'jester') {
    return {
      ...base, tone: 'jester', stamp: t('JESTER'), title: t("You're the Jester"),
      notes: [t('You know the word, but you WANT to be accused.'), t('If the group votes for you, you win alone.')],
    };
  }
  if (role === 'detective') {
    if (round.detectiveClue) {
      notes.push(t('Lead: one of {a} or {b} is an imposter.', { a: nameOf(round.detectiveClue[0]), b: nameOf(round.detectiveClue[1]) }));
    }
    notes.push(t("Use your lead wisely. Don't make it obvious you have one."));
    return { ...base, tone: 'detective', stamp: t('DETECTIVE'), title: t("You're the Detective"), notes };
  }
  if (role === 'mole') {
    return {
      ...base, tone: 'imposter', stamp: t('MOLE'), title: t("You're the Mole"),
      notes: [t("You know the word, but you're secretly on the imposters' side."), t("They know who you are; you don't know who they are. Help them blend in. You win if they escape.")],
    };
  }
  if (role === 'witness') {
    if (round.witnessClue) notes.push(t("You saw {name} at the scene. They're definitely NOT an imposter.", { name: nameOf(round.witnessClue) }));
    notes.push(t("Careful: being innocent doesn't mean they're on your side…"));
    return { ...base, tone: 'detective', stamp: t('WITNESS'), title: t("You're the Witness"), notes };
  }
  if (role === 'bodyguard') {
    notes.push(t("You're secretly protecting {name}.", { name: nameOf(round.protectedId) }));
    notes.push(t('The first time the group accuses them, the accusation is blocked.'));
    return { ...base, tone: 'detective', stamp: t('BODYGUARD'), title: t("You're the Bodyguard"), notes };
  }
  if (role === 'twin') {
    const other = (round.twins || []).find((x) => x !== id);
    notes.push(t("Your twin is {name}. You're both crew, so you can trust each other.", { name: nameOf(other) }));
    return { ...base, tone: 'crew', stamp: t('TWIN'), title: t("You're a Twin"), notes };
  }
  if (role === 'accomplice') {
    const imps = round.imposters.map(nameOf);
    notes.push(imps.length > 1 ? t('The imposters are: {names}', { names: imps.join(', ') }) : t('The imposter is: {names}', { names: imps.join(', ') }));
    notes.push(t("They don't know you. Help them escape. You win if they do."));
    return { ...base, tone: 'imposter', stamp: t('ACCOMPLICE'), title: t("You're the Accomplice"), notes };
  }
  if (round.mode === 'mystery') notes.push(t('There could be any number of imposters, even zero.'));
  notes.push(...drawNote);
  if (round.mode !== 'draw') notes.push(t('Give clues niche enough to clear you, but vague enough not to help the imposter.'));
  return { ...base, tone: 'crew', stamp: t('CREW'), title: t("You're crew"), notes };
}

/**
 * For the end-of-round report: what this player had on their card, without
 * the generic advice. [{ icon, text }]
 */
export function playerSecrets(round, id, nameOf = (x) => x, t = tEN, teamResult = null) {
  const role = round.roles[id];
  if (!role) return [];
  const out = [];
  const isImp = role === 'imposter';
  const topic = `${round.categoryIcon} ${t(round.categoryName)}`;
  if (round.mode === 'teams') {
    out.push({ icon: '🔑', text: t('Word: {w}', { w: role === 'teamA' ? round.word : round.alt }) });
    const r = teamResult && teamResult.per[id];
    if (r) {
      out.push({ icon: '🤝', text: t('Teammates: {c} right, {w} wrong', { c: r.correct, w: r.wrong }) });
      if (r.guess) out.push({ icon: r.guessRight ? '🎯' : '❌', text: t('Guessed the other word: “{g}”', { g: r.guess }) });
      out.push({ icon: '⭐', text: t(Math.abs(r.points) === 1 ? '{p} point' : '{p} points', { p: r.points > 0 ? '+' + r.points : r.points }) });
    }
    if (round.starter === id) out.push({ icon: '🎙️', text: t('Went first') });
    return out;
  }
  if (round.mode === 'board' && isImp) {
    out.push({ icon: '🤫', text: t('No word. Saw the board for {topic}', { topic }) });
  } else if (round.mode === 'questions') {
    out.push({ icon: '❓', text: t('Question: {q}', { q: isImp ? round.alt : round.word }) });
  } else if (round.mode === 'undercover') {
    out.push({ icon: '🔑', text: isImp ? t('Word: {w} (the different one!)', { w: round.alt }) : t('Word: {w}', { w: round.word }) });
  } else if (isImp) {
    if (round.clue === 'hint') out.push({ icon: '🤫', text: t('No word. Saw the topic {topic} and the hint “{hint}”', { topic, hint: round.hint }) });
    else if (round.clue === 'category') out.push({ icon: '🤫', text: t('No word. Saw the topic {topic}', { topic }) });
    else out.push({ icon: '🤫', text: t('No word and no clues at all') });
  } else {
    out.push({ icon: '🔑', text: t('Word: {w}', { w: round.word }) });
  }
  if (isImp && round.mode !== 'undercover' && round.mode !== 'questions') {
    const mole = Object.keys(round.roles).find((x) => round.roles[x] === 'mole');
    if (mole) out.push({ icon: '🐀', text: t('Knew the Mole: {name}', { name: nameOf(mole) }) });
    if (round.knowEachOther) {
      const partners = round.imposters.filter((x) => x !== id).map(nameOf);
      if (partners.length) out.push({ icon: '🤝', text: t('Knew the other imposters: {names}', { names: partners.join(', ') }) });
    }
  }
  if (role === 'detective' && round.detectiveClue) out.push({ icon: '🔍', text: t('Lead: {a} or {b}', { a: nameOf(round.detectiveClue[0]), b: nameOf(round.detectiveClue[1]) }) });
  if (role === 'witness' && round.witnessClue) out.push({ icon: '👁️', text: t('Knew {name} was innocent', { name: nameOf(round.witnessClue) }) });
  if (role === 'bodyguard' && round.protectedId) out.push({ icon: '🛡️', text: t('Protected {name}', { name: nameOf(round.protectedId) }) });
  if (role === 'twin') {
    const other = (round.twins || []).find((x) => x !== id);
    if (other) out.push({ icon: '👯', text: t('Twin: {name}', { name: nameOf(other) }) });
  }
  if (role === 'accomplice') out.push({ icon: '🤝', text: t('Knew the imposters: {names}', { names: round.imposters.map(nameOf).join(', ') }) });
  if (role === 'mole') out.push({ icon: '🐀', text: t('Secretly helped the imposters') });
  if (role === 'jester') out.push({ icon: '🃏', text: t('Wanted to be accused') });
  if (round.starter === id) out.push({ icon: '🎙️', text: t('Went first') });
  return out;
}

/**
 * Resolve the group's accusation.
 * Returns { type: 'blocked' | 'guess' | 'jester' | 'imposters' | 'crew' | 'nobody', reason, correct }
 */
export function resolveAccusation(round, accused, { blockUsed = false } = {}) {
  if (round.protectedId && !blockUsed && accused.includes(round.protectedId)) {
    return { type: 'blocked', reason: 'blocked', protectedId: round.protectedId };
  }
  const imps = new Set(round.imposters);
  const jester = Object.keys(round.roles).find((id) => round.roles[id] === 'jester');
  if (jester && accused.includes(jester)) {
    return { type: 'jester', reason: 'jester', correct: false };
  }
  const correct = accused.length === imps.size && accused.every((a) => imps.has(a));
  if (correct) {
    if (imps.size === 0) return { type: 'crew', reason: 'no-imposters', correct: true };
    // Questions mode: the question is already public, so there's nothing left to guess.
    if (round.mode === 'questions') return { type: 'crew', reason: 'caught-q', correct: true };
    return { type: 'guess', reason: 'caught', correct: true };
  }
  if (imps.size === 0) return { type: 'nobody', reason: 'framed', correct: false };
  return { type: 'imposters', reason: 'escaped', correct: false };
}

export function finalOutcomeAfterGuess(guessedRight) {
  return guessedRight
    ? { type: 'imposters', reason: 'stole', correct: true }
    : { type: 'crew', reason: 'caught', correct: true };
}

export function outcomeText(outcome, round, t = tEN) {
  const many = round.imposters.length > 1;
  if (outcome.type === 'teams') {
    const sc = outcome.score || { avg: { A: 0, B: 0 } };
    const sign = (v) => (v > 0 ? `+${v}` : `${v}`);
    const line = t('Average points: “{a}” {pa} · “{b}” {pb}', { a: round.word, b: round.alt, pa: sign(sc.avg.A), pb: sign(sc.avg.B) });
    if (!outcome.winner) return { title: t("It's a draw!"), stamp: t('DEADLOCK'), line };
    return { title: t('Team “{w}” wins!', { w: outcome.winner === 'A' ? round.word : round.alt }), stamp: t('CASE CLOSED'), line };
  }
  switch (outcome.reason) {
    case 'jester': return { title: t('Jester wins!'), stamp: t('FOOLED'), line: t('You accused the Jester: exactly what they wanted.') };
    case 'escaped': return { title: t('Imposters win!'), stamp: t('UNSOLVED'), line: many ? t('Wrong suspects. The imposters got away with it.') : t('Wrong suspect. The imposter got away with it.') };
    case 'stole': return { title: t('Imposters win!'), stamp: t('STOLEN'), line: many ? t('Caught, but the imposters guessed the secret word and stole the win.') : t('Caught, but the imposter guessed the secret word and stole the win.') };
    case 'caught': return { title: t('Crew wins!'), stamp: t('CASE CLOSED'), line: many ? t("The imposters were caught and couldn't guess the word.") : t("The imposter was caught and couldn't guess the word.") };
    case 'caught-q': return { title: t('Crew wins!'), stamp: t('CASE CLOSED'), line: many ? t('You spotted the imposters\' answers!') : t("You spotted the imposter's answer!") };
    case 'no-imposters': return { title: t('Crew wins!'), stamp: t('CASE CLOSED'), line: t('There were no imposters, and you trusted each other. Respect.') };
    case 'framed': return { title: t('Nobody wins'), stamp: t('FRAMED'), line: t('There were no imposters… you framed an innocent!') };
    default: return { title: t('Case over'), stamp: t('CLOSED'), line: '' };
  }
}

// ---------- Rival Teams ----------
export function teamOf(round, id) {
  const r = round.roles[id];
  return r === 'teamA' ? 'A' : r === 'teamB' ? 'B' : null;
}
/** picks: { id: { mates: [ids], guess } } → per-player points and the winner (best average). */
export function scoreTeams(round, picks = {}) {
  const per = {};
  const sum = { A: 0, B: 0 };
  const size = { A: 0, B: 0 };
  for (const id of round.playerIds) {
    const me = teamOf(round, id);
    if (!me) continue;
    const p = picks[id] || {};
    const mates = [...new Set(Array.isArray(p.mates) ? p.mates : [])].filter((x) => x !== id && x in round.roles);
    const correct = mates.filter((x) => teamOf(round, x) === me).length;
    const wrong = mates.length - correct;
    const guess = String(p.guess || '').slice(0, 40);
    const guessRight = !!guess && checkGuess(guess, me === 'A' ? round.alt : round.word);
    const points = correct - wrong + (guessRight ? 2 : 0);
    per[id] = { team: me, mates, correct, wrong, guess, guessRight, points };
    sum[me] += points;
    size[me] += 1;
  }
  const avg = { A: Math.round((sum.A / (size.A || 1)) * 10) / 10, B: Math.round((sum.B / (size.B || 1)) * 10) / 10 };
  const winner = avg.A > avg.B ? 'A' : avg.B > avg.A ? 'B' : null;
  return { per, sum, avg, winner };
}
export function teamOutcome(round, picks) {
  const score = scoreTeams(round, picks);
  return { type: 'teams', reason: score.winner ? 'team' : 'draw', winner: score.winner, score, correct: true };
}

/** Points gained by each player id. */
export function scoreRound(round, outcome) {
  const pts = {};
  for (const [id, role] of Object.entries(round.roles)) {
    let p = 0;
    if (outcome.type === 'teams') { pts[id] = outcome.winner && teamOf(round, id) === outcome.winner ? 1 : 0; continue; }
    if (outcome.type === 'crew' && CREW_TEAM.has(role)) p = 1;
    if (outcome.type === 'imposters' && IMP_TEAM.has(role)) p = 2;
    if (outcome.type === 'jester' && role === 'jester') p = 3;
    pts[id] = p;
  }
  return pts;
}

export function winnersOf(round, outcome) {
  const s = scoreRound(round, outcome);
  return Object.keys(s).filter((id) => s[id] > 0);
}

export function updateStreaks(streaks, players, round) {
  const out = { ...streaks };
  for (const p of players) {
    if (!(p.id in round.roles)) continue;
    const k = streakKey(p.name);
    out[k] = round.imposters.includes(p.id) ? (out[k] || 0) + 1 : 0;
  }
  return out;
}

export function pushRecent(recent, word, max = 60) {
  return [word, ...(recent || []).filter((w) => w !== word)].slice(0, max);
}

// ---------- word guessing ----------
function norm(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '')
    .replace(/(es|s)$/, '');
}

function lev(a, b) {
  const m = a.length, n = b.length;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...new Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return d[m][n];
}

export function checkGuess(guess, word) {
  const g = norm(guess), w = norm(word);
  if (!g) return false;
  if (g === w) return true;
  const tol = w.length >= 7 ? 2 : w.length >= 4 ? 1 : 0;
  return lev(g, w) <= tol;
}
