// Quick sanity tests for the shared game logic: node scripts/test-game.mjs
import assert from 'node:assert/strict';
import {
  createRound, cardFor, resolveAccusation, updateStreaks, validate, normalizeSettings, checkGuess, MODES,
} from '../public/js/shared/game.js';
import { CATEGORIES } from '../public/js/shared/words.js';

const players = ['Ann', 'Ben', 'Cat', 'Dan', 'Eve', 'Fay', 'Gus'].map((name, i) => ({ id: 'p' + i, name }));

// Word bank integrity: complete entries, no duplicate words, hints never contain the word
{
  const seen = new Map();
  for (const c of CATEGORIES) for (const w of c.words) {
    assert.ok(w.word && w.hint && w.alt, `bad entry in ${c.id}: ${JSON.stringify(w)}`);
    const k = w.word.toLowerCase();
    assert.ok(!seen.has(k), `duplicate word ${w.word} in ${seen.get(k)} and ${c.id}`);
    seen.set(k, c.id);
    assert.ok(!w.hint.toLowerCase().includes(k), `hint gives away ${w.word}`);
    assert.notEqual(w.alt.toLowerCase(), k, `undercover word same as word: ${w.word}`);
  }
  console.log(`${CATEGORIES.length} topics, ${seen.size} words`);
}

// Every mode produces valid rounds and cards
for (const m of MODES) {
  const allRoles = { jester: true, detective: true, witness: true, bodyguard: true, twins: true, mole: true, accomplice: true };
  const s = normalizeSettings({ mode: m.id, imposters: 2, roles: m.id === 'classic' ? { jester: true, mole: true, twins: true } : allRoles });
  assert.equal(validate(s, players.length), null, m.id);
  for (let i = 0; i < 200; i++) {
    const r = createRound(players, s, {});
    for (const p of players) assert.ok(cardFor(r, p.id, (x) => x), `${m.id} card`);
    if (m.id !== 'mystery') assert.equal(r.imposters.length, 2, m.id);
    if (m.id === 'blitz') assert.equal(r.timer, 90);
    const imp = r.imposters[0];
    if (imp) {
      const card = cardFor(r, imp);
      if (m.id === 'undercover' || m.id === 'questions') assert.equal(card.word, r.alt);
      else assert.equal(card.word, null);
    }
  }
}

// Every extra role at once (needs a big table), plus the Bodyguard block
{
  const big = Array.from({ length: 12 }, (_, i) => ({ id: 'q' + i, name: 'P' + i }));
  const all = normalizeSettings({ mode: 'classic', imposters: 2, roles: { jester: true, detective: true, witness: true, bodyguard: true, twins: true, mole: true, accomplice: true } });
  assert.equal(validate(all, 12), null);
  assert.ok(validate(all, 6)); // too few players for 2 imposters + 8 role slots
  for (let i = 0; i < 300; i++) {
    const r = createRound(big, all, {});
    const counts = {};
    Object.values(r.roles).forEach((x) => (counts[x] = (counts[x] || 0) + 1));
    for (const k of ['jester', 'detective', 'witness', 'bodyguard', 'mole', 'accomplice']) assert.equal(counts[k], 1, k);
    assert.equal(counts.twin, 2);
    assert.ok(counts.crew >= 1);
    assert.ok(!r.imposters.includes(r.witnessClue));
    for (const p of big) assert.ok(cardFor(r, p.id).notes.length);
    // Imposters are told who the Mole is
    const mole = Object.keys(r.roles).find((k) => r.roles[k] === 'mole');
    assert.ok(cardFor(r, r.imposters[0]).notes.some((n) => n.includes(mole)));
    // Bodyguard blocks the first accusation of the protected player only
    assert.equal(resolveAccusation(r, [r.protectedId]).type, 'blocked');
    assert.notEqual(resolveAccusation(r, [r.protectedId], { blockUsed: true }).type, 'blocked');
  }
}

// Accusation resolution
const s = normalizeSettings({ mode: 'classic', imposters: 1 });
const r = createRound(players, s, {});
const imp = r.imposters[0];
const innocent = players.find((p) => p.id !== imp).id;
assert.equal(resolveAccusation(r, [imp]).type, 'guess');
assert.equal(resolveAccusation(r, [innocent]).type, 'imposters');

// Anti-streak: after 2 in a row, a third time should be rare
let streaks = {};
let triples = 0;
let opportunities = 0;
const s1 = normalizeSettings({ mode: 'classic', imposters: 1 });
const small = players.slice(0, 4);
for (let i = 0; i < 20000; i++) {
  const prevTwo = Object.entries(streaks).find(([, v]) => v >= 2);
  const round = createRound(small, s1, { streaks });
  if (prevTwo) {
    opportunities++;
    const name = small.find((p) => p.id === round.imposters[0]).name.toLowerCase();
    if (name === prevTwo[0]) triples++;
  }
  streaks = updateStreaks(streaks, small, round);
}
const rate = triples / opportunities;
console.log(`3-in-a-row rate with 4 players: ${(rate * 100).toFixed(2)}% (fair would be 25%)`);
assert.ok(rate < 0.03);

