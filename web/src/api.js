import { io } from 'socket.io-client';

// When wrapped in the Android app, set VITE_SERVER_URL at build time to your server's https URL.
export const SERVER = import.meta.env.VITE_SERVER_URL || '';

const KEY = 'routewell.session';
export const session = {
  get() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } },
  set(s) { localStorage.setItem(KEY, JSON.stringify(s)); },
  clear() { localStorage.removeItem(KEY); },
};

// The server says which sign-in it uses: Supabase, or its own email/password.
let supabasePromise;
function supabase() {
  supabasePromise ??= (async () => {
    const res = await fetch(`${SERVER}/api/config`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error('Cannot reach the server');
    const config = await res.json();
    if (config.auth !== 'supabase') return null;
    const { createClient } = await import('@supabase/supabase-js');
    return createClient(config.url, config.key);
  })().catch((e) => { supabasePromise = undefined; throw e; }); // try again next time
  return supabasePromise;
}

/** A valid access token, refreshed by Supabase when the old one has expired. */
async function token() {
  const sb = await supabase().catch(() => null);
  const current = session.get();
  if (!sb || !current) return current?.token;
  const { data } = await sb.auth.getSession();
  const fresh = data.session?.access_token;
  if (fresh && fresh !== current.token) session.set({ ...current, token: fresh });
  return fresh ?? current.token;
}

async function send(path, { method = 'GET', body } = {}, bearer) {
  const res = await fetch(`${SERVER}/api${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return { res, data: null };
  return { res, data: await res.json().catch(() => ({})) };
}

/** Something about what this person may see is different now: App asks the server again who they are. */
const membershipChanged = () => window.dispatchEvent(new Event('membership'));

export async function api(path, options) {
  const signedIn = !!session.get();
  const { res, data } = await send(path, options, await token());
  if (res.status === 401 && signedIn) { await auth.logout(); location.reload(); }
  if (res.status === 403 && data?.code) membershipChanged();
  if (!res.ok) {
    const msg = data?.details?.length ? `${data.error}: ${data.details.join(', ')}` : data?.error;
    if (res.status >= 500 && path !== '/logs') {
      fetch(`${SERVER}/api/logs`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ source: 'web', level: 'error', message: msg || `HTTP ${res.status}`, route: path }),
      }).catch(() => {});
    }
    throw new Error(msg || `Request failed (${res.status})`);
  }
  return data;
}

/** Signs in and returns {token, user}; `user` comes from our database, so it carries the role. */
async function profile(accessToken) {
  const { res, data } = await send('/me', {}, accessToken);
  if (!res.ok) throw new Error(data?.error || 'Could not load your account');
  return { token: accessToken, user: data };
}

export const auth = {
  token,
  async login({ email, password }) {
    const sb = await supabase();
    if (!sb) return profile((await api('/auth/login', { method: 'POST', body: { email, password } })).token);
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
    return profile(data.session.access_token);
  },
  async register({ name, email, password }) {
    const sb = await supabase();
    if (!sb) return profile((await api('/auth/register', { method: 'POST', body: { name, email, password } })).token);
    const { data, error } = await sb.auth.signUp({ email, password, options: { data: { name } } });
    if (error) throw new Error(error.message);
    if (!data.session) throw new Error('Check your email to confirm the account, then log in.');
    return profile(data.session.access_token);
  },
  async logout() {
    session.clear();
    const sb = await supabase().catch(() => null);
    await sb?.auth.signOut({ scope: 'local' });
  },
  usesSupabase: () => supabase().then(Boolean),
};

export function connectSocket() {
  // A function, so every reconnect sends a current token.
  const socket = io(SERVER || undefined, { auth: (cb) => token().then((t) => cb({ token: t })), transports: ['websocket', 'polling'] });
  let retry;
  const close = socket.close.bind(socket);
  socket.close = () => { clearTimeout(retry); return close(); };
  // A rejected token never reconnects on its own (e.g. after a server restart): go back to login.
  socket.on('connect_error', (e) => {
    if (e.message === 'unauthorized') auth.logout().then(() => location.reload());
    else if (e.message === 'no_entry') membershipChanged();
    // The server refused for its own reasons (database busy): Socket.IO does not retry that by itself.
    else if (!socket.active) retry = setTimeout(() => socket.connect(), 5000);
  });
  // The server closed it because the person's role or membership changed. Socket.IO does not come back from that by itself.
  socket.on('disconnect', (reason) => {
    if (reason !== 'io server disconnect') return;
    membershipChanged();
    retry = setTimeout(() => socket.connect(), 1000);
  });
  return socket;
}

/** Timetable status from the delay in seconds. Within 2 minutes counts as on time. */
export const fmtDelay = (sec) => {
  if (sec == null) return null;
  const m = Math.round(sec / 60);
  return Math.abs(m) <= 2 ? 'On time' : m > 0 ? `${m} min late` : `${-m} min early`;
};

export const fmtTime = (ms) => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

export const fmtEta = (sec) => {
  if (sec == null) return '—';
  if (sec < 60) return 'Arriving';
  const m = Math.round(sec / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${m % 60}m`;
};

/** What a driver says about the bus: [pill colour, text]. */
export const BUS_STATUS = { empty: ['plan', 'Empty'], seats: ['ok', 'Seats free'], full: ['full', 'Full'], broken: ['bad', 'Broken down'] };

/** What a driver can report while driving. */
export const REPORTS = { jam: '🚦 Traffic jam', late: '⏱ Running late', accident: '⚠ Accident' };
