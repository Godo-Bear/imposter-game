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
  // Case intro: low hit + rising swell
  sting() {
    tone({ freq: 55, type: 'sine', dur: 1.6, vol: 0.35, attack: 0.01 });
    noise({ dur: 1.4, vol: 0.12, freq: 200, to: 2400, q: 0.7 });
    [220, 262, 330].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 1.4, vol: 0.07, delay: 0.25 + i * 0.05, attack: 0.3 }));
  },
  // Drumroll before a reveal
  drumroll() {
    for (let i = 0; i < 22; i++) noise({ dur: 0.07, vol: 0.05 + i * 0.006, freq: 900, q: 0.8, delay: i * 0.075 });
  },
  // Big reveal hits
  revealBad() { tone({ freq: 110, to: 55, type: 'sawtooth', dur: 0.9, vol: 0.2 }); [233, 277, 349].forEach((f) => tone({ freq: f, type: 'square', dur: 0.8, vol: 0.05 })); },
  revealGood() { [523, 659, 784].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.7, vol: 0.14, delay: i * 0.04 })); },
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
// Background music for the discussion. Each theme has its own generative
// style, built in code so it works offline:
//   noir    – swung noir jazz (walking bass, soft chords, brushes, vibraphone)
//   neon    – synthwave (arpeggios, pulsing bass, drum machine)
//   haunted – a creepy music-box waltz over an organ drone
//   pirate  – a bouncy sea shanty jig (oom-pah bass, squeezebox, tambourine)

export function musicEnabled() { return musicOn; }

const midi = (n) => 440 * 2 ** ((n - 69) / 12);
const rnd = (arr) => arr[Math.floor(Math.random() * arr.length)];

let musicGain = null;
let musicTimer = null;
let nextStepTime = 0;
let stepIndex = 0;
let musicPlaying = false;
let styleId = localStorage.getItem('sus.theme') || 'noir';

function mNote(freq, t, { type = 'sine', dur = 0.4, vol = 0.2, attack = 0.01, cutoff = 2000, detune = 0 }) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = cutoff;
  o.type = type;
  o.detune.value = detune;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(f).connect(g).connect(musicGain);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function mNoise(t, { vol = 0.03, hp = 6500, dur = 0.09 } = {}) {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = 'highpass';
  f.frequency.value = hp;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(musicGain);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.03);
}

function kick(t, vol = 0.5) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.frequency.setValueAtTime(140, t);
  o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
  o.connect(g).connect(musicGain);
  o.start(t);
  o.stop(t + 0.3);
}

