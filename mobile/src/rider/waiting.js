// "I am waiting here", and being on a bus. The office and the drivers see how many wait at a stop. The server decides from the
// places of the phone and the bus whether both go together (server/src/riders.js); this file only sends what it needs for that:
// nothing while no bus is near, every five seconds beside one, and seldom again once it is sure. By hand is always possible.
import { api } from '../common/api.js';
import { metres } from '../common/line.js';
import { liveNow, usual } from '../common/live.js';
import { createStore, isAwake } from '../common/store.js';
import { troubleOf } from '../common/words.js';
import { find, fresh, hereNow } from './here.js';
import { besideBus } from './pick.js';

const TICK_MS = 5000, QUIET_MS = 45_000; // QUIET: only "still here"
const CLOSE_M = 600;                     // who waits: from here on it must be noticed
const AWAY_MS = 40_000;                  // no bus beside me for so long: nothing to find out any more
const NOT_ON_MS = 5 * 60_000;            // as long as the server leaves that bus out
/** `stopId`: where I wait. `ride`: { busId, busName, tripId, sure } when I am on a bus. */
const store = createStore({ stopId: null, ride: null, busy: false, error: '' });
export const useWaiting = store.use;
export const riding = () => !!store.get().ride;
/** The trip I was on: nobody has to hurry for that one again. */
export const rodeOn = (tripId) => tripId != null && tripId === rode;
let clock = null, sentAt = 0, known = false, beside = 0, seen = 0, not = null, asked = 0, rode = null; // beside: when a bus was last beside me; seen: how many times in a row

const placed = () => { const { at } = hereNow(); return at && !at.manual && fresh() ? at : null; };
const body = (at) => ({ lat: at.lat, lng: at.lng, accuracy: Math.round(at.accuracy) });
const running = () => [...liveNow().buses.values()].filter((b) => b.trip && !b.waiting && b.lat != null && usual(b) && !(not && not.busId === b.busId && Date.now() < not.until));
const forget = () => { if (known) { known = false; api('/here', { method: 'DELETE' }).catch(() => {}); } };
const rideOf = (out) => ({ busId: out.busId, busName: out.busName, tripId: out.tripId, sure: out.sure });

async function tick() {
  if (!isAwake()) { seen = 0; return; }
  const { stopId, ride } = store.get(), at = placed(), buses = running(), now = Date.now();
  if (ride) {
    const bus = liveNow().linked && liveNow().buses.get(ride.busId);
    if (bus && bus.trip?.id !== ride.tripId) { store.set({ ride: null }); forget(); return; } // its trip is over
  }
  const near = !!at && !ride && besideBus(at, buses);
  seen = near ? seen + 1 : 0;
  if (seen > 1) beside = now; // a bus that only drives past costs nothing
  if (!at) return;
  const looking = now - beside < AWAY_MS;
  if (stopId == null && !ride && !looking) return forget();
  const mine = ride && buses.find((b) => b.busId === ride.busId), often = ride ? !ride.sure || (mine && metres(at, mine) > 100) : looking || buses.some((b) => metres(at, b) < CLOSE_M);
  if (now - sentAt < (often ? TICK_MS : QUIET_MS) - 500) return;
  sentAt = now;
  const mark = ++asked;
  try {
    const out = await api('/here', { method: 'POST', body: { ...body(at), waiting: stopId != null } });
    if (mark !== asked) return; // something was pressed meanwhile
    known = true;
    if (out.state === 'onboard') { rode = out.tripId; store.set({ ride: rideOf(out), stopId: null }); }
    else if (ride) { if (!ride.sure) rode = null; store.set({ ride: null, stopId: out.stopId ?? null }); } // got off, or the bus left without me: then I still wait
  } catch { /* the next one tells it */ }
}
const run = () => { clock ??= setInterval(tick, TICK_MS); };
const press = async (work) => { asked++; store.set({ busy: true, error: '' }); let ok = true; try { await work(); } catch (e) { ok = false; store.set({ error: e.status === 409 ? 'notThere' : troubleOf(e) }); } store.set({ busy: false }); return ok; };

export const wait = (stopId) => press(async () => {
  await api('/waiting', { method: 'POST', body: { stopId } });
  store.set({ stopId, ride: null });
  sentAt = 0;
  if (stopId != null) { find().catch(() => {}); tick(); } else forget();
});
/** "I am on this bus", by hand. Works without the location too. */
export const board = (bus) => press(async () => {
  const at = placed(), out = await api('/here/board', { method: 'POST', body: { busId: bus.busId, ...(at && body(at)) } });
  not = null; rode = out.tripId; known = true; sentAt = Date.now();
  store.set({ ride: rideOf(out), stopId: null });
});
/** Counted on a bus I am not on, or got off it. The server does not count me on it again for five minutes. */
export const notOn = () => press(async () => {
  const { ride } = store.get();
  await api('/here/missed', { method: 'POST' });
  not = ride && { busId: ride.busId, until: Date.now() + NOT_ON_MS };
  beside = 0; rode = null; store.set({ ride: null }); forget();
});
export const calm = () => store.set({ error: '' });
/** The server counts nobody at my stop any more: a bus has been there, so I do not wait any longer either. */
export function counted(waiting) { const { stopId } = store.get(); if (stopId != null && !waiting[stopId]) store.set({ stopId: null }); }
/** After the app was closed: does the server still count me? */
export async function rememberWaiting() {
  run();
  try {
    const mark = asked, [{ stopId }, here] = await Promise.all([api('/waiting'), api('/here')]);
    if (mark !== asked) return;
    if (here.state === 'onboard') { known = true; store.set({ ride: rideOf(here), stopId: null }); } else if (stopId != null) store.set({ stopId });
  } catch { /* later */ }
}
export function forgetWaiting() { clearInterval(clock); clock = null; asked++; known = false; beside = 0; not = null; rode = null; store.set({ stopId: null, ride: null, error: '' }); }
