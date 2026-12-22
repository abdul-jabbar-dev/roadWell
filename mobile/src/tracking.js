import { useSyncExternalStore } from 'react';
import { PermissionsAndroid, Platform } from 'react-native';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import * as SecureStore from 'expo-secure-store';
import { File, Paths } from 'expo-file-system';
import { api, savedUser } from './api.js';
import { findServer } from './server.js';
import { createOutbox } from './outbox.js';
import { EXPIRED } from './useLive.js';
import { toFix, reject, refine, metres } from './gps.js';
import { t } from './i18n.js';

// The one place that reads the GPS and reports it. It runs as an Android foreground service, so it
// goes on with the screen off, in another app, and even after the app is swiped away.
// Every position and every action goes through the outbox, which keeps it until the server has it.

const TASK = 'unibus-location';
const SHARE = 'sharing'; // id of the trip this phone is sharing. Still there after a crash or an empty battery
const NET_DOWN = 'net-down'; // 'trip:time' when the internet went away
const OUTAGE_MS = 60_000;    // shorter breaks are not worth recording
const TRIP = 'trip'; // id of the trip the admin started, kept for when Android restarts the app

let state = { sharing: false, fix: null, sent: 0, sentAt: null, problem: null, rough: null, error: null, finished: false, trail: [], fixAt: null, ending: null, pending: 0, pendingStatus: undefined };
const listeners = new Set();
const set = (patch) => { state = { ...state, ...patch }; listeners.forEach((l) => l()); };
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
export const useTracking = () => useSyncExternalStore(subscribe, () => state);

let tripId = SecureStore.getItem(TRIP);
let stopping = false;
// Tester mode (tester.js) feeds made-up positions; while it does, the real GPS is ignored.
let fake = false;
export const setFake = (on) => { fake = on; };
export const isSharing = () => state.sharing;
export const forgetFix = () => set({ fix: null }); // a new starting place is not a "GPS jump"


/**
 * Tell the tracker which trip is active (null = none). When a trip disappears, the bus has arrived
 * or the admin ended it, so sharing stops by itself.
 */
export function noteTrip(id) {
  const next = id == null ? null : String(id);
  if (next === tripId) return;
  const over = tripId != null && next == null;
  tripId = next;
  next == null ? SecureStore.deleteItemAsync(TRIP) : SecureStore.setItem(TRIP, next);
  if (over && state.sharing) halt().then(() => set({ finished: true }));
}

// The waiting items live in a file, one per driver. It is written beside the old one first, so a
// phone that dies in the middle of writing does not lose what was there.
const fileOf = (id, end = '') => new File(Paths.document, `outbox-${id}.json${end}`);
const readItems = (id) => {
  for (const end of ['', '.new']) {
    try { const f = fileOf(id, end); if (f.exists) return JSON.parse(f.textSync()); } catch { /* half written: try the other */ }
  }
  return [];
};
const writeItems = (id, items) => {
  const next = fileOf(id, '.new'), file = fileOf(id);
  if (!next.exists) next.create();
  next.writeSync(JSON.stringify(items));
  if (file.exists) file.delete();
  next.moveSync(file);
};

/** What the screen needs to know about the waiting items. */
const waiting = (items) => ({
  pending: items.length,
  ending: items.find((x) => x.k === 'end')?.trip.toString() ?? null, // ended here, the server does not know yet
  pendingStatus: items.findLast((x) => x.k === 'status')?.value,
});

let box = null, boxOf = null, failed = 0, searchedAt = 0;
function outbox() {
  const id = savedUser()?.id ?? 0;
  if (box && boxOf === id) return box;
  boxOf = id;
  box = createOutbox({
    read: () => readItems(id),
    write: (items) => writeItems(id, items),
    post: (body, signal) => api('/driver/sync', { method: 'POST', body, signal }),
    onChange: (items) => set(waiting(items)),
    onSent: (res) => {
      failed = 0;
      const down = SecureStore.getItem(NET_DOWN);
      if (down) {
        SecureStore.deleteItemAsync(NET_DOWN);
        const [trip, since] = down.split(':').map(Number);
        if (Date.now() - since >= OUTAGE_MS) box.add({ k: 'net_lost', trip, ts: since }, { k: 'net_back', trip, ts: Date.now() });
      }
      set({ sent: state.sent + 1, sentAt: Date.now(), error: null });
      noteTrip(res.trip); // null after arrival: sharing stops
    },
    onError: (e) => {
      if (e.status === 429) return; // too fast, the next position tries again
      if (e.status === 0 && state.sharing && sharedTrip() && !SecureStore.getItem(NET_DOWN)) SecureStore.setItem(NET_DOWN, `${sharedTrip()}:${Date.now()}`);
      // Another Wi-Fi or a new address: look for the server again, at most twice a minute.
      if (e.status === 0 && ++failed >= 3 && Date.now() - searchedAt > 30_000) { searchedAt = Date.now(); findServer(); }
      set({ error: e.status === 401 ? EXPIRED : e.message });
    },
  });
  set(waiting(box.items));
  return box;
}

/** Send what is waiting, if there is internet. */
export const upload = () => outbox().flush();

const sharedTrip = () => Number(SecureStore.getItem(SHARE)) || null;
/** Write down something that happened on a trip, with its time. */
function note(k, trip = sharedTrip(), more) {
  if (trip != null) outbox().add({ k, trip: Number(trip), ts: Date.now(), ...more });
}

/** The bus is full, broken, etc. Said during a trip, so it is kept like everything else. */
export function reportStatus(trip, status) {
  note('status', trip, { value: status });
  return upload();
}

