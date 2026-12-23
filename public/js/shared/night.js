// Game night: a set number of rounds that rotate through modes, with fun
// awards at the end. Shared by pass & play (keys = player names) and online
// rooms (keys = player ids).
import { MODE_MAP, maxImposters, validate, shuffle, scoreRound, teamOf } from './game.js';

const IMP_SIDE = new Set(['imposter', 'mole', 'accomplice']);

/** Builds the list of modes for the whole night. */
export function newNight(cfg, rng) {
  const modes = cfg.modes.filter((m) => MODE_MAP[m]);
  const order = [];
  // Every chosen mode once before any repeats, shuffled per "deck" if asked.
  while (order.length < cfg.rounds) {
    const deck = cfg.shuffle ? shuffle(modes, rng) : modes.slice();
    // Avoid the same mode twice in a row across decks.
    if (order.length && deck.length > 1 && deck[0] === order[order.length - 1]) deck.push(deck.shift());
    order.push(...deck);
  }
  return { rounds: cfg.rounds, order: order.slice(0, cfg.rounds), idx: 0, stats: {}, history: [], done: false };
}

export function nightMode(night) { return night.order[Math.min(night.idx, night.order.length - 1)]; }

/** Settings for one mode of the night (imposters clamped to what the mode allows). */
export function nightSettings(settings, mode, n) {
  return { ...settings, mode, imposters: Math.min(settings.imposters, maxImposters(Math.max(n, 3), mode)) };
}

/** Error for the first mode in the playlist that can't be played, or null. */
export function nightError(settings, n) {
  for (const mode of settings.night.modes) {
    const err = validate(nightSettings(settings, mode, n), n);
    if (err) return `${MODE_MAP[mode].icon} ${MODE_MAP[mode].name}: ${err}`;
  }
  return null;
}

const blank = () => ({
  played: 0, wins: 0, impRounds: 0, impWins: 0, caught: 0, stole: 0, crewWins: 0, suspicion: 0,
  rightVotes: 0, wrongVotes: 0, jester: 0, teamPts: 0, teamGuess: 0, first: 0,
});

/**
 * Adds one finished round to the night.
 * keyOf: round player id -> stats key. votes: { voterId: [targetIds] } or null.
 */
export function recordRound(night, { round, outcome, accused = [], votes = null, guess = null, keyOf = (x) => x }) {
  const pts = scoreRound(round, outcome);
  const st = (id) => {
    const k = keyOf(id);
    const cur = night.stats[k];
    // Fill in any missing counters once (e.g. a night saved before a new stat existed).
    if (!cur || Object.keys(blank()).some((f) => !(f in cur))) night.stats[k] = { ...blank(), ...cur };
    return night.stats[k];
  };
  const imps = new Set(round.imposters);
  for (const id of round.playerIds) {
    if (!(id in round.roles)) continue;
    const s = st(id);
    const role = round.roles[id];
    s.played += 1;
    if (pts[id] > 0) s.wins += 1;
    if (round.starter === id) s.first += 1;
    if (round.mode === 'teams') {
      const r = outcome.score && outcome.score.per[id];
      if (r) { s.teamPts += r.points; if (r.guessRight) s.teamGuess += 1; }
      continue;
    }
    if (imps.has(id)) {
      s.impRounds += 1;
      if (outcome.type === 'imposters') s.impWins += 1;
      if (accused.includes(id)) s.caught += 1;
      if (outcome.reason === 'stole' && (!guess || !guess.by || guess.by === id)) s.stole += 1;
    } else {
      if (outcome.type === 'crew' && !IMP_SIDE.has(role)) s.crewWins += 1;
      if (accused.includes(id)) s.suspicion += 2;
    }
    if (role === 'jester' && outcome.type === 'jester') s.jester += 1;
  }
  if (votes) {
    for (const [voter, targets] of Object.entries(votes)) {
      for (const tgt of targets || []) {
        if (!(tgt in round.roles)) continue;
        if (imps.has(tgt)) st(voter).rightVotes += 1;
        else { st(voter).wrongVotes += 1; st(tgt).suspicion += 1; }
      }
    }
  }
  const side = outcome.type === 'teams' ? 'teams' : outcome.type;
  night.history.push({ mode: round.mode, word: round.word, side, winner: outcome.winner || null });
  night.idx += 1;
  if (night.idx >= night.rounds) night.done = true;
  return night;
}

