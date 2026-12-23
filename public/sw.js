// Service worker: makes Alibi installable and fully playable offline.
// Strategy: serve from cache instantly, refresh the cache in the background
// (stale-while-revalidate), so the app opens even with no or bad signal.
const VERSION = 'alibi-v11';
const CORE = [
  '/',
  '/css/style.css',
  '/js/app.js',
  '/js/online.js',
  '/js/sfx.js',
  '/js/themes.js',
  '/js/story.js',
  '/js/draw.js',
  '/js/draw-colors.js',
  '/js/packs.js',
  '/js/shared/packs-core.js',
  '/js/shared/night.js',
  '/js/shared/game.js',
  '/js/shared/bank.js',
  '/js/shared/words.js',
  '/js/shared/words-es.js',
  '/js/shared/words-fr.js',
  '/js/shared/questions.js',
  '/js/shared/questions-intl.js',
  '/js/shared/i18n.js',
  '/js/shared/lang/es.js',
  '/js/shared/lang/fr.js',
  '/js/shared/offline-code.js',
  '/js/vendor/qrcode.js',
  '/manifest.webmanifest',
  '/icons/icon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
];
const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Special+Elite&family=Inter:wght@400;600;800&family=Orbitron:wght@600;800&family=IM+Fell+English+SC&family=Pirata+One&display=swap';

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await cache.addAll(CORE.map((u) => new Request(u, { cache: 'reload' })));
    // Fonts are a nice-to-have: don't fail install if they can't be fetched.
    try {
      const res = await fetch(FONT_CSS);
      if (res.ok) {
        await cache.put(FONT_CSS, res.clone());
        const css = await res.text();
        const urls = [...css.matchAll(/url\((https:[^)]+)\)/g)].map((m) => m[1]);
        await Promise.all(urls.map((u) => fetch(u).then((r) => r.ok && cache.put(u, r)).catch(() => {})));
      }
    } catch { /* offline during install */ }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)));
    await self.clients.claim();
    const clients = await self.clients.matchAll({ type: 'window' });
    clients.forEach((c) => c.postMessage('cached'));
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin && url.pathname.startsWith('/api/')) return; // always live

  // Page navigations (including /?room=… and /#off=…) all use the app shell "/".
  const nav = req.mode === 'navigate';
  const key = nav ? '/' : req;
  const network = fetch(nav ? '/' : req)
    .then(async (res) => {
      // Never cache redirects: browsers refuse them for page loads.
      if (res && !res.redirected && (res.ok || res.type === 'opaque')) {
        const cache = await caches.open(VERSION);
        await cache.put(key, res.clone());
      }
      return res;
    })
    .catch(() => null);
  e.waitUntil(network);
  e.respondWith((async () => {
    const cached = await caches.match(key, { ignoreSearch: nav });
    if (cached && !cached.redirected) return cached;
    const res = await network;
    return res || new Response('Offline', { status: 503, headers: { 'content-type': 'text/plain' } });
  })());
});
