// Community word packs: limits, cleaning and the word filter. Shared by the
// browser (checks before sending) and the server (the real check).

export const PACK_LIMITS = { nameMin: 3, nameMax: 24, wordMax: 24, hintMax: 30, minWords: 6, maxWords: 300, addPerCall: 60 };
export const PACK_RATINGS = ['family', 'standard', 'adult'];
export const PACK_ICONS = [
  '🎲', '🎮', '🎬', '📺', '🎵', '🎤', '📚', '🏫', '⚽', '🏀', '🏈', '🎾', '🏎️', '🚀', '🌍', '🏝️',
  '🍕', '🍔', '🍩', '🍿', '🐶', '🐱', '🦄', '🐉', '🦖', '🌈', '⭐', '🔥', '💎', '👑', '🎃', '🎄',
  '🧙', '🦸', '🤖', '👽', '👻', '💼', '🏠', '❤️', '😂', '🤫', '🧪', '🎨', '📱', '🕹️', '🛸', '🏰',
];

// Encoded (ROT13) so the repository doesn't spell these out. Decoded once at load.
const ENC = {"severeSub": ["avttre", "avttn", "snttbg", "jrgonpx", "enturnq", "gbjryurnq", "crqbcuvyr", "cnrqbcuvyr", "crqbsvyb", "crqbcuvy", "zbyrfg", "uragnv", "oybjwbo", "unaqwbo", "qvyqb", "uvgyre", "artengn", "obhtabhyr", "lbhcva", "xvyylbhefrys"], "severeTok": ["avttnf", "avtt", "puvax", "puvaxf", "fcvp", "fcvpf", "xvxr", "xvxrf", "tbbx", "tbbxf", "pbba", "pbbaf", "snt", "sntf", "qlxr", "qlxrf", "genaal", "genaavrf", "ergneq", "ergneqf", "ergneqrq", "cnxv", "cnxvf", "encr", "encrq", "encvat", "encvfg", "encvfgf", "crqb", "crqbf", "cnrqb", "cbea", "cbeab", "phz", "phag", "phagf", "gjng", "anmv", "anmvf", "urvy", "xxx", "xlf", "znevpba", "znevpn", "fhqnpn", "ivbyne", "ivbynpvba", "ivby", "ivbyre", "crqr", "crqrf", "arter", "arterf", "fnybcr", "raphyr", "raphyre", "chgr", "chgrf", "chgn", "chgnf", "chgb", "chgbf"], "rudeSub": ["shpx", "zbgureshpxre", "fuvg", "ovgpu", "nffubyr", "jnaxre", "tvyvcbyynf", "craqrwb", "pbaaneq", "pbaanffr", "chgnva", "oenayrhe"], "rudeTok": ["nff", "nefr", "onfgneq", "onfgneqf", "obyybpxf", "jnax", "cvff", "cvffrq", "penc", "fyhg", "fyhgf", "juber", "juberf", "obbof", "obbo", "gvgf", "gvggl", "cravf", "intvan", "frk", "frkl", "ubeal", "betnfz", "pbaqbz", "pbaqbzf", "fgevccre", "fgevccref", "pbpnvar", "zrgu", "pbpx", "pbpxf", "qvpx", "qvpxf", "chffl", "nany", "ahqr", "ahqrf", "anxrq", "zvreqn", "wbqre", "sbyyne", "pnoeba", "phyb", "grgnf", "cbyyn", "iretn", "mbeen", "puvatne", "puvatnqn", "zreqr", "avdhr", "avdhre", "phy", "sbhger", "puvnffr", "qnza"]};
const rot = (s) => s.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 97 + 13) % 26) + 97));
const L = Object.fromEntries(Object.entries(ENC).map(([k, v]) => [k, v.map(rot)]));
const SET = { severe: new Set(L.severeTok), rude: new Set(L.rudeTok) };

