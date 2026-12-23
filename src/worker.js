import { Room } from './room.js';
import { PackStore } from './packs.js';

export { Room, PackStore };

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

function newCode() {
  const a = new Uint32Array(4);
  crypto.getRandomValues(a);
  return Array.from(a, (x) => CODE_ALPHABET[x % CODE_ALPHABET.length]).join('');
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Create a room
    if (url.pathname === '/api/rooms' && request.method === 'POST') {
      for (let i = 0; i < 8; i++) {
        const code = newCode();
        const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
        const res = await stub.fetch('https://room/init', {
          method: 'POST',
          body: JSON.stringify({ code }),
        });
        if (res.ok) return json({ code });
      }
      return json({ error: 'Could not create a room, try again.' }, 503);
    }

    // Room status / websocket
    const m = url.pathname.match(/^\/api\/rooms\/([A-Za-z]{4})(\/ws)?\/?$/);
    if (m) {
      const code = m[1].toUpperCase();
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      if (m[2]) {
        if (request.headers.get('Upgrade') !== 'websocket') {
          return new Response('Expected websocket', { status: 426 });
        }
        return stub.fetch(new Request('https://room/ws', request));
      }
      return stub.fetch('https://room/status');
    }

    // Community word packs: one shared store for everyone.
    if (url.pathname === '/api/packs' || url.pathname.startsWith('/api/packs/')) {
      if (url.pathname.startsWith('/api/packs/internal')) return json({ error: 'Not found' }, 404);
      if (+(request.headers.get('content-length') || 0) > 64 * 1024) return json({ error: 'Too big.' }, 413);
      const ip = request.headers.get('cf-connecting-ip') || 'local';
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`alibi-ip:${ip}`));
      const headers = new Headers(request.headers);
      headers.set('x-alibi-ip', Array.from(new Uint8Array(digest).slice(0, 10), (x) => x.toString(16).padStart(2, '0')).join(''));
      const stub = env.PACKS.get(env.PACKS.idFromName('global'));
      return stub.fetch(new Request(request, { headers }));
    }

    if (url.pathname.startsWith('/api/')) return json({ error: 'Not found' }, 404);

    return env.ASSETS.fetch(request);
  },
};