// Guess checking
assert.ok(checkGuess('pizza', 'Pizza'));
assert.ok(checkGuess('Ice-cream', 'Ice Cream'));
assert.ok(checkGuess('penguins', 'Penguin'));
assert.ok(checkGuess('Spagetti', 'Spaghetti'));
assert.ok(!checkGuess('burger', 'Pizza'));
assert.ok(!checkGuess('', 'Pizza'));

// Mystery mode allows up to everyone-but-one
{
  const m = normalizeSettings({ mode: 'mystery', imposters: 6 });
  assert.equal(validate(m, 7), null);
  assert.ok(validate(normalizeSettings({ mode: 'classic', imposters: 6 }), 7));
  let max = 0;
  for (let i = 0; i < 500; i++) max = Math.max(max, createRound(players, m, {}).imposters.length);
  assert.equal(max, 6);
}

// Validation
assert.ok(validate(normalizeSettings({ imposters: 2 }), 4));
assert.ok(validate(normalizeSettings({ categories: [] }), 5));
assert.ok(validate(normalizeSettings({}), 2));

// Content levels: family skips mature words, 18+ topics need the Spicy pack
{
  const fam = normalizeSettings({ content: 'family', categories: ['places', 'date'] });
  assert.deepEqual(fam.categories, ['places']);
  const spicy = normalizeSettings({ content: 'spicy', categories: ['places', 'date'] });
  assert.deepEqual(spicy.categories, ['places', 'date']);
  for (let i = 0; i < 400; i++) {
    const r = createRound(players, fam, {});
    assert.notEqual(r.word, 'Casino');
    assert.notEqual(r.word, 'Prison');
  }
}

// Questions mode: catching the imposter wins outright (no word to guess)
{
  const s = normalizeSettings({ mode: 'questions', categories: [] });
  assert.equal(validate(s, 5), null);
  const r = createRound(players, s, {});
  assert.ok(r.word.endsWith('?') || r.word.endsWith('.'));
  assert.notEqual(r.word, r.alt);
  assert.equal(resolveAccusation(r, r.imposters).reason, 'caught-q');
}

// Speaking order never gives the imposter away: every position equally likely
{
  const { drawOrder } = await import('../public/js/shared/game.js');
  const five = players.slice(0, 5);
  const pos = [0, 0, 0, 0, 0];
  for (let i = 0; i < 10000; i++) {
    const r = createRound(five, normalizeSettings({ mode: 'classic' }), {});
    pos[drawOrder(r).indexOf(r.imposters[0])]++;
  }
  for (const c of pos) assert.ok(c > 1700 && c < 2300, `speaking position skewed: ${pos}`);
  console.log(`imposter speaking position (5 players): ${pos.map((c) => (c / 100).toFixed(0) + '%').join(' ')}`);
}

console.log('All game logic tests passed ✔');

