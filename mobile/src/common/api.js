// How the app talks to the server: signing in, asking, sending pictures, and what it keeps of the answers.
import { File, UploadType } from 'expo-file-system';
import { APP, RIDER, ROLE } from './which.js';
import { safe, readJson, writeJson, dropFile, filesLike } from './disk.js';

export const SERVER = (process.env.EXPO_PUBLIC_SERVER_URL || 'https://routewell-7h8z.onrender.com').trim().replace(/\/+$/, '');
const SMALL_MS = 15_000, WORDS_MS = 30_000, PICTURE_MS = 120_000;
export const WAKE_MS = 75_000; // a server that slept needs up to a minute

/** `status` 0: no answer. `late`: it was sent, but nobody knows if it arrived. `key`: one of our own words. */
export class ApiError extends Error {
  constructor(message, status, more) { super(message); this.status = status; Object.assign(this, more); }
}

// ---------- one request ----------
// An answer that never comes must not hold up the next one. Android stops timers while the screen is off, so the positions of
// the GPS look for late requests too: sweep().
const open = new Set();
export function sweep(now = Date.now()) { for (const r of open) if (now > r.until) r.stop(); }
setInterval(sweep, 1000);

function within(ms, signal) {
  const c = new AbortController(), r = { until: Date.now() + ms, late: false, signal: c.signal, stop() { r.late = true; c.abort(); }, done() { open.delete(r); signal?.removeEventListener('abort', off); } };
  const off = () => c.abort();
  signal?.addEventListener('abort', off);
  if (signal?.aborted) off();
  open.add(r);
  return r;
}
async function ask(url, { method = 'GET', body, headers, signal, ms = method === 'GET' ? WORDS_MS : SMALL_MS } = {}) {
  const r = within(ms, signal);
  try {
    const res = await fetch(url, { method, signal: r.signal, headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = res.status === 204 || res.status === 304 ? '' : await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* a page of the hosting, not of our server */ }
    return { status: res.status, data, etag: res.headers.get('etag') };
  } catch { throw new ApiError('No internet', 0, { late: r.late && method !== 'GET' }); } finally { r.done(); }
}

// ---------- who is signed in ----------
// The server says which sign-in it uses: Supabase, or its own. Only four small requests of Supabase are needed, so its whole
// library stays out of the app.
const CONFIG = 'config', SESSION = 'session'; // { user, token, refresh, until }
let config = safe.get(CONFIG), session = safe.get(SESSION);
const listeners = new Set();
/** Hears every change of who is signed in: a user, or null. */
export const onSession = (l) => { listeners.add(l); return () => listeners.delete(l); };
export const signedIn = () => session?.user ?? null;
export const changesPassword = () => config?.auth === 'supabase';
function keep(next) { session = next; if (next) safe.set(SESSION, next); else safe.drop(SESSION); }
const tellSession = () => { for (const l of listeners) l(signedIn()); };

const GATE = { invalid_credentials: 'wrongLogin', email_not_confirmed: RIDER ? 'notConfirmed' : 'wrongLogin', user_already_exists: 'emailTaken', email_exists: 'emailTaken', weak_password: 'weakPassword', over_email_send_rate_limit: 'tooOften', over_request_rate_limit: 'tooOften', email_address_invalid: 'badEmail', validation_failed: 'badEmail' };
async function gate(path, body, { method = 'POST', bearer } = {}) {
  const { status, data } = await ask(`${config.url}/auth/v1/${path}`, { method, body, ms: WORDS_MS, headers: { apikey: config.key, ...(bearer && { authorization: `Bearer ${bearer}` }) } });
  if (status >= 500 || status === 429) throw new ApiError('Busy', 0, { key: GATE[data?.error_code] });
  if (status >= 400) throw new ApiError(data?.msg ?? data?.message ?? 'Refused', status, { key: GATE[data?.error_code] });
  return data;
}
const lasting = (d) => ({ token: d.access_token, refresh: d.refresh_token, until: Date.now() + (d.expires_in ?? 3600) * 1000 - 120_000 });

let renewing = null, renewedAt = 0; // one at a time: the key for renewing works once
/** A pass that is still good. */
export async function token() {
  if (!session) return null;
  if (!session.until || Date.now() < session.until) return session.token;
  const mine = session;
  renewing ??= gate('token?grant_type=refresh_token', { refresh_token: mine.refresh })
    .then((d) => { renewedAt = Date.now(); if (session === mine) keep({ ...mine, ...lasting(d) }); }, (e) => {
      if (!e.status) throw e; // no internet: the login itself is still good
      throw new ApiError('Log in again', 401);
    }).finally(() => { renewing = null; });
  await renewing;
  return session?.token ?? null;
}

/** Where links in emails lead: the address the server names (PUBLIC_URL), else the server's own. */
const backHere = () => `${config?.site || SERVER}/`;
async function wakeUp() {
  const c = await ask(`${SERVER}/api/config`, { ms: WAKE_MS });
  if (c.status !== 200 || !c.data) throw new ApiError('No server', 0);
  config = c.data; safe.set(CONFIG, config);
}
export async function login(email, password) {
  await wakeUp();
  let pass;
  if (config.auth === 'supabase') pass = lasting(await gate('token?grant_type=password', { email, password }));
  else {
    const r = await ask(`${SERVER}/api/auth/login`, { method: 'POST', body: { email, password } });
    if (r.status !== 200) throw new ApiError(r.data?.error ?? 'Refused', r.status, { key: r.status < 500 ? 'wrongLogin' : undefined });
    pass = { token: r.data.token };
  }
  await enter(pass);
}
/** A new account, for riders. False when the email has to be confirmed first. */
export async function register(name, email, password) {
  await wakeUp();
  if (config.auth === 'supabase') {
    const d = await gate(`signup?redirect_to=${encodeURIComponent(backHere())}`, { email, password, data: { name } });
    if (!d.access_token) return false;
    await enter(lasting(d));
  } else {
    const r = await ask(`${SERVER}/api/auth/register`, { method: 'POST', body: { name, email, password } });
    if (r.status !== 201) throw new ApiError(r.data?.error ?? 'Refused', r.status, { key: r.status === 409 ? 'emailTaken' : r.status === 400 ? 'badEmail' : undefined });
    await enter({ token: r.data.token });
  }
  return true;
}
async function enter(pass) {
  const me = await ask(`${SERVER}/api/me`, { headers: { authorization: `Bearer ${pass.token}` } });
  if (me.status !== 200) throw new ApiError(me.data?.error ?? 'Refused', me.status || 0);
  if (me.data.role !== ROLE) throw new ApiError('The other app', 403, { key: 'otherApp' });
  const { id, name, avatar = null } = me.data;
  if (safe.get('last-user') !== id) forgetKept(); // somebody else's trips are not for these eyes
  safe.set('last-user', id);
  keep({ user: { id, name, avatar }, ...pass });
  store('/me', { etag: null, data: me.data, at: Date.now() });
  tellSession();
}
export async function forgotPassword(email) {
  config ??= (await ask(`${SERVER}/api/config`, { ms: WAKE_MS })).data;
  if (config?.auth !== 'supabase') throw new ApiError('Ask the office', 400, { key: 'forgotOffice' });
  await gate(`recover?redirect_to=${encodeURIComponent(backHere())}`, { email });
}
export const setPassword = async (password) => { await gate('user', { password }, { method: 'PUT', bearer: await token() }); };
export async function logout() {
  const old = session;
  keep(null); forgetKept(); tellSession();
  if (old?.until) await gate('logout?scope=local', {}, { bearer: old.token }).catch(() => {});
}

// ---------- the server ----------
export async function api(path, { full, headers, ...options } = {}) {
  const pass = await token(), had = session;
  const r = await ask(`${SERVER}/api${path}`, { ...options, headers: { ...(pass && { authorization: `Bearer ${pass}` }), ...headers } });
  if (r.status >= 200 && r.status < 300) return full ? r : r.data;
  if (r.status === 304 && full) return r;
  if (r.status === 401 && session === had && had?.until && Date.now() - renewedAt > 60_000) session = { ...had, until: 1 }; // the next request renews it
  if (r.status >= 500) report(r.data?.error ?? `HTTP ${r.status}`, path);
  if (r.status === 403 && r.data?.code) for (const l of refusals) l();
  throw new ApiError(r.data?.error ?? `Request failed (${r.status})`, r.status, { code: r.data?.code });
}
const refusals = new Set();
/** The server says that this person may not (any more): time to ask who they are now. */
export const onRefused = (l) => { refusals.add(l); return () => refusals.delete(l); };

/** A picture goes from the file straight to the network, never through the memory of the app. */
export async function sendPicture(path, uri) {
  const r = within(PICTURE_MS);
  let res;
  try {
    res = await new File(uri).upload(`${SERVER}/api${path}`, { httpMethod: 'POST', uploadType: UploadType.BINARY_CONTENT, mimeType: 'image/jpeg', signal: r.signal, headers: { 'content-type': 'image/jpeg', authorization: `Bearer ${await token()}` } });
  } catch (e) { throw e instanceof ApiError ? e : new ApiError('No internet', 0); } finally { r.done(); }
  let data = null;
  try { data = JSON.parse(res.body); } catch { /* no words */ }
  if (res.status >= 300) throw new ApiError(data?.error ?? `Request failed (${res.status})`, res.status, { code: data?.code });
  return data;
}

/** Tell the developer about a fault, quietly and seldom. */
const told = new Map();
export function report(message, route = '', detail = '') {
  const key = String(message).slice(0, 200), now = Date.now();
  if (told.size >= 20 || now - (told.get(key) ?? 0) < 600_000) return;
  told.set(key, now);
  ask(`${SERVER}/api/logs`, { method: 'POST', body: { source: `${APP}-app`, level: 'error', message: String(message).slice(0, 500), detail: String(detail).slice(0, 2000), route: String(route).slice(0, 200) } }).catch(() => {});
}

// ---------- answers that are kept ----------
// They show at once when the app opens, also without internet, and asking again costs a few bytes: "nothing changed".
const IN_MEMORY = 14; // the rest is read from its file when it is needed again
const memory = new Map();
const nameOf = (path) => `kept-${path.replace(/\W+/g, '_')}.json`;
function store(path, entry) {
  memory.delete(path); memory.set(path, entry);
  if (memory.size > IN_MEMORY) memory.delete(memory.keys().next().value);
}
function entryOf(path) {
  if (!memory.has(path)) store(path, readJson(nameOf(path)));
  return memory.get(path);
}
export const kept = (path) => entryOf(path)?.data ?? null;
const asking = new Map(), SAME_MS = 50; // two pages that ask for the same at the same moment share one answer
/** `lasting: false`: only in memory, for what is looked at once, like an old day. */
export function fresh(path, options) {
  const had = asking.get(path), who = session?.user.id;
  if (had && had.who === who && Date.now() - had.at < SAME_MS) return had.answer;
  const mine = { at: Date.now(), who, answer: load(path, options) }, done = () => { if (asking.get(path) === mine) asking.delete(path); };
  asking.set(path, mine);
  mine.answer.then(done, done);
  return mine.answer;
}
async function load(path, { lasting: onDisk = true, ...options } = {}) {
  const old = entryOf(path), who = session?.user.id;
  const r = await api(path, { ...options, full: true, headers: { 'cache-control': 'no-store', ...(old?.etag && { 'if-none-match': old.etag }) } }); // kept here: the network part of Android would keep each a second time, up to 10 MB
  if (r.status === 304 && old) return old.data;
  if (session?.user.id === who) {
    store(path, { etag: r.etag, data: r.data });
    if (onDisk) writeJson(nameOf(path), { etag: r.etag, data: r.data });
  }
  return r.data;
}
function forgetKept() { memory.clear(); for (const f of filesLike('kept-')) dropFile(f); }
/** Before anybody is signed in: is the server there? */
export const wake = () => ask(`${SERVER}/readyz`, { ms: WORDS_MS }).catch(() => {});
