// Community word packs: one Durable Object (SQLite storage) holds every pack,
// so a pack made on one phone is there for everyone who opens the site.
import { DurableObject } from 'cloudflare:workers';
import {
  PACK_LIMITS, checkPackMeta, checkText, cleanText, parseWordLines, screenWords, wordKey,
} from '../public/js/shared/packs-core.js';
import { AiError, askGroq } from './ai.js';

const HIDE_AT = 3; // distinct reports before a pack or word is hidden
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
// Per person per hour, except the AI helper, which is per day. aiSite is the whole
// site's daily total, kept under Groq's free allowance (about 100 a day per model) (change with AI_DAILY_LIMIT).
const LIMITS = { create: 5, words: 150, report: 30, edit: 60, ai: 5, aiSite: 250 };
const WINDOW = { ai: DAY, aiSite: DAY };
const AI_KEEP = 30 * DAY; // how long a generated list is reused for the same theme
const ID_ALPH = 'abcdefghijkmnpqrstuvwxyz23456789';
const LANGS = ['en', 'es', 'fr'];

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
const fail = (error, status = 400, extra = {}) => json({ error, ...extra }, status);

function newId() {
  const a = new Uint8Array(8);
  crypto.getRandomValues(a);
  return Array.from(a, (x) => ID_ALPH[x % ID_ALPH.length]).join('');
}

async function sha(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf).slice(0, 12), (x) => x.toString(16).padStart(2, '0')).join('');
}