// ---------- offline multi-phone codes ----------
const off = await import('../public/js/shared/offline-code.js');
{
  const settings = normalizeSettings({ mode: 'classic', imposters: 2, clue: 'hint', timer: 120, categories: ['food', 'crime', 'music', 'space', 'hobbies'], roles: { jester: true, detective: false, accomplice: true, bodyguard: true } });
  const names = ['Ann', 'Ben', 'Cat, Jr', 'Dan%', 'Eve', 'Fay', 'Gus'];
  const ps = off.offlinePlayers(7, names);
  const { seed, round } = off.chooseSeed(ps, settings, {}, []);
  const code = off.encodeSetup(settings, 7, seed);
  assert.equal(code.length, 18);
  const dec = off.decodeSetup(off.formatSetupCode(code).toLowerCase());
  assert.equal(dec.seed, seed);
  assert.equal(dec.n, 7);
  assert.deepEqual(dec.settings, settings);
  // A guest with no names computes the exact same round
  const guestRound = off.offlineRound(off.offlinePlayers(7, null), dec.settings, dec.seed);
  assert.deepEqual(guestRound.roles, round.roles);
  assert.equal(guestRound.word, round.word);
  assert.equal(guestRound.starter, round.starter);
  // typo detection
  // every possible single-character typo is caught
  const ALPH = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  for (let i = 0; i < code.length; i++) for (const ch of ALPH) {
    if (ch === code[i]) continue;
    assert.throws(() => off.decodeSetup(code.slice(0, i) + ch + code.slice(i + 1)), `typo at ${i}`);
  }
  // round codes
  const rc = off.encodeRound(code, 12345);
  assert.equal(off.decodeRound(code, rc), 12345);
  // The host's code changes every round (new seed); guests keep the first one.
  const laterCode = off.encodeSetup(settings, 7, 999);
  assert.equal(off.decodeRound(code, off.encodeRound(laterCode, 4242)), 4242);
  for (let i = 0; i < 5; i++) for (const ch of ALPH) {
    if (ch === rc[i]) continue;
    assert.throws(() => off.decodeRound(code, rc.slice(0, i) + ch + rc.slice(i + 1)));
  }
  // join url round trip
  const avs = ['🦊', '🧑‍🦰', '🕵️', '👽', '🐙', '🤖', '🦖'];
  const url = off.joinUrl('https://x.dev', code, names, avs);
  const parsed = off.parseJoinHash(new URL(url).hash);
  assert.equal(parsed.code, code);
  assert.deepEqual(parsed.names, names);
  assert.deepEqual(parsed.avatars, avs);
  assert.deepEqual(off.offlinePlayers(7, names, avs).map((p) => p.avatar), avs);
  // anti-streak still applies offline
  let st = { ann: 2 };
  let annCount = 0;
  const s1 = normalizeSettings({ mode: 'classic', imposters: 1 });
  const four = off.offlinePlayers(4, ['Ann', 'Ben', 'Cat', 'Dan']);
  for (let i = 0; i < 2000; i++) {
    const r2 = off.chooseSeed(four, s1, st, []).round;
    if (r2.imposters[0] === 'p0') annCount++;
  }
  console.log(`offline: player on a 2-streak picked ${(annCount / 20).toFixed(1)}% of the time`);
  assert.ok(annCount / 2000 < 0.04);
}
// New settings survive the offline code: Questions mode, spicy content, every topic
{
  const ps = off.offlinePlayers(5, null);
  for (const [mode, content] of [['questions', 'spicy'], ['draw', 'family'], ['undercover', 'spicy']]) {
    const settings = normalizeSettings({ mode, content, categories: CATEGORIES.map((c) => c.id) });
    const { seed, round } = off.chooseSeed(ps, settings, {}, []);
    const dec = off.decodeSetup(off.encodeSetup(settings, 5, seed));
    assert.deepEqual(dec.settings.categories, settings.categories, mode);
    assert.equal(dec.settings.content, content);
    assert.equal(dec.settings.mode, mode);
    const again = off.offlineRound(off.offlinePlayers(5, null), dec.settings, dec.seed);
    assert.equal(again.word, round.word);
    assert.equal(again.alt, round.alt);
  }
}
// Spanish and French: same topics, own words, survive the offline code, cards translate
{
  const { categoriesFor, questionPool } = await import('../public/js/shared/bank.js');
  const { makeT, translateText } = await import('../public/js/shared/i18n.js');
  for (const lang of ['es', 'fr']) {
    const cats = categoriesFor(lang);
    const seen = new Set();
    for (const c of cats) {
      assert.ok(c.words.length >= 16, `${lang}/${c.id} has only ${c.words.length} words`);
      for (const w of c.words) {
        const k = w.word.toLowerCase();
        assert.ok(w.word && w.hint && w.alt, `${lang}: bad entry ${JSON.stringify(w)}`);
        assert.ok(!seen.has(k), `${lang}: duplicate word ${w.word}`);
        seen.add(k);
        assert.notEqual(w.alt.toLowerCase(), k, `${lang}: undercover word same as word: ${w.word}`);
      }
    }
    assert.ok(questionPool(lang, 'standard').length >= 30);
    const ps = off.offlinePlayers(5, null);
    for (const mode of ['classic', 'questions', 'undercover']) {
      const settings = normalizeSettings({ mode, lang, categories: CATEGORIES.map((c) => c.id).slice(0, 24) });
      assert.equal(settings.lang, lang);
      const { seed, round } = off.chooseSeed(ps, settings, {}, []);
      const pool = mode === 'questions' ? questionPool(lang, 'standard').map((q) => q.q) : cats.flatMap((c) => c.words.map((w) => w.word));
      assert.ok(pool.includes(round.word), `${lang}/${mode}: ${round.word} is not from the ${lang} list`);
      const dec = off.decodeSetup(off.encodeSetup(settings, 5, seed));
      assert.equal(dec.settings.lang, lang);
      assert.equal(off.offlineRound(off.offlinePlayers(5, null), dec.settings, dec.seed).word, round.word);
      const t = makeT(lang);
      const card = cardFor(round, round.imposters[0], (x) => x, t);
      assert.notEqual(card.title, cardFor(round, round.imposters[0], (x) => x).title, `${lang} card title not translated`);
    }
    assert.ok(translateText('🔍 Guess imposter', lang).startsWith('🔍 '));
    assert.equal(translateText('Alex', lang), null);
  }
  console.log('Spanish & French words, questions and translations ✔');
}
console.log('Offline code tests passed ✔');
