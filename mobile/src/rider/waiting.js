// "I am waiting here", and being on a bus. The office and the drivers see how many wait at a stop. The server decides from the
// places of the phone and the bus whether both go together (server/src/riders.js); this file only sends what it needs for that:
// nothing while no bus is near, every five seconds beside one, and seldom again once it is sure. By hand is always possible.
import { api, kept } from '../common/api.js';
import { metres } from '../common/line.js';
import { safe } from '../common/disk.js';
import { liveNow, usual } from '../common/live.js';
import { getPrefs, setPref } from '../common/prefs.js';
import { createStore, isAwake } from '../common/store.js';
import { troubleOf } from '../common/words.js';
import { find, fresh, hereNow } from './here.js';
import { besideBus } from './pick.js';

const TICK_MS = 5000, QUIET_MS = 45_000; // QUIET: only "still here"
const CLOSE_M = 600;                     // who waits: from here on it must be noticed
const AWAY_MS = 40_000;                  // no bus beside me for so long: nothing to find out any more
const NOT_ON_MS = 5 * 60_000;            // as long as the server leaves that bus out
/** Where I wait for `tripId`: at a stop, or at `spot` { lat, lng } on the road. `ride`: { busId, busName, tripId, sure } when I am on a bus. */
const NOWHERE = { stopId: null, spot: null, tripId: null };
const store = createStore({ ...NOWHERE, ride: null, busy: false, error: '' });
/** The server knows who is on a bus. This copy is only for the moment until it has answered, or when there is no net. */
const KEPT = 'ride', KEPT_MS = 12 * 3_600_000;
let wrote = null;
/** How often I rode each route: of trips that are equally near, mine come first. It stays on this phone. */
function ridden(tripId) { const id = kept('/board')?.trips?.find((x) => x.id === tripId)?.routeId, { used = {} } = getPrefs(); if (id != null) setPref({ used: { ...used, [id]: (used[id] ?? 0) + 1 } }); }
const setRide = (ride, more = {}) => {
  store.set({ ride, ...more });
  if ((ride?.tripId ?? null) === wrote) return;
  wrote = ride?.tripId ?? null;
  if (ride) ridden(ride.tripId);
  if (ride) safe.set(KEPT, { ride, at: Date.now() }); else safe.drop(KEPT);
};
const waits = () => { const { stopId, spot } = store.get(); return stopId != null || !!spot; };
export const useWaiting = store.use;
export const riding = () => !!store.get().ride;
/** The trip I was on: nobody has to hurry for that one again. */
export const rodeOn = (tripId) => tripId != null && tripId === rode;
let clock = null, sentAt = 0, known = false, beside = 0, seen = 0, not = null, asked = 0, rode = null; // beside: when a bus was last beside me; seen: how many times in a row

const placed = () => { const { at } = hereNow(); return at && !at.manual && fresh() ? at : null; };
const body = (at) => ({ lat: at.lat, lng: at.lng, accuracy: Math.round(at.accuracy) });
const running = () => [...liveNow().buses.values()].filter((b) => b.trip && !b.waiting && b.lat != null && usual(b) && !(not && not.busId === b.busId && Date.now() < not.until));
const forget = () => { if (known) { known = false; api('/here', { method: 'DELETE' }).catch(() => {}); } };
const placeOf = (o) => ({ stopId: o?.stopId ?? null, spot: o?.spot ?? null, tripId: o?.tripId ?? null });
const rideOf = (out) => ({ busId: out.busId, busName: out.busName, tripId: out.tripId, sure: out.sure });

