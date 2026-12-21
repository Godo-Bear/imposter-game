// Shared game logic — used by the browser (one-device mode) and the
// Cloudflare Durable Object (multi-device mode).
import { CATEGORIES, CATEGORY_MAP } from './words.js';

export const APP_NAME = 'Sus Sleuth';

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
];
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
};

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
  const chosen = Array.isArray(out.categories) ? out.categories : [];
  out.categories = CATEGORIES.map((c) => c.id).filter((id) => chosen.includes(id));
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

export function extraRoleCount(settings) {
  if (settings.mode !== 'classic') return 0;
  return EXTRA_ROLES.reduce((n, r) => n + (settings.roles[r.id] ? (r.id === 'twins' ? 2 : 1) : 0), 0);
}

/** Returns an error string, or null if the game can start. */
export function validate(settings, n) {
  if (n < MIN_PLAYERS) return `You need at least ${MIN_PLAYERS} players.`;
  if (n > MAX_PLAYERS) return `Maximum ${MAX_PLAYERS} players.`;
  if (!settings.categories.length) return 'Pick at least one topic.';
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
export function pickWord(categoryIds, recent = [], rng = cryptoRand) {
  // Canonical order, so every phone builds the identical pool from a seed.
  const cats = CATEGORIES.filter((c) => categoryIds.includes(c.id));
  const pool = [];
  for (const c of (cats.length ? cats : CATEGORIES)) {
    for (const w of c.words) pool.push({ cat: c, w });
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

  let count = Math.min(settings.imposters, maxImposters(n, mode));
  if (mode === 'mystery') {
    // Random count between 0 and the max chosen; 0 is a rare surprise.
    count = rng() < 0.12 ? 0 : 1 + randInt(count, rng);
  }

  const { cat, w } = pickWord(settings.categories, ctx.recent || [], rng);
  const imposters = pickImposters(players, count, ctx.streaks || {}, rng);
  const roles = {};
  for (const p of players) roles[p.id] = imposters.includes(p.id) ? 'imposter' : 'crew';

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
    hint: w.hint,
    alt: w.alt,
    imposters,
    count,
    roles,
    detectiveClue,
    witnessClue,
    protectedId,
    twins,
    starter: pick(players, rng).id,
    clue: settings.clue,
    knowEachOther: settings.knowEachOther,
    timer: effectiveTimer(settings),
    playerIds: players.map((p) => p.id),
  };
}

/** What a single player sees on their secret card. */
export function cardFor(round, id, nameOf = (x) => x) {
  if (!round || !round.roles[id]) return null;
  const role = round.roles[id];
  const cat = `${round.categoryIcon} ${round.categoryName}`;
  const notes = [];

  if (round.mode === 'undercover') {
    const isImp = role === 'imposter';
    return {
      role: 'secret', tone: 'crew', stamp: 'CLASSIFIED',
      title: 'Your secret word', word: isImp ? round.alt : round.word,
      category: cat,
      notes: ['Undercover mode: someone has a slightly different word, and it might be you!', 'Listen for a clue that feels a little off.'],
    };
  }

  if (role === 'imposter') {
    let category = null;
    let hint = null;
    if (round.clue === 'category' || round.clue === 'hint') category = cat;
    if (round.clue === 'hint') hint = round.hint;
    const mole = Object.keys(round.roles).find((x) => round.roles[x] === 'mole');
    if (mole) notes.push(`Your Mole: ${nameOf(mole)}. They know the word and are on your side, but don't know you.`);
    if (round.knowEachOther) {
      const partners = round.imposters.filter((x) => x !== id).map(nameOf);
      if (partners.length) notes.push(`Fellow imposter${partners.length > 1 ? 's' : ''}: ${partners.join(', ')}`);
      else if (round.mode === 'mystery') notes.push("You're working alone this time.");
    }
    notes.push("Blend in. Listen to the others' clues and bluff your way through.");
    return {
      role, tone: 'imposter', stamp: 'IMPOSTER',
      title: "You're the imposter", word: null, category, hint, notes,
    };
  }

  const base = { role, category: cat, word: round.word };
  if (role === 'jester') {
    return {
      ...base, tone: 'jester', stamp: 'JESTER', title: "You're the Jester",
      notes: ['You know the word, but you WANT to be accused.', 'If the group votes for you, you win alone.'],
    };
  }
  if (role === 'detective') {
    if (round.detectiveClue) {
      notes.push(`Lead: one of ${nameOf(round.detectiveClue[0])} or ${nameOf(round.detectiveClue[1])} is an imposter.`);
    }
    notes.push("Use your lead wisely — don't make it obvious you have one.");
    return { ...base, tone: 'detective', stamp: 'DETECTIVE', title: "You're the Detective", notes };
  }
  if (role === 'mole') {
    return {
      ...base, tone: 'imposter', stamp: 'MOLE', title: "You're the Mole",
      notes: ["You know the word, but you're secretly on the imposters' side.", "They know who you are; you don't know who they are. Help them blend in. You win if they escape."],
    };
  }
  if (role === 'witness') {
    if (round.witnessClue) notes.push(`You saw ${nameOf(round.witnessClue)} at the scene. They're definitely NOT an imposter.`);
    notes.push('Careful: being innocent doesn\'t mean they\'re on your side…');
    return { ...base, tone: 'detective', stamp: 'WITNESS', title: "You're the Witness", notes };
  }
  if (role === 'bodyguard') {
    notes.push(`You're secretly protecting ${nameOf(round.protectedId)}.`);
    notes.push('The first time the group accuses them, the accusation is blocked.');
    return { ...base, tone: 'detective', stamp: 'BODYGUARD', title: "You're the Bodyguard", notes };
  }
  if (role === 'twin') {
    const other = (round.twins || []).find((x) => x !== id);
    notes.push(`Your twin is ${nameOf(other)}. You're both crew, so you can trust each other.`);
    return { ...base, tone: 'crew', stamp: 'TWIN', title: "You're a Twin", notes };
  }
  if (role === 'accomplice') {
    const imps = round.imposters.map(nameOf);
    notes.push(`The imposter${imps.length > 1 ? 's are' : ' is'}: ${imps.join(', ')}`);
    notes.push("They don't know you. Help them escape — you win if they do.");
    return { ...base, tone: 'imposter', stamp: 'ACCOMPLICE', title: "You're the Accomplice", notes };
  }
  if (round.mode === 'mystery') notes.push('There could be any number of imposters — even zero.');
  notes.push('Give clues niche enough to clear you, but vague enough not to help the imposter.');
  return { ...base, tone: 'crew', stamp: 'CREW', title: "You're crew", notes };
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

export function outcomeText(outcome, round) {
  const many = round.imposters.length > 1;
  const imp = many ? 'imposters' : 'imposter';
  switch (outcome.reason) {
    case 'jester': return { title: 'Jester wins!', stamp: 'FOOLED', line: 'You accused the Jester — exactly what they wanted.' };
    case 'escaped': return { title: 'Imposters win!', stamp: 'UNSOLVED', line: `Wrong suspect${many ? 's' : ''}. The ${imp} got away with it.` };
    case 'stole': return { title: 'Imposters win!', stamp: 'STOLEN', line: `Caught — but the ${imp} guessed the secret word and stole the win.` };
    case 'caught': return { title: 'Crew wins!', stamp: 'CASE CLOSED', line: `The ${imp} ${many ? 'were' : 'was'} caught and couldn't guess the word.` };
    case 'no-imposters': return { title: 'Crew wins!', stamp: 'CASE CLOSED', line: 'There were no imposters — and you trusted each other. Respect.' };
    case 'framed': return { title: 'Nobody wins', stamp: 'FRAMED', line: 'There were no imposters… you framed an innocent!' };
    default: return { title: 'Case over', stamp: 'CLOSED', line: '' };
  }
}

/** Points gained by each player id. */
export function scoreRound(round, outcome) {
  const pts = {};
  for (const [id, role] of Object.entries(round.roles)) {
    let p = 0;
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
