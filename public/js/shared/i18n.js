// Translations. English text is the key; each language maps it to its own text.
// {placeholders} are filled in after translating. Missing entries fall back to
// English, so a half-translated string never breaks anything.
import ES from './lang/es.js';
import FR from './lang/fr.js';

export const UI_LANGS = [
  { id: 'en', name: 'English', flag: '🇬🇧' },
  { id: 'es', name: 'Español', flag: '🇪🇸' },
  { id: 'fr', name: 'Français', flag: '🇫🇷' },
];
const DICTS = { es: ES, fr: FR };

const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v && v[k] != null ? v[k] : ''));

export function makeT(lang = 'en') {
  const d = DICTS[lang] && DICTS[lang].strings;
  return (s, v = {}) => fill((d && d[s]) || s, v);
}

const compile = (list) => (list || []).map(([p, o]) => [new RegExp(`^${p}$`, 'u'), o]);
function viaPatterns(text, pats, lang, html = false) {
  for (const [re, out] of pats) {
    const m = text.match(re);
    if (!m) continue;
    // Captured pieces are translated too (e.g. a role name inside a sentence).
    return out.replace(/\$(\d)/g, (_, i) => {
      const g = m[+i] ?? '';
      if (!html) return translateText(g, lang) ?? g;
      const tr = translateText(g.replace(/&amp;/g, '&'), lang);
      return tr == null ? g : tr.replace(/&/g, '&amp;');
    });
  }
  return null;
}

/** Translate one piece of on-screen text (exact match, patterns, then without emoji/punctuation). */
export function translateText(text, lang) {
  const d = DICTS[lang];
  if (!d || !text) return null;
  if (d.strings[text]) return d.strings[text];
  d.compiled = d.compiled || compile(d.patterns);
  const viaP = viaPatterns(text, d.compiled, lang);
  if (viaP != null) return viaP;
  const m = text.match(/^([^\p{L}\p{N}]*)(.*?)([\s→…:.!?)”"»]*)$/u);
  if (m && (m[1] || m[3]) && m[2]) {
    const tryCore = (c) => d.strings[c] ?? viaPatterns(c, d.compiled, lang);
    let core;
    if (m[1] && (core = tryCore(m[2] + m[3])) != null) return m[1] + core;
    if (m[3] && (core = tryCore(m[1] + m[2])) != null) return core + m[3];
    if ((core = tryCore(m[2])) != null) return m[1] + core + m[3];
  }
  return null;
}

/** Rich sentences like "Pick a <b>game mode</b>, then…" are translated whole. */
function translateHTML(html, lang) {
  const d = DICTS[lang];
  if (d.html && d.html[html]) return d.html[html];
  d.compiledHtml = d.compiledHtml || compile(d.htmlPatterns);
  return viaPatterns(html, d.compiledHtml, lang, true);
}
const INLINE = new Set(['B', 'I', 'BR', 'EM', 'STRONG']);

const ATTRS = ['placeholder', 'aria-label', 'title'];

/**
 * Walk the DOM and translate text nodes and a few attributes in place.
 * Anything inside [translate="no"] (names, secret words) is left alone.
 */
export function translateDOM(root, lang) {
  if (!root || !DICTS[lang]) return;
  // 1) whole rich-text elements
  root.querySelectorAll('*').forEach((el) => {
    if (el.closest('[translate="no"], script, style, textarea')) return;
    const kids = el.childNodes;
    let hasEl = false;
    let hasText = false;
    for (const k of kids) {
      if (k.nodeType === 3) { if (k.nodeValue.trim()) hasText = true; } else if (k.nodeType === 1) {
        if (!INLINE.has(k.tagName) || k.children.length) return;
        hasEl = true;
      }
    }
    if (!hasEl || !hasText) return;
    const out = translateHTML(el.innerHTML.replace(/\s+/g, ' ').trim(), lang);
    if (out != null) { el.innerHTML = out; el.setAttribute('data-tr', '1'); }
  });
  // 2) remaining text nodes
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      const p = n.parentElement;
      if (!p || p.closest('[translate="no"], [data-tr], script, style, textarea')) return NodeFilter.FILTER_REJECT;
      return n.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    },
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) {
    const raw = n.nodeValue;
    const core = raw.trim();
    const out = translateText(core, lang);
    if (out != null) n.nodeValue = raw.replace(core, out);
  }
  root.querySelectorAll('[placeholder], [aria-label], [title]').forEach((el) => {
    if (el.closest('[translate="no"]')) return;
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (!v) continue;
      const out = translateText(v.trim(), lang);
      if (out != null) el.setAttribute(a, out);
    }
  });
}
