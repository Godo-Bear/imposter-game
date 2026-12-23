// Community word packs: talks to /api/packs and keeps a copy of every pack
// you use, so they still work offline and in pass & play.
import { packToCategory } from './shared/packs-core.js';
import { isPackId } from './shared/game.js';

const CACHE_KEY = 'sus.packs';

function deviceId() {
  let d = localStorage.getItem('sus.device');
  if (!d || d.length < 16) {
    const a = new Uint8Array(18);
    crypto.getRandomValues(a);
    d = Array.from(a, (x) => x.toString(36).padStart(2, '0')).join('');
    localStorage.setItem('sus.device', d);
  }
  return d;
}

export const adminKey = () => localStorage.getItem('sus.admin') || '';
export function setAdminKey(k) { if (k) localStorage.setItem('sus.admin', k); else localStorage.removeItem('sus.admin'); }

async function api(path, { method = 'GET', body } = {}) {
  const headers = { 'x-alibi-device': deviceId() };
  if (adminKey()) headers['x-alibi-admin'] = adminKey();
  if (body) headers['content-type'] = 'application/json';
  let res;
  try {
    res = await fetch(`/api/packs${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw Object.assign(new Error('No connection. Community packs need internet.'), { offline: true });
  }
  let data = {};
  try { data = await res.json(); } catch { /* */ }
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Try again.'), { data, status: res.status });
  return data;
}

export function listPacks({ lang = '', q = '', sort = 'popular', mine = false, reported = false, offset = 0 } = {}) {
  const p = new URLSearchParams();
  if (lang) p.set('lang', lang);
  if (q) p.set('q', q);
  if (sort === 'new') p.set('sort', 'new');
  if (mine) p.set('mine', '1');
  if (reported) p.set('reported', '1');
  if (offset) p.set('offset', String(offset));
  return api(`?${p}`);
}
export const getPack = (id) => api(`/${id}`);
export const createPack = (data) => api('', { method: 'POST', body: data });
export const addWords = (id, words) => api(`/${id}/words`, { method: 'POST', body: { words } });
export const removeWord = (id, word) => api(`/${id}/remove`, { method: 'POST', body: { word } });
export const editPack = (id, patch) => api(`/${id}/edit`, { method: 'POST', body: patch });
export const deletePack = (id) => api(`/${id}/delete`, { method: 'POST', body: {} });
export const reportPack = (id, word, reason) => api(`/${id}/report`, { method: 'POST', body: { word, reason } });
export const restorePack = (id) => api(`/${id}/restore`, { method: 'POST', body: {} });
// AI topic helper (only works if the site has a Groq key set up).
export const aiStatus = () => api('/ai');
export const aiTopic = (theme, lang, rating, fresh = false) => api('/ai', { method: 'POST', body: { theme, lang, rating, fresh } });

// ---------- local copies ----------
export function cachedPacks() {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY)) || {}; } catch { return {}; }
}
function saveCache(c) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(c)); } catch { /* full */ }
}
/** Keep a full pack (with words) on this phone. */
export function keepPack(pack) {
  if (!pack || !pack.id || !Array.isArray(pack.words)) return;
  const c = cachedPacks();
  c[pack.id] = { id: pack.id, name: pack.name, icon: pack.icon, lang: pack.lang, rating: pack.rating, words: pack.words.map((w) => ({ word: w.word, hint: w.hint || null })), at: Date.now() };
  saveCache(c);
}
export function forgetPack(id) {
  const c = cachedPacks();
  delete c[id];
  saveCache(c);
}
export const packIdsIn = (settings) => (settings.categories || []).filter(isPackId).map((id) => id.slice(5));

/** Fetch fresh copies of these packs (quietly does nothing offline). Returns ids that no longer exist. */
export async function refreshPacks(ids) {
  if (!ids.length || !navigator.onLine) return [];
  try {
    const { packs, gone } = await api(`/get?ids=${ids.join(',')}`);
    packs.forEach(keepPack);
    return gone || [];
  } catch { return []; }
}

/** The packs in these settings, ready for createRound(). */
export function packsFor(settings) {
  const c = cachedPacks();
  const out = {};
  for (const id of packIdsIn(settings)) if (c[id]) out[`pack:${id}`] = packToCategory(c[id]);
  return out;
}
