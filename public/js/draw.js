// Draw mode: one shared canvas. Everyone draws in their own colour.
// Strokes are stored in normalised coordinates (0..1) on a fixed 3:4 canvas,
// so the same drawing looks identical on every phone.
//
// The board element is created once per round and moved into each fresh
// render, so the picture (and a line in progress) survives re-renders.

import { INK, inkFor } from './draw-colors.js';

export { INK, inkFor };
export const SIZES = { S: 0.007, M: 0.014, L: 0.028 };
const PAPER = '#fffdf6';


/** Draw strokes onto any canvas (also used for the results thumbnail). */
export function paint(canvas, strokes, { upto = Infinity, only = null, partial = null } = {}) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const n = Math.min(strokes.length, upto);
  for (let i = 0; i < n; i++) {
    const s = strokes[i];
    ctx.globalAlpha = only && s.p !== only ? 0.12 : 1;
    line(ctx, s, W, H, i === n - 1 && partial != null ? partial : Infinity);
  }
  ctx.globalAlpha = 1;
}

function line(ctx, s, W, H, maxPts = Infinity) {
  const pts = s.pts;
  const m = Math.min(pts.length, maxPts);
  if (!m) return;
  ctx.strokeStyle = s.c;
  ctx.fillStyle = s.c;
  ctx.lineWidth = Math.max(1.5, s.w * W);
  if (m === 1) {
    ctx.beginPath();
    ctx.arc(pts[0][0] * W, pts[0][1] * H, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(pts[0][0] * W, pts[0][1] * H);
  for (let i = 1; i < m - 1; i++) {
    const mx = ((pts[i][0] + pts[i + 1][0]) / 2) * W;
    const my = ((pts[i][1] + pts[i + 1][1]) / 2) * H;
    ctx.quadraticCurveTo(pts[i][0] * W, pts[i][1] * H, mx, my);
  }
  ctx.lineTo(pts[m - 1][0] * W, pts[m - 1][1] * H);
  ctx.stroke();
}

export class DrawBoard {
  constructor({ onStroke, onInk, onIdle, onTool } = {}) {
    this.onStroke = onStroke;
    this.onInk = onInk;
    this.onIdle = onIdle;
    this.onTool = onTool;
    this.strokes = [];
    this.live = {}; // other players' lines in progress (online)
    this.cur = null;
    this.size = localStorage.getItem('sus.brush') || 'M';
    this.highlightId = null;
    this.replaying = false;
    this.canDraw = false;
    this.color = INK[0];
    this.me = null;

    this.el = document.createElement('div');
    this.el.className = 'board';
    this.el.innerHTML = `<div class="board-frame"><canvas></canvas><div class="board-curtain" hidden></div><div class="board-banner" hidden></div></div>`;
    this.canvas = this.el.querySelector('canvas');
    this.curtain = this.el.querySelector('.board-curtain');
    this.banner = this.el.querySelector('.board-banner');
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.el.querySelector('.board-frame'));
    this.bind();
  }

  get drawing() { return !!this.cur; }

  mount(slot) {
    if (!slot) return;
    if (this.el.parentNode !== slot) slot.appendChild(this.el);
    this.resize();
  }

  /** data: { strokes, canDraw, color, me, curtain: html|null, banner: text|null } */
  update(data) {
    this.strokes = data.strokes || [];
    this.canDraw = !!data.canDraw;
    this.color = data.color || INK[0];
    this.me = data.me;
    this.el.classList.toggle('can-draw', this.canDraw);
    this.el.classList.toggle('locked', !this.canDraw);
    if (data.curtain) { this.curtain.innerHTML = data.curtain; this.curtain.hidden = false; } else this.curtain.hidden = true;
    if (data.banner) { this.banner.textContent = data.banner; this.banner.hidden = false; } else this.banner.hidden = true;
    // a committed stroke replaces that player's live line
    for (const s of this.strokes) if (this.live[s.p] && this.live[s.p].c === s.c) delete this.live[s.p];
    if (!this.replaying) this.redraw();
  }

  setSize(k) { if (SIZES[k]) { this.size = k; localStorage.setItem('sus.brush', k); } }
  setHighlight(pid) { this.highlightId = this.highlightId === pid ? null : pid; this.redraw(); }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    if (!r.width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = Math.round(r.width * dpr);
    const h = Math.round(r.height * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.redraw();
    }
  }

  redraw() {
    const all = this.cur ? [...this.strokes, this.cur] : this.strokes;
    paint(this.canvas, all, { only: this.highlightId });
    const ctx = this.canvas.getContext('2d');
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const s of Object.values(this.live)) line(ctx, s, this.canvas.width, this.canvas.height);
  }

  /** Someone else's line in progress (online). */
  ink(pid, stroke) {
    if (pid === this.me) return;
    this.live[pid] = stroke;
    if (!this.replaying) this.redraw();
  }

  replay(done) {
    if (this.replaying || !this.strokes.length) return;
    this.replaying = true;
    const strokes = this.strokes;
    const total = strokes.reduce((n, s) => n + s.pts.length, 0);
    const perFrame = Math.max(1, Math.ceil(total / 240)); // ~4 seconds
    let i = 0;
    let k = 0;
    const step = () => {
      if (!this.replaying) return;
      k += perFrame;
      while (i < strokes.length && k > strokes[i].pts.length) { k -= strokes[i].pts.length; i += 1; }
      if (i >= strokes.length) { this.replaying = false; this.redraw(); done && done(); return; }
      paint(this.canvas, strokes, { upto: i + 1, partial: k, only: this.highlightId });
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  stopReplay() { this.replaying = false; this.redraw(); }

  toPNG(caption = '') {
    const c = document.createElement('canvas');
    c.width = 900;
    c.height = 1200 + (caption ? 90 : 0);
    const inner = document.createElement('canvas');
    inner.width = 900;
    inner.height = 1200;
    paint(inner, this.strokes);
    const ctx = c.getContext('2d');
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(inner, 0, 0);
    if (caption) {
      ctx.fillStyle = '#2b2318';
      ctx.font = 'bold 44px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(caption, 450, 1262);
    }
    return c.toDataURL('image/png');
  }

  // ------------------------------------------------------------ input
  bind() {
    const pos = (e) => {
      const r = this.canvas.getBoundingClientRect();
      const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      return [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000];
    };
    let lastInk = 0;
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.canDraw || this.replaying || this.cur || !this.curtain.hidden) return;
      e.preventDefault();
      try { this.canvas.setPointerCapture(e.pointerId); } catch { /* */ }
      this.cur = { p: this.me, c: this.color, w: SIZES[this.size], pts: [pos(e)] };
      this.redraw();
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.cur) return;
      e.preventDefault();
      const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      for (const ev of events) {
        const p = pos(ev);
        const last = this.cur.pts[this.cur.pts.length - 1];
        if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= 0.004) this.cur.pts.push(p);
      }
      if (this.cur.pts.length > 600) this.cur.pts = simplify(this.cur.pts);
      this.redraw();
      const now = performance.now();
      if (this.onInk && now - lastInk > 90) { lastInk = now; this.onInk(this.cur); }
    });
    const end = (e) => {
      if (!this.cur) return;
      e && e.preventDefault && e.preventDefault();
      const stroke = this.cur;
      this.cur = null;
      stroke.pts = simplify(stroke.pts);
      this.strokes = [...this.strokes, stroke];
      this.redraw();
      if (this.onStroke) this.onStroke(stroke);
      if (this.onIdle) this.onIdle();
    };
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);
    this.canvas.addEventListener('lostpointercapture', end);
    this.canvas.addEventListener('touchmove', (e) => { if (this.canDraw) e.preventDefault(); }, { passive: false });
  }
}

// Keep long lines light (online messages, storage): drop points that add little.
function simplify(pts, max = 300) {
  if (pts.length <= max) return pts;
  const step = pts.length / max;
  const out = [];
  for (let i = 0; i < max - 1; i++) out.push(pts[Math.floor(i * step)]);
  out.push(pts[pts.length - 1]);
  return out;
}
