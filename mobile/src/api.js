import { createClient, isAuthRetryableFetchError } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { File, Paths } from 'expo-file-system';
import { serverUrl, findServer } from './server.js';
import { reportError } from './errorLog.js';
import { isRider } from './which.js';

const CONFIG = 'auth-config'; // remembered, so the background task can start without asking again
const SESSION = 'session';

const read = (key) => { try { return JSON.parse(SecureStore.getItem(key)); } catch { return null; } };
const write = (key, value) => SecureStore.setItem(key, JSON.stringify(value));

const storage = {
  getItem: (k) => SecureStore.getItemAsync(k),
  setItem: (k, v) => SecureStore.setItemAsync(k, v),
  removeItem: (k) => SecureStore.deleteItemAsync(k),
};

let client = null;
function supabase(config = read(CONFIG)) {
  if (config?.auth !== 'supabase') return null;
  client ??= createClient(config.url, config.key, {
    auth: { storage, storageKey: 'supabase', persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return client;
}

let cached = null; // { token, until }
export async function token() {
  if (cached && cached.until > Date.now()) return cached.token;
  const sb = supabase();
  if (!sb) return read(SESSION)?.token ?? null;
  const { data, error } = await sb.auth.getSession(); // refreshes an expired login
  const s = data.session;
  // No internet while refreshing: the login itself is still good, so this must not look like "expired".
  if (!s && isAuthRetryableFetchError(error)) throw new ApiError('No internet. Trying again…', 0);
  if (!s) return null;
  cached = { token: s.access_token, until: s.expires_at * 1000 - 120_000 };
  return s.access_token;
}

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

export async function api(path, { method = 'GET', body, signal, bearer, headers, full } = {}) {
  const auth = bearer ?? (await token());
  let res;
  try {
    res = await fetch(`${serverUrl()}/api${path}`, {
      method,
      signal,
      headers: { 'content-type': 'application/json', ...(auth ? { authorization: `Bearer ${auth}` } : {}), ...headers },
      body: body && JSON.stringify(body),
    });
  } catch { throw new ApiError(signal?.aborted ? 'Stopped' : 'Cannot reach the server.', 0); }
  if (res.status === 304) return { status: 304 }; // only asked with `full`: what the phone has is still right
  const data = await res.json().catch(() => null);
  if (res.status === 401) cached = null;
  if (!res.ok) {
    const msg = data?.error || `Request failed (${res.status})`;
    if (res.status >= 500 && path !== '/logs') reportError(msg, `HTTP ${res.status}`, path);
    throw new ApiError(msg, res.status);
  }
  return full ? { status: res.status, data, etag: res.headers.get('etag') } : data;
}

// Answers kept on the phone with their ETag, one file per person and address. They show at once when the app
// opens (also without internet), and asking again costs only a tiny "304: nothing changed" on a weak connection.
const memory = new Map();
const keptFile = (path) => new File(Paths.document, `kept-${savedUser()?.id ?? 0}-${path.replace(/\W+/g, '_')}.json`);
function keptEntry(path) {
  const key = `${savedUser()?.id ?? 0}${path}`;
  if (!memory.has(key)) { try { memory.set(key, JSON.parse(keptFile(path).textSync())); } catch { memory.set(key, null); } }
  return [key, memory.get(key)];
}
/** The last answer for this address, or null. `sameDay`: only one from today (the day's trips). */
export const kept = (path, sameDay = false) => {
  const e = keptEntry(path)[1];
  return e && (!sameDay || new Date(e.at ?? 0).toDateString() === new Date().toDateString()) ? e.data : null;
};
/** Asks again; when nothing changed the server only says so. */
export async function fresh(path) {
  const [key, old] = keptEntry(path);
  const r = await api(path, { full: true, headers: old?.etag ? { 'if-none-match': old.etag } : undefined });
  if (r.status === 304 && old) { old.at = Date.now(); return old.data; } // still right today
  const entry = { etag: r.etag, data: r.data, at: Date.now() };
  memory.set(key, entry);
  try { const f = keptFile(path); if (!f.exists) f.create(); f.writeSync(JSON.stringify(entry)); } catch { /* a full phone: kept in memory only */ }
  return r.data;
}

/** The signed-in person, or null. */
export const savedUser = () => read(SESSION)?.user ?? null;

/** Finds the server and learns which sign-in it uses. Returns its Supabase client, or null. */
async function connect() {
  if (!(await findServer())) {
    throw new ApiError('Cannot reach the server. Check your internet connection.', 0);
  }
  const config = await api('/config', { bearer: '' });
  client = cached = null;
  write(CONFIG, config);
  return supabase(config);
}

export async function login(email, password) {
  const sb = await connect();
  let bearer;
  if (sb) {
    const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw new Error(error.message);
    bearer = data.session.access_token;
  } else {
    bearer = (await api('/auth/login', { method: 'POST', body: { email, password }, bearer: '' })).token;
  }
  return enter(bearer, sb);
}

/** A new student or faculty account. */
export async function register(name, email, password) {
  const sb = await connect();
  if (!sb) return enter((await api('/auth/register', { method: 'POST', body: { name: name.trim(), email: email.trim(), password }, bearer: '' })).token, null);
  const { data, error } = await sb.auth.signUp({ email: email.trim(), password, options: { data: { name: name.trim() } } });
  if (error) throw new Error(error.message);
  if (!data.session) throw new Error('Account made. Open the link in your email to confirm it, then log in.');
  return enter(data.session.access_token, sb);
}

async function enter(bearer, sb) {
  const user = await api('/me', { bearer });
  const wrong = isRider
    ? user.role === 'driver' && 'This is a driver account. Use the MIU Driver app.'
    : user.role !== 'driver' && 'This app is for drivers. Ask the admin to make your account a driver.';
  if (wrong) {
    await logout();
    throw new Error(wrong);
  }
  write(SESSION, { user, token: sb ? null : bearer });
  return user;
}

/** Forget the saved answers of this phone: the next person who logs in must not see them. */
function forgetKept() {
  memory.clear();
  try { for (const f of Paths.document.list()) if (f instanceof File && f.name.startsWith('kept-')) f.delete(); } catch { /* nothing saved */ }
}

export async function logout() {
  await supabase()?.auth.signOut({ scope: 'local' }).catch(() => {});
  cached = client = null;
  forgetKept();
  await SecureStore.deleteItemAsync(SESSION);
}
