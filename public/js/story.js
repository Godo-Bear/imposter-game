// Cinematic "story moments": full-screen overlays that sit on top of the
// app (outside render(), so screen updates don't interrupt them).
//   caseIntro()       – the case file slides in when a round starts
//   accusationReveal() – drumroll, then each accused player's card flips
//   guessReveal()      – the imposter's last-chance guess, right or wrong
import { play, vibrate } from './sfx.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let current = null;
let translator = null;
/** app.js hands in a function that translates an overlay's text in place. */
export function setStoryTranslator(fn) { translator = fn; }
const timers = [];
function later(fn, ms) { timers.push(setTimeout(fn, reduced() ? Math.min(ms, 300) : ms)); }

function close() {
  timers.splice(0).forEach(clearTimeout);
  if (!current) return;
  const el = current;
  current = null;
  el.classList.add('out');
  setTimeout(() => el.remove(), 350);
  if (el._done) el._done();
}

function open(cls, html, { onDone, skipLabel = 'Tap to skip' } = {}) {
  if (current) { current._done = null; close(); }
  const el = document.createElement('div');
  el.className = `story ${cls}`;
  el.innerHTML = `<div class="story-inner">${html}</div><div class="story-skip">${esc(skipLabel)}</div>`;
  el._done = onDone || null;
  el.addEventListener('click', close);
  if (translator) translator(el);
  document.body.appendChild(el);
  current = el;
  return el;
}

export function storyOpen() { return !!current; }

/** The case file opens at the start of a round. */
export function caseIntro({ fileLabel, no, intro, modeIcon, modeName, players, impLine, extra = '', t = (x) => x }) {
  const el = open('intro', `
    <div class="si-kicker">${esc(intro)}</div>
    <div class="si-folder">
      <div class="si-tab">${esc(fileLabel)} #${String(no).padStart(3, '0')}</div>
      <div class="si-mode"><span>${modeIcon}</span>${esc(modeName)}</div>
      <div class="si-lines">
        <div>👥 ${esc(players)}</div>
        <div>🦹 ${esc(impLine)}</div>
        ${extra ? `<div>${extra}</div>` : ''}
      </div>
      <div class="si-stamp">${esc(t('OPEN'))}</div>
    </div>`, { skipLabel: t('Tap to skip') });
  play.sting();
  vibrate([30, 60, 90]);
  later(() => el.classList.add('stamped'), 1500);
  later(() => { play.stamp(); vibrate(40); }, 1550);
  later(close, 3300);
}

/**
 * items: [{ avatar, name, verdict: 'imposter'|'innocent'|'jester'|'side', label }]
 * finale: { title, line, good }
 */
export function accusationReveal({ headline, items, finale, onDone, t = (x) => x }) {
  const cards = items.map((it, i) => `
    <div class="sr-card" data-i="${i}">
      <div class="sr-inner">
        <div class="sr-face sr-front"><div class="sr-av">${esc(it.avatar)}</div><div class="sr-nm" translate="no">${esc(it.name)}</div><div class="sr-q">?</div></div>
        <div class="sr-face sr-back v-${it.verdict}"><div class="sr-av">${esc(it.avatar)}</div><div class="sr-nm" translate="no">${esc(it.name)}</div><div class="sr-stamp">${esc(it.label)}</div></div>
      </div>
    </div>`).join('');
  const el = open('reveal', `
    <div class="sr-head">${esc(headline)}</div>
    <div class="sr-cards ${items.length > 3 ? 'many' : ''}">${cards || '<div class="sr-none">🤷</div>'}</div>
    <div class="sr-final ${finale.good ? 'good' : 'bad'}"><div class="sr-ft">${esc(finale.title)}</div><div class="sr-fl">${esc(finale.line || '')}</div></div>`,
  { onDone, skipLabel: t('Tap to continue') });
  play.drumroll();
  el.classList.add('rolling');
  const start = 1800;
  const gap = 700;
  items.forEach((it, i) => later(() => {
    el.querySelector(`.sr-card[data-i="${i}"]`)?.classList.add('flip');
    if (it.verdict === 'imposter') { play.revealGood(); vibrate([60, 40, 60]); } else { play.revealBad(); vibrate(200); }
  }, start + i * gap));
  const end = start + Math.max(items.length, 1) * gap;
  later(() => { el.classList.remove('rolling'); el.classList.add('final'); }, end);
  later(close, end + 2600);
}

/** The caught imposter's last guess. */
export function guessReveal({ who, word, right, secret, onDone, t = (x) => x }) {
  const el = open('guess', `
    <div class="sr-head">${esc(who)}</div>
    <div class="sg-bubble" translate="no">“${esc(word || t('(said out loud)'))}”</div>
    <div class="sr-final ${right ? 'bad' : 'good'}">
      <div class="sr-ft">${right ? esc(t('Correct!')) : esc(t('Wrong!'))}</div>
      <div class="sr-fl">${esc(t('The secret word was'))} <b translate="no">${esc(secret)}</b></div>
    </div>`, { onDone, skipLabel: t('Tap to continue') });
  play.drumroll();
  el.classList.add('rolling');
  later(() => {
    el.classList.remove('rolling');
    el.classList.add('final');
    if (right) { play.revealBad(); vibrate(300); } else { play.revealGood(); vibrate([60, 40, 60]); }
  }, 1800);
  later(close, 4400);
}
