// Offline multi-phone mode.
// Every phone runs the same deterministic round from a shared seed, so no
// server or internet is needed. The host's phone shows a game code (and QR);
// each player enters it on their own phone and opens only their own card.
import { MODES, EXTRA_ROLES, CONTENT_LEVELS, normalizeSettings, createRound, seededRng, streakKey, randInt, cleanAvatar } from './game.js';
import { CATEGORY_IDS, LANGS, allBanks } from './bank.js';

const ALPH = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32 (no I, L, O, U)
const TIMERS = [0, 60, 120, 180, 300, 90];
const CLUES = ['none', 'category', 'hint'];
const CAT_BITS = 32; // room for up to 32 topics
const CAT_IDS = CATEGORY_IDS.slice(0, CAT_BITS);
const SEED_BITS = 16;

function fnv(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

// Changes whenever the word bank changes, so phones on different app
// versions are detected instead of silently showing different words.
const { WORDS, QUESTIONS } = allBanks();
const BANK_FP = fnv([
  MODES.map((m) => m.id).join(','),
  EXTRA_ROLES.map((r) => r.id).join(','),
  ...Object.entries(WORDS).flatMap(([lang, cats]) => cats.map((c) => lang + c.id + ':' + c.words.map((w) => (w.mature ? '!' : '') + w.word).join(','))),
  ...Object.entries(QUESTIONS).map(([lang, q]) => lang + q.std.join(',') + q.adult.join(',')),
].join('|')) & 15;
const ROLE_BITS = 7;

function pack(fields) {
  let v = 0n;
  for (const [val, bits] of fields) v = (v << BigInt(bits)) | BigInt(val);
  return v;
}
function unpack(v, sizes) {
  const out = [];
  for (let i = sizes.length - 1; i >= 0; i--) {
    out[i] = Number(v & ((1n << BigInt(sizes[i])) - 1n));
    v >>= BigInt(sizes[i]);
  }
  return out;
}
function toB32(v, len) {
  let s = '';
  for (let i = 0; i < len; i++) { s = ALPH[Number(v & 31n)] + s; v >>= 5n; }
  return s;
}
function fromB32(str) {
  let v = 0n;
  for (const ch of str) {
    const i = ALPH.indexOf(ch);
    if (i < 0) throw new Error(`"${ch}" isn't a valid code character.`);
    v = (v << 5n) | BigInt(i);
  }
  return v;
}
// Check character: weighted sum of the symbols mod 32 with odd weights.
// Any single mistyped character always changes it; so do most swaps.
function checkChar(chars, salt = 0) {
  let sum = salt;
  for (let i = 0; i < chars.length; i++) sum += (2 * i + 1) * ALPH.indexOf(chars[i]);
  return ALPH[((sum % 32) + 32) % 32];
}

export function cleanCode(s) {
  return String(s || '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');
}

const SETUP_LEN = 18; // 85 bits (82 used) + 1 check character
// fingerprint, mode, imposters, clue, know, roles, timer, cats, players, content, lang, seed
const SIZES = [4, 3, 4, 2, 1, ROLE_BITS, 3, CAT_BITS, 5, 2, 2, SEED_BITS];
const DATA_BITS = (SETUP_LEN - 1) * 5;
if (CATEGORY_IDS.length > CAT_BITS) throw new Error('Too many topics for offline codes: raise CAT_BITS');
if (SIZES.reduce((a, b) => a + b, 0) > DATA_BITS) throw new Error('Offline code fields overflow');

export function formatSetupCode(c) { return (c.match(/.{1,6}/g) || []).join('-'); }

export function encodeSetup(settings, n, seed) {
  const s = normalizeSettings(settings);
  const timerIdx = s.mode === 'blitz' ? 5 : Math.max(0, TIMERS.indexOf(s.timer));
  const catMask = CAT_IDS.reduce((m, id, i) => (s.categories.includes(id) ? m + 2 ** i : m), 0);
  const roles = EXTRA_ROLES.reduce((m, r, i) => (s.roles[r.id] ? m | (1 << i) : m), 0);
  const body = pack([
    [BANK_FP, 4], [MODES.findIndex((m) => m.id === s.mode), 3], [s.imposters, 4], [CLUES.indexOf(s.clue), 2],
    [s.knowEachOther ? 1 : 0, 1], [roles, ROLE_BITS], [timerIdx, 3], [catMask, CAT_BITS], [n, 5],
    [CONTENT_LEVELS.indexOf(s.content), 2], [Math.max(0, LANGS.findIndex((l) => l.id === s.lang)), 2], [seed, SEED_BITS],
  ]);
  const data = toB32(body, SETUP_LEN - 1);
  return data + checkChar(data);
}

export function decodeSetup(code) {
  const c = cleanCode(code);
  if (c.length !== SETUP_LEN) throw new Error(`Game codes are ${SETUP_LEN} characters.`);
  if (checkChar(c.slice(0, -1)) !== c.slice(-1)) throw new Error('That code has a typo. Check it and try again.');
  const body = fromB32(c) >> 5n;
  const [fp, modeIdx, imposters, clueIdx, know, roles, timerIdx, catMask, n, contentIdx, langIdx, seed] = unpack(body, SIZES);
  if (fp !== BANK_FP) throw new Error("This phone has a different version of the app. Open it once with internet to update, on both phones.");
  if (!MODES[modeIdx] || n < 3 || n > 20) throw new Error("That code doesn't look right.");
  const settings = normalizeSettings({
    mode: MODES[modeIdx].id,
    imposters,
    clue: CLUES[clueIdx] || 'category',
    knowEachOther: !!know,
    roles: Object.fromEntries(EXTRA_ROLES.map((r, i) => [r.id, !!(roles & (1 << i))])),
    timer: TIMERS[timerIdx] || 0,
    categories: CAT_IDS.filter((_, i) => Math.floor(catMask / 2 ** i) % 2 === 1),
    content: CONTENT_LEVELS[contentIdx] || 'standard',
    lang: (LANGS[langIdx] || LANGS[0]).id,
  });
  return { code: c, settings, n, seed };
}

// Identifies the game's settings regardless of which round's code you hold.
function gameKey(setupCode) {
  return (fromB32(cleanCode(setupCode)) >> BigInt(5 + SEED_BITS)).toString(36);
}

// Short code for later rounds: 20-bit seed + 5 check bits tied to the game.
export function encodeRound(setupCode, seed) {
  const data = toB32(BigInt(seed), 4);
  return data + checkChar(data, fnv(gameKey(setupCode)) & 31);
}
export function decodeRound(setupCode, roundCode) {
  const c = cleanCode(roundCode);
  if (c.length !== 5) throw new Error('Round codes are 5 characters.');
  if (checkChar(c.slice(0, 4), fnv(gameKey(setupCode)) & 31) !== c[4]) {
    throw new Error("That round code has a typo, or it's from a different game. Check it with the host.");
  }
  return Number(fromB32(c.slice(0, 4)));
}

export function offlinePlayers(n, names, avatars) {
  return Array.from({ length: n }, (_, i) => ({
    id: 'p' + i,
    name: (names && names[i]) || `Seat ${i + 1}`,
    avatar: cleanAvatar(avatars && avatars[i], i),
  }));
}

/** The round every phone computes from the same seed. Names don't affect it. */
export function offlineRound(players, settings, seed) {
  return createRound(players, settings, { rng: seededRng(Math.imul(seed + 1, 0x9E3779B1)) });
}

/**
 * Host only: pick a seed whose round respects anti-streak and avoids
 * recently used words (rejection sampling, so the round stays deterministic).
 */
export function chooseSeed(players, settings, streaks = {}, recent = []) {
  let best = null;
  for (let tries = 0; tries < 400; tries++) {
    const seed = randInt(2 ** SEED_BITS);
    const round = offlineRound(players, settings, seed);
    let p = 1;
    for (const id of round.imposters) {
      const name = players.find((x) => x.id === id).name;
      const st = streaks[streakKey(name)] || 0;
      p *= st >= 2 ? 0.04 : st === 1 ? 0.6 : 1;
    }
    if (recent.includes(round.word)) p *= 0.05;
    if (!best || p > best.p) best = { seed, round, p };
    if (Math.random() < p) return { seed, round };
  }
  return { seed: best.seed, round: best.round };
}

export function joinUrl(origin, setupCode, names, avatars) {
  let url = `${origin}/#off=${setupCode}&n=${names.map((n) => encodeURIComponent(n)).join(',')}`;
  if (avatars) url += `&a=${avatars.map((a) => encodeURIComponent(a)).join(',')}`;
  return url;
}
export function parseJoinHash(hash) {
  const parts = Object.fromEntries(String(hash || '').replace(/^#/, '').split('&').map((kv) => {
    const j = kv.indexOf('=');
    return j < 0 ? [kv, ''] : [kv.slice(0, j), kv.slice(j + 1)];
  }));
  if (!parts.off) return null;
  const dec = (x) => { try { return decodeURIComponent(x); } catch { return x; } };
  const names = parts.n ? parts.n.split(',').map((x) => dec(x).slice(0, 16)) : null;
  const avatars = parts.a ? parts.a.split(',').map(dec) : null;
  return { code: dec(parts.off), names, avatars };
}