async function tick() {
  if (!isAwake()) { seen = 0; return; }
  const { ride } = store.get(), at = placed(), buses = running(), now = Date.now();
  if (ride) {
    const bus = liveNow().linked && liveNow().buses.get(ride.busId);
    if ((bus && bus.trip?.id !== ride.tripId) || liveNow().over.includes(ride.tripId)) { setRide(null); forget(); return; } // its trip is over
  }
  const near = !!at && !ride && besideBus(at, buses);
  seen = near ? seen + 1 : 0;
  if (seen > 1) beside = now; // a bus that only drives past costs nothing
  if (!at) return;
  const looking = now - beside < AWAY_MS;
  if (!waits() && !ride && !looking) return forget();
  const mine = ride && buses.find((b) => b.busId === ride.busId), often = ride ? !ride.sure || (mine && metres(at, mine) > 100) : looking || buses.some((b) => metres(at, b) < CLOSE_M);
  if (now - sentAt < (often ? TICK_MS : QUIET_MS) - 500) return;
  sentAt = now;
  const mark = ++asked;
  try {
    const out = await api('/here', { method: 'POST', body: { ...body(at), waiting: waits() } });
    if (mark !== asked) return; // something was pressed meanwhile
    known = true;
    if (out.state === 'onboard') { rode = out.tripId; setRide(rideOf(out), NOWHERE); }
    else if (ride) { if (!ride.sure) rode = null; setRide(null, placeOf(out)); } // got off, or the bus left without me: then I still wait
  } catch { /* the next one tells it */ }
}
const run = () => { clock ??= setInterval(tick, TICK_MS); };
const press = async (work, wrong = { 409: 'notThere' }) => { asked++; store.set({ busy: true, error: '' }); let ok = true; try { await work(); } catch (e) { ok = false; store.set({ error: wrong[e.code] ?? wrong[e.status] ?? troubleOf(e) }); } store.set({ busy: false }); return ok; };

/** `place`: { tripId, stopId } or { tripId, lat, lng }, from waitPoint() or tripTo(). Null: I do not wait any more. */
export const wait = (place) => press(async () => {
  const spot = place && place.stopId == null ? { lat: place.lat, lng: place.lng } : null;
  const { tripId } = await api('/waiting', { method: 'POST', body: !place ? { stopId: null } : { tripId: place.tripId, ...(spot ? { spot } : { stopId: place.stopId }) } });
  setRide(null, placeOf(place && { stopId: place.stopId, spot, tripId }));
  sentAt = 0;
  if (place) { find().catch(() => {}); tick(); } else forget();
}, { 404: 'noTripNow', 409: 'offRoad', went_by: 'wentHere' });
/** "I am on this bus", by hand. Works without the location too. */
export const board = (bus) => press(async () => {
  const at = placed(), out = await api('/here/board', { method: 'POST', body: { busId: bus.busId, ...(at && body(at)) } });
  not = null; rode = out.tripId; known = true; sentAt = Date.now();
  setRide(rideOf(out), NOWHERE);
});
/** `why`: 'off', I got off; 'wrong', this is not my bus. The server does not count me on it again for five minutes. */
export const notOn = (why) => press(async () => {
  const { ride } = store.get();
  await api('/here/missed', { method: 'POST', body: { why } });
  not = ride && { busId: ride.busId, until: Date.now() + NOT_ON_MS };
  beside = 0; rode = null; setRide(null); forget();
});
export const calm = () => store.set({ error: '' });
/** The server counts nobody at my stop any more: a bus has been there, so I do not wait any longer either. */
export function counted(waiting) { const { stopId } = store.get(); if (stopId != null && !waiting[stopId]) store.set(NOWHERE); }
/** The server says so itself: the bus has been where I stood, or its trip is over. */
export const waited = () => store.set(NOWHERE);
/** After the app was closed or had no net, or when the driver ticked my seat: what does the server say? */
let lately = 0;
export async function askAgain(sure = true) {
  if (!sure && Date.now() - lately < 3000) return;
  lately = Date.now();
  try {
    const mark = asked, [mine, here] = await Promise.all([api('/waiting'), api('/here')]);
    if (mark !== asked) return;
    if (here.state === 'onboard') { known = true; rode = here.tripId; setRide(rideOf(here), NOWHERE); } else setRide(null, placeOf(mine));
  } catch { /* with the next connection */ }
}
export function rememberWaiting() {
  run();
  const had = safe.get(KEPT);
  if (had && Date.now() - had.at < KEPT_MS) { known = true; rode = wrote = had.ride.tripId; store.set({ ride: had.ride }); }
  return askAgain();
}
export function forgetWaiting() { clearInterval(clock); clock = null; asked++; known = false; beside = 0; not = null; rode = null; setRide(null, { ...NOWHERE, error: '' }); }