// Award list: [key, icon, title, line, value(stats), tie-breakers?]. Order = how they're shown.
const AWARDS = [
  // Crew win together, so lots of players tie on wins: settle it by imposter wins,
  // then votes for the real imposter, then words guessed.
  ['mvp', '🏆', 'Night MVP', 'On the winning side the most', (s) => s.wins, [(s) => s.impWins, (s) => s.rightVotes, (s) => s.stole + s.teamGuess]],
  ['disguise', '🎭', 'Master of Disguise', 'Won the most games as the imposter', (s) => s.impWins],
  ['sherlock', '🔎', 'Sherlock', 'Voted for the real imposter the most', (s) => s.rightVotes],
  ['mind', '🧠', 'Mind Reader', 'Guessed the secret word the most', (s) => s.stole + s.teamGuess],
  ['team', '🤝', 'Best Teammate', 'Found their teammates best in Rival Teams', (s) => s.teamPts],
  ['sus', '😬', 'Most Suspicious', 'Innocent, but everyone kept pointing at them', (s) => s.suspicion],
  ['caught', '🪤', 'Butterfingers', 'Caught red-handed the most', (s) => s.caught],
  ['fooled', '🤡', 'Easily Fooled', 'Voted for innocent people the most', (s) => s.wrongVotes],
  ['chaos', '🃏', 'Agent of Chaos', 'Won as the Jester', (s) => s.jester],
];

/**
 * Awards for the end of the night. players: [{ key, name, avatar }].
 * Returns [{ key, icon, title, line, winners: [player], value }].
 */
export function nightAwards(night, players) {
  const out = [];
  const got = new Set();
  const stat = (p) => ({ ...blank(), ...night.stats[p.key] });
  const limit = Math.max(2, Math.floor(players.length / 2));
  for (const [key, icon, title, line, val, ties = []] of AWARDS) {
    const vals = players.map((p) => ({ p, v: val(stat(p)) }));
    const max = Math.max(0, ...vals.map((x) => x.v));
    if (max <= 0) continue;
    let winners = vals.filter((x) => x.v === max).map((x) => x.p);
    for (const tie of ties) {
      if (winners.length <= 1) break;
      const best = Math.max(...winners.map((p) => tie(stat(p))));
      winners = winners.filter((p) => tie(stat(p)) === best);
    }
    if (winners.length > limit) continue;
    winners.forEach((p) => got.add(p.key));
    out.push({ key, icon, title, line, winners, value: max });
  }
  // Everyone goes home with something.
  for (const p of players) {
    if (got.has(p.key)) continue;
    const s = stat(p);
    const a = s.suspicion === 0 && s.played
      ? ['ice', '🧊', 'Ice Cold', 'Never suspected, not even once']
      : s.impRounds === 0 && s.played >= 3
        ? ['angel', '😇', 'Squeaky Clean', 'Never the imposter all night']
        : ['sport', '🎖️', 'Good Sport', 'Played every case like a pro'];
    const same = out.find((x) => x.key === a[0]);
    if (same) same.winners.push(p);
    else out.push({ key: a[0], icon: a[1], title: a[2], line: a[3], winners: [p], value: 0 });
  }
  return out;
}

/** Who won each round, for the recap strip: crew, imposters, jester, teams, nobody. */
export function sideIcon(side) {
  return { crew: '🕵️', imposters: '🦹', jester: '🃏', teams: '⚔️', nobody: '🤷' }[side] || '❔';
}

export { teamOf };
