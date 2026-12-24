// "I am waiting here": the office and the drivers see how many wait at a stop. With the location allowed the server also notices
// when the rider got on, so that nobody has to press anything then. The place is sent only while the rider waits or rides.
import { api } from '../common/api.js';
import { metres } from '../common/line.js';
import { liveNow, usual } from '../common/live.js';
import { createStore, isAwake } from '../common/store.js';
import { troubleOf } from '../common/words.js';
import { find, hereNow } from './here.js';

const CLOSE_M = 600, EVERY_MS = 5000; // a bus is close: getting on it must be noticed
const QUIET_MS = 45_000;              // no bus close: only "still here"
const BOARDING_MS = 3 * 60_000;
/** `stopId`: where I wait. `ride`: { busId, busName } when I am on a bus. */
const store = createStore({ stopId: null, ride: null, busy: false, error: '' });
export const useWaiting = store.use;
let clock = null, sentAt = 0, known = false, until = 0; // until: the bus has come, so for a while it is watched whether I get on

const placed = () => { const { at } = hereNow(); return at && !at.manual ? at : null; };
const busClose = (at) => [...liveNow().buses.values()].some((b) => b.trip && b.lat != null && usual(b) && metres(at, b) < CLOSE_M);
const over = () => { clearInterval(clock); clock = null; until = 0; if (known) { known = false; api('/here', { method: 'DELETE' }).catch(() => {}); } };

async function tell() {
  const { stopId, ride } = store.get(), at = placed();
  if (stopId == null && !ride && Date.now() > until) return over();
  if (!at || !isAwake() || Date.now() - sentAt < (busClose(at) && !ride ? EVERY_MS : QUIET_MS) - 500) return;
  sentAt = Date.now();
  try {
    const out = await api('/here', { method: 'POST', body: { lat: at.lat, lng: at.lng, waiting: stopId != null } });
    known = true;
    if (!clock) { over(); return; } // stopped while it was on its way
    if (out.state === 'onboard') store.set({ ride: { busId: out.busId, busName: out.busName }, stopId: null });
    else if (ride) { store.set({ ride: null }); over(); }
  } catch { /* the next one tells it */ }
}
const run = () => { clock ??= setInterval(tell, EVERY_MS); sentAt = 0; tell(); };

export async function wait(stopId) {
  store.set({ busy: true, error: '' });
  try {
    await api('/waiting', { method: 'POST', body: { stopId } });
    store.set({ stopId, ride: null });
    if (stopId != null) { run(); find().catch(() => {}); } else over();
  } catch (e) { store.set({ error: troubleOf(e) }); }
  store.set({ busy: false });
}
/** Counted on a bus I am not on. The server does not count me on it again for five minutes. */
export async function notOn() {
  store.set({ busy: true, error: '' });
  try { await api('/here/missed', { method: 'POST' }); store.set({ ride: null }); over(); } catch (e) { store.set({ error: troubleOf(e) }); }
  store.set({ busy: false });
}
/** The server counts nobody at my stop any more: a bus has been there, so I do not wait any longer either. */
export function counted(waiting) { const { stopId } = store.get(); if (stopId != null && !waiting[stopId]) { until = Date.now() + BOARDING_MS; store.set({ stopId: null }); } }
/** After the app was closed: does the server still count me? */
export async function rememberWaiting() { try { const { stopId } = await api('/waiting'); if (stopId != null && store.get().stopId == null) { store.set({ stopId }); run(); } } catch { /* later */ } }
export function forgetWaiting() { clearInterval(clock); clock = null; known = false; until = 0; store.set({ stopId: null, ride: null, error: '' }); }
