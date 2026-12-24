// What the screens show of the office's side: who I am, my trip, the lists of the day, and the vehicles on the map.
// One connection, and only while the app is open: in the pocket it costs neither battery nor internet, and the positions of
// this phone go another way (drive.js).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import * as Network from 'expo-network';
import { io } from 'socket.io-client';
import { fresh, kept, onRefused, onSession, SERVER, signedIn, token } from './api.js';
import { createStore, isAwake } from './store.js';
import { readJson, writeJson } from './disk.js';
import { got } from './alerts.js';
import { pathOf } from '../line.js';

const REST_MS = 8000;   // a look at the camera or a call is no reason to begin again
const DRAW_MS = 400;    // many vehicles, drawn together
const SHOWN_MS = 60_000; // a position older than this is no "now"
const MINE = 'mine.json';

const live = createStore({
  me: null, buses: new Map(), mine: null, waiting: {}, linked: false, // linked: the connection stands
  online: true,           // the phone has a network
  expired: false,         // the login itself is over
  version: 0,             // the office changed something, or we were away: lists are asked for again
  cargo: 0,               // the same for my parcels
});
export const useLive = live.use;
export const liveNow = live.get;

// ---------- who I am ----------
export async function reloadMe() {
  let me;
  try { me = await fresh('/me'); } catch (e) { if (e.status === 401) live.set({ expired: true }); throw e; }
  if (signedIn()?.id === me.id) { live.set({ me, expired: false }); pickMine(); }
  return me;
}
/** What was known the last time, so that a phone without internet still shows the trip. */
function remember() {
  if (!signedIn()) return live.set({ me: null, mine: null, buses: new Map(), waiting: {} });
  live.set({ me: kept('/me'), mine: readJson(MINE) });
}
let written = null;
function pickMine() {
  const { me, buses, linked } = live.get(), mine = buses.get(me?.bus?.id) ?? null;
  if (!mine && !linked) return; // not told yet: the last one stays
  const had = live.get().mine?.trip?.id;
  live.set({ mine });
  if (had && !mine?.trip) reloadMe().catch(() => {}); // a trip that is over can be gone on with
  const sign = `${mine?.busId}:${mine?.trip?.id}:${mine?.trip?.rev}`;
  if (sign !== written) { written = sign; writeJson(MINE, mine); }
}

// ---------- the connection ----------
let socket = null, rest = null, known, drawing = null, waits = [];
const again = () => live.set({ version: live.get().version + 1 });
/** Only what the screens use. The server says how old a position is; the clock of the phone may be wrong. */
const slim = (b) => ({ ...b, seenAt: Date.now() - (b.ageMs ?? 0) });

function draw() {
  drawing = null;
  const buses = new Map(live.get().buses), list = waits;
  waits = [];
  for (const b of list) { if (b.guest && !b.trip) buses.delete(b.busId); else buses.set(b.busId, slim(b)); }
  live.set({ buses });
  pickMine();
}
function moved(list) { waits.push(...list); drawing ??= setTimeout(draw, DRAW_MS); }

function connect() {
  if (socket || !signedIn() || !isAwake()) return;
  const s = socket = io(SERVER, { auth: (cb) => token().then((t) => cb({ token: t, batch: 1 }), () => cb({ token: null })), transports: ['websocket', 'polling'], tryAllTransports: true, reconnectionDelay: 1000, reconnectionDelayMax: 10_000, timeout: 20_000 });
  s.on('connect', () => live.set({ linked: true }));
  s.on('disconnect', (why) => { live.set({ linked: false }); if (why === 'io server disconnect') { reloadMe().catch(() => {}); setTimeout(() => socket === s && s.connect(), 1500); } });
  s.on('connect_error', (e) => {
    if (e.message === 'no_entry') reloadMe().catch(() => {});
    if (!s.active) setTimeout(() => socket === s && s.connect(), 5000); // refused by the server itself: Socket.IO does not try that again
  });
  // The server names the state of its lists. The same as last time means that nothing was missed.
  const now = (v) => { if (known !== undefined && known !== v) { again(); reloadMe().catch(() => {}); } known = v; };
  s.on('config:now', now); s.on('config:changed', now);
  s.on('buses:snapshot', (list) => { waits = []; live.set({ buses: new Map(list.filter((b) => b.trip || !b.guest).map((b) => [b.busId, slim(b)])) }); pickMine(); });
  s.on('bus:update', (b) => moved([b])); s.on('bus:updates', moved);
  s.on('waiting', (waiting) => live.set({ waiting }));
  s.on('parcels', () => live.set({ cargo: live.get().cargo + 1 }));
  s.on('driver:message', (m, ack) => { ack?.(); got([m]); });
}
function close() {
  socket?.removeAllListeners(); socket?.disconnect(); socket = null;
  clearTimeout(drawing); drawing = null; waits = [];
  live.set({ linked: false });
}
/** To the server, when there is a connection. */
export const tellServer = (event, value) => { if (socket?.connected) socket.emit(event, value); };

