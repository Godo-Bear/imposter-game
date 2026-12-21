// Sound effects, synthesised with the Web Audio API: no audio files, so they
// work offline and add nothing to download.
//
// IMPORTANT: the reveal sound/vibration is identical for every role, so
// nobody can tell who the imposter is by listening or feeling the buzz.

let ctx = null;
let master = null;
let soundOn = localStorage.getItem('sus.sound') !== 'false';
let vibeOn = localStorage.getItem('sus.vibe') !== 'false';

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
  if (!soundOn) return;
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
