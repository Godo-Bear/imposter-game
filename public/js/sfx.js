// Sound effects, synthesised with the Web Audio API: no audio files, so they
// work offline and add nothing to download.
//
// IMPORTANT: the reveal sound/vibration is identical for every role, so
// nobody can tell who the imposter is by listening or feeling the buzz.

let ctx = null;
let master = null;
let soundOn = localStorage.getItem('sus.sound') !== 'false';
let vibeOn = localStorage.getItem('sus.vibe') !== 'false';
let musicOn = localStorage.getItem('sus.music') !== 'false';

export function soundEnabled() { return soundOn; }
export function vibeEnabled() { return vibeOn; }
export function canVibrate() { return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'; }
export function setSound(on) { soundOn = on; localStorage.setItem('sus.sound', on); if (on) { unlock(); play.tap(); } }
export function setVibe(on) { vibeOn = on; localStorage.setItem('sus.vibe', on); if (on) vibrate([30, 40, 30]); }

export function vibrate(pattern) {
  if (!vibeOn || !canVibrate()) return;
  try { navigator.vibrate(pattern); } catch { /* not allowed */ }
}

/** Browsers only allow audio after a user gesture: call on every tap. */
export function unlock() {
  if (!soundOn && !musicOn) return;
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.55;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
  } catch { /* audio unavailable */ }
}

function ready() {
  if (!soundOn) return false;
  unlock();
  return !!ctx && ctx.state !== 'closed';
}

function tone({ freq = 440, to = null, type = 'sine', dur = 0.15, vol = 0.3, delay = 0, attack = 0.005 }) {
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

let noiseBuf = null;
function noise({ dur = 0.2, vol = 0.2, freq = 1200, to = null, q = 1, filter = 'bandpass', delay = 0 }) {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = filter;
  f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t);
  src.stop(t + dur + 0.05);
}

const S = {
  // UI tick for ordinary buttons
  tap() { tone({ freq: 1100, type: 'triangle', dur: 0.04, vol: 0.12 }); },
  // Folder flips open: paper swish + soft two-note chime. Same for every role.
  reveal() {
    noise({ dur: 0.28, vol: 0.22, freq: 700, to: 3200, q: 0.8 });
    tone({ freq: 523, type: 'sine', dur: 0.25, vol: 0.16, delay: 0.12 });
    tone({ freq: 784, type: 'sine', dur: 0.35, vol: 0.14, delay: 0.2 });
  },
  // Folder closes
  hide() { noise({ dur: 0.16, vol: 0.12, freq: 2500, to: 600, q: 0.8 }); },
  // Pass the phone on
  next() {
    noise({ dur: 0.22, vol: 0.12, freq: 400, to: 1800, q: 0.6 });
    tone({ freq: 660, to: 880, type: 'triangle', dur: 0.12, vol: 0.08, delay: 0.08 });
  },
  // Rubber stamp (marking a suspect, accusing)
  stamp() {
    tone({ freq: 140, to: 55, type: 'sine', dur: 0.18, vol: 0.5 });
    noise({ dur: 0.08, vol: 0.25, freq: 600, filter: 'lowpass' });
  },
  unstamp() { tone({ freq: 500, to: 300, type: 'triangle', dur: 0.08, vol: 0.1 }); },
  // Investigation begins: low, suspenseful chord
  begin() {
    [196, 233, 294].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 1.1, vol: 0.12, delay: i * 0.06, attack: 0.04 }));
    tone({ freq: 98, type: 'sine', dur: 1.2, vol: 0.2, attack: 0.03 });
  },
  // Timer: last 10 seconds
  tick() { tone({ freq: 1400, type: 'square', dur: 0.03, vol: 0.06 }); },
  timeUp() {
    tone({ freq: 220, type: 'sawtooth', dur: 0.28, vol: 0.18 });
    tone({ freq: 220, type: 'sawtooth', dur: 0.45, vol: 0.18, delay: 0.35 });
  },
  // Imposter caught (before their last guess)
  caught() {
    S.stamp();
    [392, 523].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.25, vol: 0.16, delay: 0.2 + i * 0.12 }));
  },
  // Crew wins
  win() {
    [523, 659, 784, 1047].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: i === 3 ? 0.6 : 0.18, vol: 0.2, delay: i * 0.12 }));
    tone({ freq: 1568, type: 'sine', dur: 0.5, vol: 0.06, delay: 0.5 });
  },
  // Imposters win
  lose() {
    [392, 370, 349, 262].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: i === 3 ? 0.8 : 0.28, vol: 0.2, delay: i * 0.3 }));
  },
  // Jester wins: silly wobble
  jester() {
    [0, 1, 2, 3, 4].forEach((i) => tone({ freq: i % 2 ? 880 : 660, to: i % 2 ? 660 : 880, type: 'square', dur: 0.12, vol: 0.07, delay: i * 0.11 }));
  },
  // Bodyguard blocks the accusation: metallic clang
  blocked() {
    tone({ freq: 880, type: 'square', dur: 0.6, vol: 0.09 });
    tone({ freq: 1320, type: 'square', dur: 0.45, vol: 0.06 });
    tone({ freq: 2093, type: 'sine', dur: 0.8, vol: 0.05 });
    noise({ dur: 0.12, vol: 0.2, freq: 4000, q: 2 });
  },
  // Someone joined / ready
  pop() { tone({ freq: 600, to: 1200, type: 'sine', dur: 0.1, vol: 0.12 }); },
};