const STYLES = {
  noir: (() => {
    const BEAT = 60 / 88;
    const BARS = [ // Dm9 | Bbmaj7 | Gm7 | A7(b9)
      { bass: [38, 41, 45, 35], chord: [53, 57, 60, 64] },
      { bass: [34, 38, 41, 32], chord: [53, 57, 62] },
      { bass: [31, 34, 38, 32], chord: [53, 58, 62] },
      { bass: [33, 37, 40, 39], chord: [55, 58, 61, 64] },
    ];
    const MEL = [74, 77, 79, 80, 81, 84, 86];
    return {
      step: BEAT,
      play(i, t) {
        const bar = BARS[Math.floor(i / 4) % 4];
        const beat = i % 4;
        const swing = BEAT * (2 / 3);
        const b = midi(bar.bass[beat]);
        mNote(b, t, { type: 'triangle', dur: BEAT * 0.9, vol: 0.32, cutoff: 700 });
        mNote(b, t, { type: 'sine', dur: BEAT * 0.8, vol: 0.18, cutoff: 400 });
        if (beat === 0 || beat === 1) {
          const ct = beat === 0 ? t : t + swing;
          bar.chord.forEach((n) => mNote(midi(n), ct, { type: 'triangle', dur: beat === 0 ? BEAT * 1.4 : BEAT * 2.2, vol: 0.05, attack: 0.03, cutoff: 1400 }));
        }
        mNoise(t, { vol: beat % 2 ? 0.05 : 0.025 });
        mNoise(t + swing, { vol: 0.018 });
        if (Math.random() < 0.28) {
          const n = rnd(MEL);
          const mt = t + (Math.random() < 0.5 ? 0 : swing);
          mNote(midi(n), mt, { type: 'sine', dur: 1.2, vol: 0.06, attack: 0.005, cutoff: 5000 });
          mNote(midi(n + 12), mt, { type: 'sine', dur: 0.5, vol: 0.015, attack: 0.005, cutoff: 6000 });
        }
      },
    };
  })(),

  neon: (() => {
    const S16 = 60 / 104 / 4; // sixteenth notes
    const PROG = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]; // Am F C G
    const ROOT = [45, 41, 36, 43];
    return {
      step: S16,
      play(i, t) {
        const bar = Math.floor(i / 16) % 4;
        const s = i % 16;
        const ch = PROG[bar];
        // arpeggio up and down, two octaves
        const arp = [...ch, ...ch.map((n) => n + 12)];
        const seq = [0, 1, 2, 3, 4, 5, 4, 3];
        mNote(midi(arp[seq[s % 8]] + 12), t, { type: 'sawtooth', dur: S16 * 1.6, vol: 0.035, cutoff: 2600 + 900 * Math.sin(i / 20), attack: 0.003 });
        // pulsing octave bass on eighths
        if (s % 2 === 0) mNote(midi(ROOT[bar] + (s % 4 ? 12 : 0)), t, { type: 'sawtooth', dur: S16 * 1.8, vol: 0.12, cutoff: 500 });
        if (s % 4 === 0) kick(t, 0.38);
        if (s === 4 || s === 12) mNoise(t, { vol: 0.07, hp: 1800, dur: 0.16 });
        if (s % 2 === 1) mNoise(t, { vol: 0.012, hp: 8000, dur: 0.04 });
        if (s === 0) ch.forEach((n) => mNote(midi(n), t, { type: 'triangle', dur: S16 * 15, vol: 0.03, attack: 0.4, cutoff: 1800, detune: 8 }));
      },
    };
  })(),

  haunted: (() => {
    const BEAT = 60 / 66; // slow 3/4 waltz
    const SCALE = [69, 71, 72, 74, 76, 77, 80, 81]; // A harmonic minor
    const DRONE = [[45, 52], [41, 48], [40, 47], [45, 52]]; // Am F E Am
    let pos = 3;
    return {
      step: BEAT / 2,
      play(i, t) {
        const bar = Math.floor(i / 6) % 4;
        const s = i % 6;
        if (s === 0) DRONE[bar].forEach((n) => {
          mNote(midi(n), t, { type: 'sawtooth', dur: BEAT * 3.2, vol: 0.035, attack: 0.6, cutoff: 600, detune: -7 });
          mNote(midi(n), t, { type: 'sawtooth', dur: BEAT * 3.2, vol: 0.035, attack: 0.6, cutoff: 600, detune: 7 });
        });
        // music box: wandering, mostly stepwise melody with gaps
        if (s % 2 === 0 ? Math.random() < 0.85 : Math.random() < 0.3) {
          pos = Math.max(0, Math.min(SCALE.length - 1, pos + rnd([-2, -1, -1, 1, 1, 2, 0])));
          const f = midi(SCALE[pos] + 12);
          mNote(f, t, { type: 'sine', dur: 1.4, vol: 0.07, attack: 0.002, cutoff: 8000 });
          mNote(f * 4.01, t, { type: 'sine', dur: 0.35, vol: 0.012, attack: 0.002, cutoff: 9000 });
        }
        if (s === 0 && Math.random() < 0.2) mNote(midi(rnd([93, 96, 100])), t + BEAT, { type: 'sine', dur: 3, vol: 0.02, attack: 0.002, cutoff: 9000 });
        if (s === 3 && Math.random() < 0.08) mNoise(t, { vol: 0.02, hp: 300, dur: 0.8 });
      },
    };
  })(),

  pirate: (() => {
    const E8 = 60 / 120 / 2; // 6/8 jig in eighths
    const PROG = [[50, 57, 62, 65], [48, 55, 60, 64], [50, 57, 62, 65], [45, 52, 57, 61]]; // Dm C Dm A
    const MEL = [62, 64, 65, 67, 69, 72, 74];
    let last = 4;
    return {
      step: E8,
      play(i, t) {
        const bar = Math.floor(i / 6) % 4;
        const s = i % 6;
        const ch = PROG[bar];
        if (s === 0 || s === 3) {
          mNote(midi(ch[0] - 12 + (s === 3 ? 7 : 0)), t, { type: 'triangle', dur: E8 * 2.5, vol: 0.3, cutoff: 600 });
          kick(t, 0.18);
        } else {
          ch.slice(1).forEach((n) => mNote(midi(n), t, { type: 'square', dur: E8 * 0.8, vol: 0.022, cutoff: 1500, detune: s % 2 ? 6 : -6 }));
        }
        mNoise(t, { vol: s === 0 || s === 3 ? 0.04 : 0.018, hp: 7000, dur: 0.06 });
        if (Math.random() < 0.6) {
          last = Math.max(0, Math.min(MEL.length - 1, last + rnd([-1, 1, -2, 2, 0])));
          mNote(midi(MEL[last] + 12), t, { type: 'triangle', dur: E8 * 1.2, vol: 0.06, attack: 0.01, cutoff: 3500 });
        }
      },
    };
  })(),
};

function scheduler() {
  const style = STYLES[styleId] || STYLES.noir;
  while (nextStepTime < ctx.currentTime + 0.2) {
    style.play(stepIndex, nextStepTime);
    nextStepTime += style.step;
    stepIndex += 1;
  }
}

export function setMusicStyle(id) {
  if (!STYLES[id] || id === styleId) return;
  styleId = id;
  if (musicPlaying && ctx) { nextStepTime = ctx.currentTime + 0.15; stepIndex = 0; }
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
  nextStepTime = t + 0.1;
  stepIndex = 0;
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

/** Short preview when picking a theme. */
export function previewMusic(seconds = 4) {
  if (!musicOn) return;
  startMusic();
  clearTimeout(previewMusic.h);
  previewMusic.h = setTimeout(() => stopMusic(1), seconds * 1000);
}

export function setMusic(on) {
  musicOn = on;
  localStorage.setItem('sus.music', on);
  if (!on) stopMusic(0.3);
}
