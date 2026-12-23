// Multi-device client: a thin WebSocket wrapper with auto-reconnect.

const SESSION_KEY = 'sus.session';

export function loadSession() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY)) || null; } catch { return null; }
}
export function saveSession(s) { localStorage.setItem(SESSION_KEY, JSON.stringify(s)); }
export function clearSession() { localStorage.removeItem(SESSION_KEY); }

export async function createRoom() {
  const res = await fetch('/api/rooms', { method: 'POST' });
  if (!res.ok) throw new Error('Could not create a room. Check your connection.');
  return (await res.json()).code;
}

export async function roomStatus(code) {
  const res = await fetch(`/api/rooms/${encodeURIComponent(code)}`);
  if (!res.ok) return { exists: false };
  return res.json();
}

export class OnlineClient {
  constructor({ onInk, code, name, avatar, onState, onError, onStatus, onKicked, watch = false }) {
    this.watch = watch; // a TV screen: watches the room, isn't a player
    this.code = code.toUpperCase();
    this.name = name;
    this.avatar = avatar;
    this.onState = onState;
    this.onError = onError;
    this.onStatus = onStatus;
    this.onKicked = onKicked;
    this.onInk = onInk;
    this.closed = false;
    this.retry = 0;
    const s = loadSession();
    if (!watch && s && s.code === this.code) { this.pid = s.pid; this.token = s.token; this.name = name || s.name; }
    this.connect();
  }

  connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/api/rooms/${this.code}/ws`);
    this.ws = ws;
    this.onStatus && this.onStatus('connecting');

    ws.onopen = () => {
      this.retry = 0;
      const lang = document.documentElement.lang || 'en';
      ws.send(JSON.stringify(this.watch ? { t: 'watch', lang } : { t: 'join', name: this.name, pid: this.pid, token: this.token, avatar: this.avatar, lang }));
      this.onStatus && this.onStatus('online');
      clearInterval(this.pinger);
      this.pinger = setInterval(() => this.send({ t: 'ping' }), 25000);
    };

    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.t === 'welcome') {
        this.pid = msg.pid; this.token = msg.token; this.name = msg.name;
        saveSession({ code: this.code, pid: msg.pid, token: msg.token, name: msg.name });
      } else if (msg.t === 'state') {
        // Correct for clock drift between phone and server for timers.
        msg.skew = Date.now() - msg.now;
        this.onState && this.onState(msg);
      } else if (msg.t === 'error') {
        this.onError && this.onError(msg.msg, msg.fatal);
        if (msg.fatal) this.close();
      } else if (msg.t === 'ink') {
        this.onInk && this.onInk(msg.pid, msg.stroke);
      } else if (msg.t === 'kicked') {
        clearSession();
        this.close();
        this.onKicked && this.onKicked();
      }
    };

    ws.onclose = (ev) => {
      clearInterval(this.pinger);
      if (this.closed) return;
      if (ev.code === 4001 || ev.code === 4004) {
        this.closed = true;
        if (ev.code === 4004) this.onError && this.onError('This room has closed.', true);
        return;
      }
      this.onStatus && this.onStatus('reconnecting');
      const delay = Math.min(8000, 500 * 2 ** this.retry++);
      this.timer = setTimeout(() => this.connect(), delay);
    };
  }

  send(obj) {
    if (this.ws && this.ws.readyState === 1) {
      this.ws.send(JSON.stringify(obj));
      return true;
    }
    return false;
  }

  leave() {
    this.send({ t: 'leave' });
    clearSession();
    this.close();
  }

  close() {
    this.closed = true;
    clearTimeout(this.timer);
    clearInterval(this.pinger);
    try { this.ws && this.ws.close(); } catch { /* */ }
  }
}
