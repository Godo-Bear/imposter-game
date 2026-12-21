// Quick sanity tests for the shared game logic: node scripts/test-game.mjs
import assert from 'node:assert/strict';
import {
  createRound, cardFor, resolveAccusation, updateStreaks, validate, normalizeSettings, checkGuess, MODES,
} from '../public/js/shared/game.js';
import { CATEGORIES } from '../public/js/shared/words.js';

const players = ['Ann', 'Ben', 'Cat', 'Dan', 'Eve', 'Fay', 'Gus'].map((name, i) => ({ id: 'p' + i, name }));

// Word bank integrity
for (const c of CATEGORIES) for (const w of c.words) assert.ok(w.word && w.hint && w.alt, `bad entry in ${c.id}: ${JSON.stringify(w)}`);

// Every mode produces valid rounds and cards
for (const m of MODES) {
  const s = normalizeSettings({ mode: m.id, imposters: 2, roles: { jester: true, detective: true, accomplice: true } });
  assert.equal(validate(s, players.length), null, m.id);
  for (let i = 0; i < 200; i++) {
    const r = createRound(players, s, {});
    for (const p of players) assert.ok(cardFor(r, p.id, (x) => x), `${m.id} card`);
    if (m.id !== 'mystery') assert.equal(r.imposters.length, 2, m.id);
    if (m.id === 'blitz') assert.equal(r.timer, 90);
    const imp = r.imposters[0];
    if (imp) {
      const card = cardFor(r, imp);
      if (m.id === 'undercover') assert.equal(card.word, r.alt);
      else assert.equal(card.word, null);
    }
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

// Validation
assert.ok(validate(normalizeSettings({ imposters: 2 }), 4));
assert.ok(validate(normalizeSettings({ categories: [] }), 5));
assert.ok(validate(normalizeSettings({}), 2));

console.log('All game logic tests passed ✔');
