import { io } from 'socket.io-client';

// When wrapped in the Android app, set VITE_SERVER_URL at build time to your server's https URL.
export const SERVER = import.meta.env.VITE_SERVER_URL || '';

const KEY = 'routewell.session';
export const session = {
  get() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } },
  set(s) { localStorage.setItem(KEY, JSON.stringify(s)); },
  clear() { localStorage.removeItem(KEY); },
};

// A link in an email comes back as #access_token=…&type=recovery, or #error=…. Read now: the Supabase client takes it away.
const arrived = new URLSearchParams(window.location.hash.slice(1));
const link = arrived.has('access_token') ? (arrived.get('type') === 'recovery' ? 'recovery' : 'enter') : arrived.has('error_code') || arrived.has('error_description') ? 'bad' : null;

// The server says which sign-in it uses: Supabase, or its own email/password.
let supabasePromise;
// Where links in emails lead: the address this server names (PUBLIC_URL), else this page's own (local development).
// Inside the Android wrap the page's own is https://localhost, which no phone can open from an email.
let site = null;
const backHere = () => `${site || window.location.origin}/`;
function supabase() {
  supabasePromise ??= (async () => {
    const res = await fetch(`${SERVER}/api/config`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error('Cannot reach the server');
    const config = await res.json();
    site = config.site || null;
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
  // On a bad connection an answer may never come. A picture may take longer than words.
  const res = await fetch(`${SERVER}/api${path}`, {
    signal: AbortSignal.timeout?.(body instanceof Blob ? 120_000 : 30_000),
    method,
    headers: { 'content-type': body instanceof Blob ? body.type : 'application/json', ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) },
    body: body instanceof Blob ? body : body ? JSON.stringify(body) : undefined,
  }).catch((e) => { throw e.name === 'TimeoutError' ? new TypeError('The server did not answer. Look if it was saved, then try again.') : e; }); // a TypeError, like every other failure of the network
  if (res.status === 204) return { res, data: null };
  return { res, data: await res.json().catch(() => ({})) };
}

/** Something about what this person may see is different now: App asks the server again who they are. */
const membershipChanged = () => window.dispatchEvent(new Event('membership'));

export async function api(path, options) {
  const signedIn = !!session.get();
  const { res, data } = await send(path, options, await token()).catch((e) => {
    if (!options?.method) window.dispatchEvent(new Event('missed')); // a page lacks something: useLiveBuses.jsx has it loaded again
    throw e;
  });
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
    throw Object.assign(new Error(msg || `Request failed (${res.status})`), { status: res.status, code: data?.code });
  }
  return data;
}

/** An address for <img>: the server gives a private picture only with the login. Give it back with URL.revokeObjectURL. */
export async function picture(path) {
  const res = await fetch(`${SERVER}/api${path}`, { headers: { authorization: `Bearer ${await token()}` } });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || `Request failed (${res.status})`);
  return URL.createObjectURL(await res.blob());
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
    const { data, error } = await sb.auth.signUp({ email, password, options: { data: { name }, emailRedirectTo: backHere() } });
    if (error) throw new Error(error.message);
    if (!data.session) throw new Error('Check your email to confirm the account, then log in.');
    return profile(data.session.access_token);
  },
  async logout() {
    session.clear();
    const sb = await supabase().catch(() => null);
    await sb?.auth.signOut({ scope: 'local' });
  },
  link,
  /** Always the same answer, so nobody can find out who has an account. */
  async forgot({ email }) {
    const sb = await supabase();
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: backHere() });
    if (error) throw new Error(error.message);
  },
  /** The session of the link that was opened. */
  async fromLink() {
    if (link === 'bad') throw new Error('This link is too old or was used already. Ask for a new one.');
    const sb = await supabase();
    const { data } = (await sb?.auth.getSession()) ?? {};
    if (!data?.session) throw new Error('This link does not work. Ask for a new one.');
    return profile(data.session.access_token);
  },
  async setPassword(password) {
    const sb = await supabase();
    const { error } = await sb.auth.updateUser({ password });
    if (error) throw new Error(error.message);
  },
  usesSupabase: () => supabase().then(Boolean),
};

const REST_MS = 45_000;  // out of sight for this long
const ANSWER_MS = 6000;  // the server answers sooner than this, or the connection is dead
const UNZIPS = (() => { try { return !!new DecompressionStream('deflate-raw'); } catch { return false; } })(); // browsers since 2023
const unzip = (bytes) => new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).json();
// When the server itself was away, riders come back within 6 s of each other, and drivers, who are there in 1 s, need not wait behind them.
const MANY = { reconnectionDelay: 3000, reconnectionDelayMax: 10_000, randomizationFactor: 0.9 };

/**
 * The one live connection of a page. It comes back by itself, and at once when the phone is back on the network or in the hand:
 * without that it could take 5 s until the next try, and 15 s until a connection that is dead is noticed.
 * `driver`: the page of a driver, for whom everything is made as small as it gets.
 * `rests()`: for pages that many have open: whether this one needs no news while nobody can see it. Then it is not connected meanwhile.
 */
export function connectSocket({ rests, driver } = {}) {
  // A function, so every reconnect sends a current token. Some networks let no WebSocket through: then it goes on over HTTP.
  const socket = io(SERVER || undefined, { auth: (cb) => token().then((t) => cb({ token: t, batch: 1 })), query: UNZIPS && !driver ? { z: 1 } : {}, transports: ['websocket', 'polling'], tryAllTransports: true, ...(rests ? MANY : null) });
  let retry, soon, rest, resting = false;
  const again = () => { clearTimeout(retry); socket.disconnect(); socket.connect(); };
  /** `moved`: the phone is on another network, where the old connection cannot work. */
  const wake = (moved) => {
    clearTimeout(soon); // several signs come together
    soon = setTimeout(() => {
      if (resting) return;
      if (moved || !socket.connected) again();
      else socket.timeout(ANSWER_MS).emit('here', (dead) => { if (dead && socket.connected) again(); });
    }, 200);
  };
  const online = () => wake(false);
  const seen = () => {
    clearTimeout(rest);
    if (document.visibilityState !== 'visible') { rest = setTimeout(() => { if (rests?.()) { resting = true; clearTimeout(retry); socket.disconnect(); } }, REST_MS); return; }
    if (resting) { resting = false; socket.connect(); } else wake(false);
  };
  // What many get comes zipped once for all of them: [event, data] ... One after the other, because unzipping takes a moment.
  let line = Promise.resolve();
  socket.on('zip', (bytes) => {
    line = line.then(() => unzip(bytes)).then((news) => news.forEach(([event, data]) => socket.listeners(event).forEach((hear) => hear(data))))
      .catch((e) => console.error('[live]', e.message));
  });
  let network = navigator.connection?.type; // "change" also comes for every new guess of the speed
  const changed = () => { const now = navigator.connection.type; if (now !== network && now !== 'none') wake(true); network = now; };
  window.addEventListener('online', online);
  document.addEventListener('visibilitychange', seen);
  navigator.connection?.addEventListener?.('change', changed);
  const close = socket.close.bind(socket);
  socket.close = () => {
    for (const t of [retry, soon, rest]) clearTimeout(t);
    window.removeEventListener('online', online);
    document.removeEventListener('visibilitychange', seen);
    navigator.connection?.removeEventListener?.('change', changed);
    return close();
  };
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

// One formatter for all: making a new one for each of a thousand stops took a slow computer over a second.
const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
export const fmtTime = (ms) => { const d = new Date(ms); return Number.isNaN(d.getTime()) ? 'Invalid Date' : clock.format(d); };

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