const LEET = { 0: 'o', 1: 'i', '!': 'i', 3: 'e', 4: 'a', '@': 'a', 5: 's', $: 's', 7: 't', '+': 't' };
const plain = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const normalize = (s) => plain(s).replace(/[013457@!$+]/g, (c) => LEET[c] || c);
const collapse = (s) => s.replace(/(.)\1{2,}/g, '$1'); // "shiiit" → "shit", but "shiitake" stays

/** 'severe' | 'rude' | null for a piece of text. */
export function badness(text) {
  const n = normalize(text);
  const tokens = n.split(/[^a-z]+/).filter(Boolean);
  const squashed = tokens.join('');
  const hit = (set, list) => tokens.some((t) => set.has(t) || (t.length >= 4 && set.has(collapse(t))))
    || list.some((w) => squashed.includes(w) || collapse(squashed).includes(collapse(w)));
  if (hit(SET.severe, L.severeSub)) return 'severe';
  if (hit(SET.rude, L.rudeSub)) return 'rude';
  return null;
}

const LINKY = /(https?:|www\.|\.(com|net|org|io|gg|ly|me|co|xyz)\b|@[a-z0-9_]{3,}|\d{6,})/i;

/** Plain one-line text: no control characters, single spaces, trimmed, capped. */
export function cleanText(s, max) {
  return String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Error message for text that can't go in a pack with this rating, or null. */
export function checkText(text, rating = 'standard') {
  if (LINKY.test(text)) return 'No links, emails or phone numbers.';
  const b = badness(text);
  if (b === 'severe') return 'That word isn\'t allowed.';
  if (b === 'rude' && rating !== 'adult') return 'That word is only allowed in 18+ packs.';
  return null;
}

/** Comparing words: "Ice-cream" and "ice cream" are the same word. */
export function wordKey(w) {
  return plain(w).replace(/[^a-z0-9\u0400-\uffff]/g, '');
}

/** Lines of "Word" or "Word | hint" → [{ word, hint }]. Also accepts commas when there is only one line. */
export function parseWordLines(text) {
  let lines = String(text || '').split(/\r?\n/);
  if (lines.length === 1 && lines[0].includes(',') && !lines[0].includes('|')) lines = lines[0].split(',');
  const out = [];
  const seen = new Set();
  for (const line of lines) {
    const [w, h] = line.split('|');
    const word = cleanText(w, PACK_LIMITS.wordMax);
    const k = wordKey(word);
    if (!word || !k || seen.has(k)) continue;
    seen.add(k);
    out.push({ word, hint: cleanText(h, PACK_LIMITS.hintMax) || null });
  }
  return out;
}

/** Checks each word: returns { ok: [{word, hint}], bad: [{ word, why }] }. */
export function screenWords(words, rating) {
  const ok = [];
  const bad = [];
  for (const w of words) {
    const why = checkText(w.word, rating) || (w.hint ? checkText(w.hint, rating) : null);
    if (why) bad.push({ word: w.word, why }); else ok.push(w);
  }
  return { ok, bad };
}

export function checkPackMeta({ name, icon, rating, lang }, langs = ['en', 'es', 'fr']) {
  const nm = cleanText(name, PACK_LIMITS.nameMax);
  if (nm.length < PACK_LIMITS.nameMin) return { error: `Give the pack a name (at least ${PACK_LIMITS.nameMin} letters).` };
  if (!PACK_RATINGS.includes(rating)) return { error: 'Pick who the pack is for.' };
  const why = checkText(nm, rating);
  if (why) return { error: why };
  return { name: nm, icon: PACK_ICONS.includes(icon) ? icon : PACK_ICONS[0], rating, lang: langs.includes(lang) ? lang : 'en' };
}

/** A pack as a game topic. */
export function packToCategory(p) {
  return {
    id: 'pack:' + p.id,
    name: p.name,
    icon: p.icon,
    adult: p.rating === 'adult',
    family: p.rating === 'family',
    community: true,
    words: (p.words || []).map((w) => ({ word: w.word, hint: w.hint || null, alt: null, mature: false })),
  };
}