export const play = new Proxy(S, {
  get(target, key) {
    return () => {
      if (!ready() || !target[key]) return;
      try { target[key](); } catch { /* ignore */ }
    };
  },
});


// ---------------------------------------------------------------------------
// Background music for the discussion: a generative noir-jazz loop
// (walking bass, soft jazz chords, brushed hi-hat, the odd vibraphone note).
// D minor, ~88 bpm, swung. Built in code so it works offline.

export function musicEnabled() { return musicOn; }

const midi = (n) => 440 * 2 ** ((n - 69) / 12);
const BPM = 88;
const BEAT = 60 / BPM;
// 4-bar progression: Dm9 | Bbmaj7 | Gm7 | A7(b9)
const BARS = [
  { bass: [38, 41, 45, 35], chord: [53, 57, 60, 64] },
  { bass: [34, 38, 41, 32], chord: [53, 57, 62] },
  { bass: [31, 34, 38, 32], chord: [53, 58, 62] },
  { bass: [33, 37, 40, 39], chord: [55, 58, 61, 64] },
];
const MELODY = [74, 77, 79, 80, 81, 84, 86]; // D minor blues, up high

let musicGain = null;
let musicTimer = null;
let nextBeatTime = 0;
let beatIndex = 0;
let musicPlaying = false;

function mNote(freq, t, { type = 'sine', dur = 0.4, vol = 0.2, attack = 0.01, cutoff = 2000 }) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = cutoff;
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(f).connect(g).connect(musicGain);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function mBrush(t, vol) {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = 'highpass';
  f.frequency.value = 6500;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
  src.connect(f).connect(g).connect(musicGain);
  src.start(t, Math.random() * 0.5);
  src.stop(t + 0.12);
}

function scheduleBeat(i, t) {
  const bar = BARS[Math.floor(i / 4) % BARS.length];
  const beat = i % 4;
  const swing = BEAT * (2 / 3); // the swung "and"
  // Walking bass: plucky triangle with a sine sub
  const b = midi(bar.bass[beat]);
  mNote(b, t, { type: 'triangle', dur: BEAT * 0.9, vol: 0.32, cutoff: 700 });
  mNote(b, t, { type: 'sine', dur: BEAT * 0.8, vol: 0.18, cutoff: 400 });
  // Chords ("comping") on beat 1 and the "and" of 2
  if (beat === 0 || beat === 1) {
    const ct = beat === 0 ? t : t + swing;
    const len = beat === 0 ? BEAT * 1.4 : BEAT * 2.2;
    bar.chord.forEach((n) => mNote(midi(n), ct, { type: 'triangle', dur: len, vol: 0.05, attack: 0.03, cutoff: 1400 }));
  }
  // Brushes: swung eighths, accent on 2 and 4
  mBrush(t, beat % 2 ? 0.05 : 0.025);
  mBrush(t + swing, 0.018);
  // Sparse vibraphone line
  if (Math.random() < 0.28) {
    const n = MELODY[Math.floor(Math.random() * MELODY.length)];
    const mt = t + (Math.random() < 0.5 ? 0 : swing);
    mNote(midi(n), mt, { type: 'sine', dur: 1.2, vol: 0.06, attack: 0.005, cutoff: 5000 });
    mNote(midi(n + 12), mt, { type: 'sine', dur: 0.5, vol: 0.015, attack: 0.005, cutoff: 6000 });
  }
}

function scheduler() {
  while (nextBeatTime < ctx.currentTime + 0.2) {
    scheduleBeat(beatIndex, nextBeatTime);
    nextBeatTime += BEAT;
    beatIndex += 1;
  }
}

export function startMusic() {
  if (!musicOn || musicPlaying) return;
  unlock();
  if (!ctx) return;
  musicPlaying = true;
  if (!musicGain) { musicGain = ctx.createGain(); musicGain.connect(ctx.destination); }
  const t = ctx.currentTime;
  musicGain.gain.cancelScheduledValues(t);
  musicGain.gain.setValueAtTime(Math.max(musicGain.gain.value, 0.0001), t);
  musicGain.gain.exponentialRampToValueAtTime(0.5, t + 2);
  nextBeatTime = t + 0.1;
  beatIndex = 0;
  clearInterval(musicTimer);
  musicTimer = setInterval(scheduler, 50);
}

export function stopMusic(fade = 0.8) {
  if (!musicPlaying) return;
  musicPlaying = false;
  if (!ctx || !musicGain) return;
  const t = ctx.currentTime;
  musicGain.gain.cancelScheduledValues(t);
  musicGain.gain.setValueAtTime(Math.max(musicGain.gain.value, 0.0001), t);
  musicGain.gain.exponentialRampToValueAtTime(0.0001, t + fade);
  const timer = musicTimer;
  setTimeout(() => { if (!musicPlaying) clearInterval(timer); }, fade * 1000 + 100);
}

export function isMusicPlaying() { return musicPlaying; }

export function setMusic(on) {
  musicOn = on;
  localStorage.setItem('sus.music', on);
  if (!on) stopMusic(0.3);
}
