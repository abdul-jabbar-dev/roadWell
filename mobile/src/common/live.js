// What the screens show of the office's side: who I am, the vehicles on the map, and the lists of the day.
// One connection, and only while the app is open: in the pocket it costs neither battery nor internet.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as Network from 'expo-network';
import { io } from 'socket.io-client';
import { fresh, kept, onRefused, onSession, SERVER, signedIn, token } from './api.js';
import { createStore, isAwake } from './store.js';
import { ADMIN, RIDER } from './which.js';

const REST_MS = 8000;    // a look at the camera or a call is no reason to begin again
const DRAW_MS = RIDER || ADMIN ? 1000 : 400; // many vehicles, drawn together
const SHOWN_MS = 60_000; // a position older than this is no "now"
const ASK_MS = 15_000;   // somebody who waits to be let in
// After a restart of the server a thousand riders must not come back in the same second.
const RETRY = RIDER ? { reconnectionDelay: 3000, reconnectionDelayMax: 10_000, randomizationFactor: 0.9 } : { reconnectionDelay: 1000, reconnectionDelayMax: 10_000 };

const live = createStore({
  me: null, buses: new Map(), over: [], waiting: {}, linked: false, arrived: false, // linked: the connection stands; arrived: these are the vehicles, not only what we begin with
  links: 0,               // how often a connection was made: lists are asked for again when one is back, not when it drops
  online: true,           // the phone has a network
  expired: false,         // the login itself is over
  version: 0,             // the office changed something, or we were away: lists are asked for again
});
export const useLive = live.use;
export const liveNow = live.get;
export const setLive = live.set;

// What one of the apps adds: `me()` who I am or the vehicles may have changed, `remember()` another person or a new start,
// `connect(socket)` more to listen to.
let more = {};
export const extend = (parts) => { more = parts; remember(); };

// ---------- who I am ----------
export async function reloadMe() {
  let me;
  try { me = await fresh('/me'); } catch (e) { if (e.status === 401) live.set({ expired: true }); throw e; }
  if (signedIn()?.id === me.id) {
    live.set({ me, expired: false });
    if (me.blocked) close(); else connect();
    more.me?.();
  }
  return me;
}
/** What was known the last time, so that a phone without internet still shows something. */
function remember() {
  live.set(signedIn() ? { me: kept('/me') } : { me: null, buses: new Map(), waiting: {} });
  more.remember?.();
}

// ---------- the connection ----------
let socket = null, rest = null, known, drawing = null, waits = [];
const again = () => live.set({ version: live.get().version + 1 });
const towards = (a, b) => (Math.atan2((b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180), b.lat - a.lat) * 180) / Math.PI;
/** The server says how old a position is; the clock of the phone may be wrong. Without a direction, the way it moved. */
function seen(b, had) {
  const moved = b.heading == null && b.lat != null && had?.lat != null && (had.lat !== b.lat || had.lng !== b.lng);
  return { ...b, heading: b.heading ?? (moved ? towards(had, b) : had?.heading) ?? null, seenAt: Date.now() - (b.ageMs ?? 0), lostAt: b.link ? Date.now() - b.link.ms : null };
}

/**
 * The trips that were on a vehicle and no longer are on any. The lists of the server come again when the office changes something,
 * not when a trip ends: this tells it at once, without asking. A trip that goes on with another vehicle is not over.
 */
const ran = new Set();
let gone = new Set(); // those that ended while the rider looked at other routes
function ended(buses) {
  const now = new Set();
  for (const b of buses.values()) if (b.trip) { now.add(b.trip.id); ran.add(b.trip.id); gone.delete(b.trip.id); }
  const over = [...new Set([...gone, ...[...ran].filter((id) => !now.has(id))])], before = live.get().over;
  return over.length === before.length && over.every((id, i) => id === before[i]) ? before : over;
}
function draw() {
  drawing = null;
  const buses = new Map(live.get().buses), list = waits;
  waits = [];
  for (const b of list) { if ((b.guest && !b.trip) || !looksAt(b)) buses.delete(b.busId); else buses.set(b.busId, seen(b, buses.get(b.busId))); }
  live.set({ buses, over: ended(buses) });
  more.me?.();
}
function moved(list) { waits.push(...list); drawing ??= setTimeout(draw, DRAW_MS); }

/**
 * What a rider looks at: { routes: [ids], trips: [ids] }. The server tells of the vehicles there and of no others, which saves
 * internet and battery. Null, in the driver app: of all.
 */