TaskManager.defineTask(TASK, async ({ data, error }) => {
  if (error) {
    // The GPS chip found no position in time (indoors, tunnel, just started). It tries again by itself: say so, do not call it an error.
    if (/time.?out|timed out|expired/i.test(error.message ?? '')) return set({ problem: 'searching' });
    return set({ error: error.message });
  }
  if (stopping || fake) return;
  if (!state.sharing) set({ sharing: true }); // Android restarted the app in the background
  await take(data?.locations ?? []);
});

/** Positions made by tester mode go the same way as real ones. */
export async function feed(locations) {
  if (stopping || !state.sharing) return;
  await take(locations);
}

async function take(locations) {
  const trip = sharedTrip();
  const good = [];
  for (const location of locations) {
    const raw = toFix(location);
    const why = reject(raw, state.fix);
    if (why === 'old') continue;
    if (why) { set({ problem: why, rough: raw.accuracy }); continue; }
    // A long silence means the phone had no GPS: write down from when to when.
    if (state.fix && raw.ts - state.fix.ts > 30_000 && trip != null) good.push({ k: 'gps_lost', trip, ts: state.fix.ts }, { k: 'gps_back', trip, ts: raw.ts });
    const { mocked, ...fix } = refine(raw, state.fix);
    if (trip != null) good.push({ k: 'fix', trip, ...fix });
    const end = state.trail.at(-1); // the road really driven, for the map
    const moved = !end || metres({ lat: end[0], lng: end[1] }, fix) > 10;
    set({ fix, fixAt: Date.now(), problem: null, rough: null, ...(moved && { trail: [...state.trail, [fix.lat, fix.lng]].slice(-600) }) });
  }
  if (good.length) outbox().add(...good);
  sendLive(good.findLast((x) => x.k === 'fix'));
  await upload(); // also when this reading was no good: older ones may still be waiting
}

// Location first: when older records still wait (weak or no internet a moment ago), the newest position also goes
// alone, so students see the bus where it is now. It stays in the outbox too and is stored later with the rest.
const LIVE_EVERY_MS = 3000;
let liveAt = 0;
function sendLive(fix) {
  if (!fix || outbox().items.length <= 2 || Date.now() - liveAt < LIVE_EVERY_MS) return;
  liveAt = Date.now();
  const { trip, lat, lng, ts, speed, heading, accuracy } = fix;
  api('/driver/live', { method: 'POST', body: { sentAt: Date.now(), fix: { trip, lat, lng, ts, speed, heading, accuracy } } })
    .then((res) => noteTrip(res.trip)).catch(() => {}); // the outbox reports the trouble, not this
}

export async function askPermissions() {
  const p = await Location.requestForegroundPermissionsAsync();
  if (!p.granted) throw new Error('Location permission is needed. Allow it for MIU Driver in the phone settings.');
  if (p.android?.accuracy && p.android.accuracy !== 'fine') throw new Error('Choose "Precise" location for MIU Driver in the phone settings.');
  // The notification shows that sharing is on. Tracking works without it, so a "no" is fine.
  if (Platform.Version >= 33) await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS');
  await Location.enableNetworkProviderAsync().catch(() => {}); // Android's own "improve accuracy" dialog
  if (!(await Location.hasServicesEnabledAsync())) throw new Error('Turn on Location (GPS) on this phone.');
}

/** `name` is the route, shown in the notification. `trip` is its id. `again`: go on, keep what was driven. */
export async function start(name, trip, again = false) {
  await askPermissions();
  stopping = false;
  set({ fix: null, fixAt: Date.now(), sent: 0, sentAt: null, problem: null, rough: null, error: null, finished: false, ...(!again && { trail: [] }) });
  SecureStore.setItem(SHARE, String(trip)); // before the first position arrives: each one carries it
  await Location.startLocationUpdatesAsync(TASK, {
    accuracy: Location.Accuracy.High, // still GPS, but it gives up less often than BestForNavigation indoors and under trees
    timeInterval: 2000,
    distanceInterval: 0, // report while parked too, so a waiting bus stays online
    foregroundService: {
      notificationTitle: name ? t('MIU Driver: {name}', { name }) : t('MIU Driver trip in progress'),
      notificationBody: t('Trip is running. Sharing the bus location. Tap to open.'),
      notificationColor: '#137c41',
      killServiceOnDestroy: false,
    },
  });
  set({ sharing: true });
}

/** A break: the GPS stops, the trip stays. Without internet the others see the bus go offline by itself. */
export async function pause() {
  stopping = true;
  note('pause');
  await halt();
  await upload();
}

/** Stop the GPS on this phone only. What is waiting stays, and is sent later. */
export async function halt() {
  stopping = true;
  if (await Location.hasStartedLocationUpdatesAsync(TASK)) await Location.stopLocationUpdatesAsync(TASK);
  await SecureStore.deleteItemAsync(SHARE);
  set({ sharing: false, fix: null, problem: null, rough: null, error: null });
}

/** End the trip for everyone. Without internet it ends on this phone now, and the server is told later. */
export async function endTrip(trip, { finished = true } = {}) {
  stopping = true;
  note('end', trip); // behind the positions still waiting, so the server gets those first
  await halt();
  await upload();
  noteTrip(null);
  set({ finished });
}

/** The phone was switched off or Android closed the app during a trip: go on, with or without internet. */
export async function restart() {
  const trip = sharedTrip();
  if (trip == null || state.sharing || stopping || (await Location.hasStartedLocationUpdatesAsync(TASK))) return;
  note('restarted', trip);
  await start(null, trip, true);
}

/** After the app is reopened: is the service still running? */
export async function resume() {
  if (!state.sharing && !stopping && (await Location.hasStartedLocationUpdatesAsync(TASK))) set({ sharing: true });
}