let since = 0; // when the app went away
AppState.addEventListener('change', (now) => {
  clearTimeout(rest);
  if (now === 'background') { since = Date.now(); rest = setTimeout(close, REST_MS); return; } // Android may stop this clock: then the connection ends when it comes back
  if (now !== 'active') return;
  if (since && Date.now() - since > REST_MS) close();
  since = 0;
  if (!socket) connect(); else if (!socket.connected) { socket.disconnect(); socket.connect(); }
});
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
onSession(() => { close(); known = undefined; written = null; live.set({ expired: false }); remember(); if (signedIn()) { connect(); reloadMe().catch(() => {}); } });
remember();
/** The app is on the screen for the first time. */
export function begin() { connect(); if (signedIn()) reloadMe().catch(() => {}); }

// ---------- asking for a list ----------
/**
 * An answer of the server: first what is kept, then the new one. Asked again when the office changed something, when the app
 * comes back, and every `every` ms while it is open. `null` as the path asks nothing.
 */
export function useGet(path, { every, lasting = true, on } = {}) {
  const version = live.use((s) => s.version), linked = live.use((s) => s.linked);
  const [got_, setGot] = useState(() => ({ path, data: path && kept(path), error: null, asked: false }));
  const [turn, setTurn] = useState(0);
  const reload = useCallback(() => setTurn((n) => n + 1), []);
  useEffect(() => {
    if (!path) return undefined;
    let mine = true;
    setGot((g) => (g.path === path ? g : { path, data: kept(path), error: null, asked: false }));
    const ask = () => fresh(path, { lasting }).then((data) => mine && setGot({ path, data, error: null, asked: true }), (error) => mine && setGot((g) => ({ ...g, error, asked: true })));
    ask();
    const clock = every && setInterval(() => isAwake() && ask(), every);
    const back = AppState.addEventListener('change', (now) => now === 'active' && ask());
    return () => { mine = false; clearInterval(clock); back.remove(); };
  }, [path, version, turn, on, every, lasting, linked]);
  const right = got_.path === path;
  return { data: right ? got_.data : path && kept(path), error: right ? got_.error : null, asked: right && got_.asked, reload };
}

// ---------- routes, trips and their roads ----------
export const usual = (b) => b?.online && Date.now() - b.seenAt < SHOWN_MS;
/** The line of a trip as it is really driven, or the plain route: { name, color, stops, path, note }. */
export function useLines() {
  const routes = useGet('/routes'), board = useGet('/board', { on: live.use((s) => s.mine?.trip?.id) });
  return useMemo(() => {
    const byId = new Map((routes.data ?? []).map((r) => [r.id, r]));
    const trips = new Map((board.data?.trips ?? []).filter((t) => t.active).map((t) => [t.id, {
      id: t.routeId, trip: t.id, name: t.routeName, color: t.color, note: t.note, direction: t.direction, stops: t.stops,
      path: t.path ?? (t.custom ? null : byId.get(t.routeId)?.[t.direction === 'outgoing' ? 'back' : 'path']),
    }]));
    return { routes: routes.data, board: board.data, byId, lineOf: (bus) => trips.get(bus?.trip?.id) ?? byId.get(bus?.routeId) ?? null };
  }, [routes.data, board.data]);
}
export { pathOf };