function sameKey(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export class PackStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS packs (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, name_key TEXT NOT NULL, icon TEXT, lang TEXT, rating TEXT,
        open INTEGER DEFAULT 1, owner TEXT, created INTEGER, updated INTEGER,
        plays INTEGER DEFAULT 0, reports INTEGER DEFAULT 0, hidden INTEGER DEFAULT 0, nwords INTEGER DEFAULT 0);
      CREATE INDEX IF NOT EXISTS packs_lang ON packs(lang, hidden);
      CREATE TABLE IF NOT EXISTS words (
        pack TEXT, k TEXT, word TEXT, hint TEXT, by TEXT, created INTEGER,
        reports INTEGER DEFAULT 0, hidden INTEGER DEFAULT 0, PRIMARY KEY (pack, k));
      CREATE TABLE IF NOT EXISTS reports (pack TEXT, k TEXT, by TEXT, reason TEXT, created INTEGER, PRIMARY KEY (pack, k, by));
      CREATE TABLE IF NOT EXISTS limits (k TEXT PRIMARY KEY, win INTEGER, n INTEGER);
      CREATE TABLE IF NOT EXISTS ai_cache (k TEXT PRIMARY KEY, data TEXT, created INTEGER);
    `);
  }

  rows(q, ...args) { return this.sql.exec(q, ...args).toArray(); }
  row(q, ...args) { return this.rows(q, ...args)[0] || null; }

  /** True if this person may do `kind` `n` more times this hour/day (and counts it). */
  allow(who, kind, n = 1, max = LIMITS[kind]) {
    const key = `${kind}:${who}`;
    const win = Math.floor(Date.now() / (WINDOW[kind] || HOUR));
    const r = this.row('SELECT win, n FROM limits WHERE k = ?', key);
    const used = r && r.win === win ? r.n : 0;
    if (used + n > max) return false;
    this.sql.exec('INSERT OR REPLACE INTO limits (k, win, n) VALUES (?, ?, ?)', key, win, used + n);
    return true;
  }

  publicPack(p, me) {
    return {
      id: p.id, name: p.name, icon: p.icon, lang: p.lang, rating: p.rating, open: !!p.open,
      words: p.nwords, plays: p.plays, updated: p.updated, mine: !!me && p.owner === me, hidden: !!p.hidden,
    };
  }

  fullPack(p, me, admin = false) {
    const words = this.rows(`SELECT word, hint, k, reports, hidden FROM words WHERE pack = ? ${admin ? '' : 'AND hidden = 0'} ORDER BY created, rowid`, p.id)
      .map((w) => (admin ? { word: w.word, hint: w.hint || null, reports: w.reports, hidden: !!w.hidden } : { word: w.word, hint: w.hint || null }));
    return { ...this.publicPack(p, me), words, canAdd: !!p.open || (!!me && p.owner === me) || admin };
  }

  countWords(id) {
    const n = this.row('SELECT COUNT(*) AS n FROM words WHERE pack = ? AND hidden = 0', id).n;
    this.sql.exec('UPDATE packs SET nwords = ? WHERE id = ?', n, id);
    return n;
  }

  /** Adds checked words to a pack; returns { added, skipped: [{word, why}] }. */
  addWords(p, list, who) {
    const room = PACK_LIMITS.maxWords - p.nwords;
    const { ok, bad } = screenWords(list, p.rating);
    let added = 0;
    const skipped = bad.slice();
    const now = Date.now();
    for (const w of ok) {
      const k = wordKey(w.word);
      if (added >= room) { skipped.push({ word: w.word, why: `Packs can hold up to ${PACK_LIMITS.maxWords} words.` }); continue; }
      if (this.row('SELECT 1 AS x FROM words WHERE pack = ? AND k = ?', p.id, k)) { skipped.push({ word: w.word, why: 'Already in the pack.' }); continue; }
      this.sql.exec('INSERT INTO words (pack, k, word, hint, by, created) VALUES (?, ?, ?, ?, ?, ?)', p.id, k, w.word, w.hint || null, who, now + added);
      added += 1;
    }
    if (added) this.sql.exec('UPDATE packs SET updated = ? WHERE id = ?', now, p.id);
    this.countWords(p.id);
    return { added, skipped };
  }

  async ai(request, body, { who, admin }) {
    const enabled = !!this.env.GROQ_API_KEY;
    if (request.method === 'GET') return json({ enabled });
    if (!enabled) return fail('The AI helper isn\'t set up on this site yet.', 503);
    const theme = cleanText(body.theme, 40);
    const lang = LANGS.includes(body.lang) ? body.lang : 'en';
    const rating = ['family', 'standard', 'adult'].includes(body.rating) ? body.rating : 'standard';
    if (theme.length < 2) return fail('Type a topic first.');
    const why = checkText(theme, rating);
    if (why) return fail(why);
    const key = `${lang}:${rating}:${wordKey(theme)}`;
    // Someone already made a pack with this name? Point them to it.
    const clash = this.row('SELECT id, name FROM packs WHERE lang = ? AND name_key = ? AND hidden = 0 AND nwords >= ?', lang, wordKey(theme), PACK_LIMITS.minWords);
    const existing = clash ? { id: clash.id, name: clash.name } : null;
    const hit = this.row('SELECT data, created FROM ai_cache WHERE k = ?', key);
    if (hit && Date.now() - hit.created < AI_KEEP && !body.fresh) return json({ ...JSON.parse(hit.data), existing, cached: true });
    if (!admin) {
      if (!this.allow(who, 'ai')) return fail(`You've used the AI helper ${LIMITS.ai} times today. Try again tomorrow, or type the words yourself.`, 429);
      if (!this.allow('site', 'aiSite', 1, +this.env.AI_DAILY_LIMIT || LIMITS.aiSite)) return fail('The AI helper is very busy today. Try again tomorrow, or type the words yourself.', 429);
    }
    let draft;
    try {
      draft = await askGroq(this.env, theme, lang, rating);
    } catch (e) {
      if (e instanceof AiError) return fail(e.message, e.status);
      return fail('The AI helper isn\'t working right now. Try again later.', 502);
    }
    this.sql.exec('INSERT OR REPLACE INTO ai_cache (k, data, created) VALUES (?, ?, ?)', key, JSON.stringify(draft), Date.now());
    this.sql.exec('DELETE FROM ai_cache WHERE created < ?', Date.now() - AI_KEEP);
    return json({ ...draft, existing, cached: false });
  }

  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/api\/packs/, '').replace(/\/$/, '');
    const ip = request.headers.get('x-alibi-ip') || 'anon';
    const device = request.headers.get('x-alibi-device') || '';
    const me = device.length >= 16 ? await sha('dev:' + device) : null;
    const admin = sameKey(request.headers.get('x-alibi-admin') || '', this.env.ADMIN_KEY || '') && !!this.env.ADMIN_KEY;
    const who = me || ip;
    let body = {};
    if (request.method === 'POST') {
      const text = await request.text();
      if (text.length > 64 * 1024) return fail('Too big.', 413);
      try { body = JSON.parse(text); } catch { return fail('Bad request.'); }
      if (!body || typeof body !== 'object') return fail('Bad request.');
    }

    // ---- internal (from game rooms only; the Worker never forwards /internal) ----
    if (path === '/internal/get' || path === '/get') {
      const ids = (path === '/get' ? (url.searchParams.get('ids') || '').split(',') : body.ids || []).map(String).filter((x) => /^[a-z0-9]{4,16}$/.test(x)).slice(0, 8);
      const packs = [];
      const gone = [];
      for (const id of ids) {
        const p = this.row('SELECT * FROM packs WHERE id = ? AND hidden = 0', id);
        if (p) packs.push(this.fullPack(p, me)); else gone.push(id);
      }
      return json({ packs, gone });
    }
    if (path === '/internal/played') {
      for (const id of (body.ids || []).slice(0, 8)) this.sql.exec('UPDATE packs SET plays = plays + 1 WHERE id = ?', String(id));
      return json({ ok: true });
    }

    // ---- AI topic helper ----
    if (path === '/ai') return this.ai(request, body, { who, admin });

    // ---- list ----
    if (path === '' && request.method === 'GET') {
      const q = cleanText(url.searchParams.get('q'), 30).toLowerCase();
      const lang = url.searchParams.get('lang');
      const sort = url.searchParams.get('sort') === 'new' ? 'updated DESC' : 'plays DESC, nwords DESC, updated DESC';
      const offset = Math.max(0, Math.min(2000, parseInt(url.searchParams.get('offset'), 10) || 0));
      const where = [];
      const args = [];
      if (url.searchParams.get('mine') === '1') {
        if (!me) return json({ packs: [] });
        where.push('owner = ?'); args.push(me);
      } else if (url.searchParams.get('reported') === '1' && admin) {
        where.push('(reports > 0 OR hidden = 1 OR id IN (SELECT pack FROM words WHERE reports > 0))');
      } else {
        where.push('hidden = 0', 'nwords >= ?'); args.push(PACK_LIMITS.minWords);
      }
      if (LANGS.includes(lang)) { where.push('lang = ?'); args.push(lang); }
      if (q) { where.push('name_key LIKE ?'); args.push(`%${wordKey(q)}%`); }
      const packs = this.rows(`SELECT * FROM packs WHERE ${where.join(' AND ')} ORDER BY ${sort} LIMIT 61 OFFSET ${offset}`, ...args);
      return json({ packs: packs.slice(0, 60).map((p) => this.publicPack(p, me)), more: packs.length > 60, admin });
    }

    // ---- create ----
    if (path === '' && request.method === 'POST') {
      const meta = checkPackMeta(body, LANGS);
      if (meta.error) return fail(meta.error);
      const words = parseWordLines((body.words || []).map((w) => (typeof w === 'string' ? w : `${w.word || ''}|${w.hint || ''}`)).join('\n'));
      const { ok, bad } = screenWords(words, meta.rating);
      if (ok.length < PACK_LIMITS.minWords) {
        return fail(bad.length ? `Some words aren't allowed: ${bad.map((b) => b.word).slice(0, 5).join(', ')}` : `Add at least ${PACK_LIMITS.minWords} words.`, 400, { bad });
      }
      const nameKey = wordKey(meta.name);
      const clash = this.row('SELECT id, name FROM packs WHERE lang = ? AND name_key = ? AND hidden = 0', meta.lang, nameKey);
      if (clash) return fail(`There's already a pack called “${clash.name}”. Add your words to it instead!`, 409, { id: clash.id });
      if (!admin && !this.allow(ip, 'create')) return fail('You\'ve made a lot of packs this hour. Try again later.', 429);
      let id = newId();
      while (this.row('SELECT 1 AS x FROM packs WHERE id = ?', id)) id = newId();
      const now = Date.now();
      this.sql.exec('INSERT INTO packs (id, name, name_key, icon, lang, rating, open, owner, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        id, meta.name, nameKey, meta.icon, meta.lang, meta.rating, body.open === false ? 0 : 1, me, now, now);
      const p = this.row('SELECT * FROM packs WHERE id = ?', id);
      const res = this.addWords(p, ok.slice(0, PACK_LIMITS.maxWords), who);
      return json({ pack: this.fullPack(this.row('SELECT * FROM packs WHERE id = ?', id), me), skipped: [...bad, ...res.skipped] });
    }

    const m = path.match(/^\/([a-z0-9]{4,16})(?:\/(words|remove|edit|delete|report|restore))?$/);
    if (!m) return fail('Not found', 404);
    const p = this.row('SELECT * FROM packs WHERE id = ?', m[1]);
    if (!p || (p.hidden && !admin && p.owner !== me)) return fail('This pack is gone. It may have been removed.', 404);
    const owner = admin || (!!me && p.owner === me);
    const action = m[2] || '';

    if (!action && request.method === 'GET') return json({ pack: this.fullPack(p, me, admin) });
    if (request.method !== 'POST') return fail('Not found', 404);

    if (action === 'words') {
      if (p.hidden) return fail('This pack is hidden after reports.', 403);
      if (!p.open && !owner) return fail('Only the person who made this pack can add words to it.', 403);
      const list = parseWordLines((body.words || []).map((w) => (typeof w === 'string' ? w : `${w.word || ''}|${w.hint || ''}`)).join('\n')).slice(0, PACK_LIMITS.addPerCall);
      if (!list.length) return fail('Type at least one word.');
      if (!admin && !this.allow(ip, 'words', list.length)) return fail('You\'ve added a lot of words this hour. Try again later.', 429);
      const res = this.addWords(p, list, who);
      return json({ ...res, pack: this.fullPack(this.row('SELECT * FROM packs WHERE id = ?', p.id), me, admin) });
    }
    if (action === 'report') {
      if (!this.allow(ip, 'report')) return fail('Too many reports this hour.', 429);
      const k = body.word ? wordKey(body.word) : '';
      if (k && !this.row('SELECT 1 AS x FROM words WHERE pack = ? AND k = ?', p.id, k)) return fail('That word isn\'t in the pack.');
      this.sql.exec('INSERT OR IGNORE INTO reports (pack, k, by, reason, created) VALUES (?, ?, ?, ?, ?)', p.id, k, who, cleanText(body.reason, 40), Date.now());
      const n = this.row('SELECT COUNT(*) AS n FROM reports WHERE pack = ? AND k = ?', p.id, k).n;
      if (k) {
        this.sql.exec('UPDATE words SET reports = ?, hidden = CASE WHEN ? >= ? THEN 1 ELSE hidden END WHERE pack = ? AND k = ?', n, n, HIDE_AT, p.id, k);
        this.countWords(p.id);
      } else {
        this.sql.exec('UPDATE packs SET reports = ?, hidden = CASE WHEN ? >= ? THEN 1 ELSE hidden END WHERE id = ?', n, n, HIDE_AT, p.id);
      }
      return json({ ok: true });
    }
    if (!owner) return fail('Only the person who made this pack can do that.', 403);
    if (!admin && !this.allow(ip, 'edit')) return fail('Too many changes this hour. Try again later.', 429);

    if (action === 'remove') {
      this.sql.exec('DELETE FROM words WHERE pack = ? AND k = ?', p.id, wordKey(body.word));
      this.sql.exec('DELETE FROM reports WHERE pack = ? AND k = ?', p.id, wordKey(body.word));
      this.countWords(p.id);
      return json({ pack: this.fullPack(this.row('SELECT * FROM packs WHERE id = ?', p.id), me, admin) });
    }
    if (action === 'edit') {
      const meta = checkPackMeta({ name: body.name ?? p.name, icon: body.icon ?? p.icon, rating: body.rating ?? p.rating, lang: p.lang }, LANGS);
      if (meta.error) return fail(meta.error);
      // Making a pack stricter (e.g. 18+ → Family) re-checks every word.
      if (meta.rating !== 'adult') {
        const words = this.rows('SELECT word, hint FROM words WHERE pack = ?', p.id);
        const { bad } = screenWords(words, meta.rating);
        if (bad.length) return fail(`These words don't fit that rating: ${bad.map((b) => b.word).slice(0, 5).join(', ')}`);
      }
      const nameKey = wordKey(meta.name);
      const clash = this.row('SELECT id FROM packs WHERE lang = ? AND name_key = ? AND hidden = 0 AND id != ?', p.lang, nameKey, p.id);
      if (clash) return fail('Another pack already has that name.');
      this.sql.exec('UPDATE packs SET name = ?, name_key = ?, icon = ?, rating = ?, open = ?, updated = ? WHERE id = ?',
        meta.name, nameKey, meta.icon, meta.rating, body.open === undefined ? p.open : (body.open ? 1 : 0), Date.now(), p.id);
      return json({ pack: this.fullPack(this.row('SELECT * FROM packs WHERE id = ?', p.id), me, admin) });
    }
    if (action === 'delete') {
      this.sql.exec('DELETE FROM words WHERE pack = ?', p.id);
      this.sql.exec('DELETE FROM reports WHERE pack = ?', p.id);
      this.sql.exec('DELETE FROM packs WHERE id = ?', p.id);
      return json({ ok: true });
    }
    if (action === 'restore') {
      if (!admin) return fail('Moderators only.', 403);
      this.sql.exec('UPDATE packs SET hidden = 0, reports = 0 WHERE id = ?', p.id);
      this.sql.exec('UPDATE words SET hidden = 0, reports = 0 WHERE pack = ?', p.id);
      this.sql.exec('DELETE FROM reports WHERE pack = ?', p.id);
      this.countWords(p.id);
      return json({ pack: this.fullPack(this.row('SELECT * FROM packs WHERE id = ?', p.id), me, admin) });
    }
    return fail('Not found', 404);
  }
}