let looking = null, told = ''; // told: what the server was asked for, and what the vehicles here belong to
const looksAt = (b) => !looking || looking.routes.includes(b.routeId) || looking.trips.includes(b.trip?.id);
const others = (key) => { told = key; gone = new Set(live.get().over); ran.clear(); }; // a vehicle that is missing now has not ended its trip
export function lookAt(view) {
  looking = view;
  if (socket?.connected) say();
}
function say() { if (JSON.stringify(looking) !== told) { told = JSON.stringify(looking); socket.emit('view', looking); } }
function connect() {
  if (socket || !signedIn() || !isAwake() || live.get().me?.blocked) return;
  const s = socket = io(SERVER, { auth: (cb) => token().then((t) => { if (JSON.stringify(looking) !== told) others(JSON.stringify(looking)); cb({ token: t, batch: 1, ...(looking && { view: looking }) }); }, () => cb({ token: null })), transports: ['websocket', 'polling'], tryAllTransports: true, timeout: 20_000, ...RETRY });
  s.on('connect', () => { live.set({ linked: true, links: live.get().links + 1 }); if (looking) say(); });
  s.on('disconnect', (why) => { live.set({ linked: false }); if (why === 'io server disconnect') { reloadMe().catch(() => {}); setTimeout(() => socket === s && s.connect(), 1500); } });
  s.on('connect_error', (e) => {
    if (e.message === 'no_entry') reloadMe().catch(() => {});
    if (!s.active) setTimeout(() => socket === s && s.connect(), 5000); // refused by the server itself: Socket.IO does not try that again
  });
  // The server names the state of its lists. The same as last time means that nothing was missed.
  const now = (v) => { if (known !== undefined && known !== v) { again(); reloadMe().catch(() => {}); } known = v; };
  s.on('config:now', now); s.on('config:changed', now);
  s.on('buses:snapshot', (list, other) => { if (other) others(told); const had = live.get().buses; waits = []; const buses = new Map(list.filter((b) => b.trip || !b.guest).map((b) => [b.busId, seen(b, had.get(b.busId))])); live.set({ buses, arrived: true, over: ended(buses) }); more.me?.(); });
  s.on('bus:update', (b) => moved([b])); s.on('bus:updates', moved);
  s.on('waiting', (waiting) => live.set({ waiting }));
  more.connect?.(s);
}
function close() {
  socket?.removeAllListeners(); socket?.disconnect(); socket = null;
  clearTimeout(drawing); drawing = null; waits = [];
  live.set({ linked: false });
}
/** To the server, when there is a connection. */
/** `done`: called when the server has it. */
export const tellServer = (event, value, done) => { if (socket?.connected) socket.emit(event, value, ...(done ? [done] : [])); };

let since = 0; // when the app went away
AppState.addEventListener('change', (now) => {
  clearTimeout(rest);
  if (now === 'background') { since = Date.now(); rest = setTimeout(close, REST_MS); return; } // Android may stop this clock: then the connection ends when it comes back
  if (now !== 'active') return;
  if (since && Date.now() - since > REST_MS) close();
  since = 0;
  if (live.get().me?.blocked) reloadMe().catch(() => {});
  else if (!socket) connect(); else if (!socket.connected) { socket.disconnect(); socket.connect(); }
});
// Opens by itself when the office lets somebody in.
setInterval(() => { const b = live.get().me?.blocked; if (b && b.code !== 'join_required' && isAwake() && signedIn()) reloadMe().catch(() => {}); }, ASK_MS);
let net = null;
function network({ type, isConnected }) {
  const now = isConnected === false || type === 'NONE' ? null : type, other = net !== null && now !== net;
  net = now;
  live.set({ online: now !== null });
  if (now && other && socket) { socket.disconnect(); socket.connect(); } // the old connection cannot work on another network
}
Network.addNetworkStateListener(network);
Network.getNetworkStateAsync().then(network, () => {});

onRefused(() => { reloadMe().catch(() => {}); });
onSession(() => { close(); known = undefined; ran.clear(); gone.clear(); live.set({ expired: false, arrived: false, over: [] }); remember(); if (signedIn()) { connect(); reloadMe().catch(() => {}); } });
/** The app is on the screen for the first time. */
export function begin() { connect(); if (signedIn()) reloadMe().catch(() => {}); }

/** Pulled down, or "again": a connection that hangs begins anew, who I am and every list on the screen are asked for again. */
export async function refreshAll() {
  if (socket && !socket.connected) { socket.disconnect(); socket.connect(); } else connect();
  again();
  if (signedIn()) await reloadMe();
}

// ---------- asking for a list ----------
/**
 * An answer of the server: first what is kept, then the new one. Asked again when the office changed something, when the app
 * comes back, and every `every` ms while it is open. `null` as the path asks nothing.
 */
export function useGet(path, { every, lasting = true, on, paused = false } = {}) {
  const version = live.use((s) => s.version), links = live.use((s) => s.links), still = useRef(paused);
  still.current = paused; // `paused`: the clock asks nothing, without beginning anew (a page that is hidden)
  const [got, setGot] = useState(() => ({ path, data: path && kept(path), error: null, asked: false }));
  const [turn, setTurn] = useState(0);
  const reload = useCallback(() => setTurn((n) => n + 1), []);
  useEffect(() => {
    if (!path) return undefined;
    let mine = true;
    setGot((g) => (g.path === path ? g : { path, data: kept(path), error: null, asked: false }));
    const ask = () => fresh(path, { lasting }).then((data) => mine && setGot({ path, data, error: null, asked: true }), (error) => mine && setGot((g) => ({ ...g, error, asked: true })));
    ask();
    const clock = every && setInterval(() => isAwake() && !still.current && ask(), every);
    const back = AppState.addEventListener('change', (now) => now === 'active' && !still.current && ask());
    return () => { mine = false; clearInterval(clock); back.remove(); };
  }, [path, version, turn, on, every, lasting, links]);
  const right = got.path === path;
  return { data: right ? got.data : path && kept(path), error: right ? got.error : null, asked: right && got.asked, reload };
}

/** Its position is one of now. */
export const usual = (b) => b?.online && Date.now() - b.seenAt < SHOWN_MS;
