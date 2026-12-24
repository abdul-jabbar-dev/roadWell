// The trip that this phone drives, from Start to the end. The GPS runs in an Android foreground service: it goes on with the
// screen off, in another app, after the app is swiped away, and after Android had to restart it.
// Every position and everything the driver does goes through the outbox, which keeps it until the server has it.
import { AppState } from 'react-native';
import * as Location from 'expo-location';
import * as Network from 'expo-network';
import * as TaskManager from 'expo-task-manager';
import { api, ApiError, signedIn, sweep } from '../common/api.js';
import { createFilter, createTrail, due, packed, toFix } from './gps.js';
import { createOutbox } from './outbox.js';
import { createStore, isAwake } from '../common/store.js';
import { lineFile, safe } from '../common/disk.js';
import { askToTell, got, quiet, receipts, ring } from './alerts.js';
import { getPrefs } from '../common/prefs.js';
import { wordsOf } from './words.js';

const TASK = 'routewell-location', SHARE = 'share', DOWN = 'net-down'; // SHARE: the trip that is driven. Still there after a crash or an empty battery
const ROUGH_MS = 20_000;     // only rough readings for this long: the phone does not know where it is
const OUTAGE_MS = 60_000;    // shorter breaks are not worth writing down
const SOS_MS = 5000;

const FIRST = {
  sharing: false, trip: null, startedAt: null, fix: null, trail: [],
  weak: null, why: null,     // error radius (m) and reason, while there is no good position
  net: true, pending: 0, ending: null, // the trip that ended here while the server does not know
  finished: false, expired: false, status: undefined, report: undefined, // said here, not confirmed yet; undefined: nothing
  skipped: null,             // { trip, ids }: stops left out here, before the server says so too
  sos: 'idle',               // idle, sending, waiting, sent, failed
};
const drive = createStore(FIRST);
export const useDrive = drive.use, driving = drive.get;

const filter = createFilter(), trail = createTrail();
let sent = null, rough = null, stopping = false, made = false; // made: the tester makes the positions
let sosAt = 0;

// ---------- what waits ----------
let box = null, boxOf = null;
function outbox() {
  const id = signedIn()?.id ?? boxOf ?? 0; // a login that ended does not lose what waits
  if (box && boxOf === id) return box;
  boxOf = id;
  box = createOutbox({
    disk: lineFile(`outbox-${id}.jsonl`),
    async post(items, signal) {
      const news = receipts.next(), answer = await api('/driver/sync', { method: 'POST', signal, body: { sentAt: Date.now(), items, ...news.body } });
      news.done();
      if (answer?.messages) receipts.came(answer.messages.map((m) => m.id));
      return answer;
    },
    first: (fix, signal) => api('/driver/live', { method: 'POST', signal, body: { sentAt: Date.now(), fix: { trip: fix.trip, ...packed(fix) } } }).catch((e) => { if (!e.status || e.status === 401) throw e; }),
    onChange: (items) => drive.set(told(items)),
    onSent: heard,
    onError(e) {
      if (e.status === 401) return drive.set({ expired: true });
      if (e.status) return; // the server is busy or being renewed: it is kept and sent again
      const { sharing, trip } = drive.get();
      if (sharing && !safe.get(DOWN)) safe.set(DOWN, { trip, at: Date.now() });
      if (box.age > 8000) drive.set({ net: false });
    },
  });
  drive.set(told(box.items));
  return box;
}
const told = (items) => ({
  pending: items.length, ending: items.findLast((x) => x.k === 'end')?.trip ?? null,
  status: items.findLast((x) => x.k === 'status')?.value,
});
function heard({ trip, messages }) {
  drive.set({ net: true, expired: false });
  const down = safe.get(DOWN);
  if (down) {
    safe.drop(DOWN);
    if (Date.now() - down.at >= OUTAGE_MS) outbox().add([{ k: 'net_lost', trip: down.trip, ts: down.at }, { k: 'net_back', trip: down.trip, ts: Date.now() }], true);
  }
  got(messages);
  const { sharing, trip: mine, report, startedAt } = drive.get();
  // The vehicle arrived, or the office ended the trip or gave it to somebody else. An answer to a question from before Start says nothing.
  if (sharing && trip !== mine && Date.now() - startedAt > 3000) return void over();
  if (report !== undefined && sharing) sendReport(report);
}

/** The clock of everything here: every position is one tick, and while the app is open there is one every two seconds. */
export function tick(soon = false) {
  sweep();
  ring();
  const b = outbox(), { sharing, sos } = drive.get();
  if (sos === 'waiting' && Date.now() - sosAt > SOS_MS) callForHelp();
  return b.items.length || (soon && sharing) ? b.flush({ soon, ask: soon && sharing }) : Promise.resolve();
}
setInterval(() => { if (isAwake()) tick(); }, 2000);
AppState.addEventListener('change', (now) => (now === 'active' ? tick(true) : outbox().keep()));
let was = null;
Network.addNetworkStateListener(({ type, isConnected }) => {
  const now = isConnected ? type : null, back = now && now !== was;
  was = now;
  if (back) tick(true); // the internet is back, or it is another one
});

// ---------- where we are ----------
function take(locations) {
  const { sharing, trip } = drive.get(), items = [];
  if (!sharing || trip == null) return;
  let patch = null, event = false;
  for (const location of locations) {
    const before = filter.last, { fix, why, gap } = filter.take(toFix(location));
    if (why === 'old' || why === 'jump') continue;
    if (why) {
      const { accuracy } = location.coords;
      rough ??= Date.now();
      // One bad reading is nothing to worry a driver with.
      if (why === 'fake' || !before || Date.now() - rough > ROUGH_MS) patch = { ...patch, why, weak: Math.round(accuracy ?? 9999) };
      continue;
    }
    rough = null;
    if (gap) { event = true; items.push({ k: 'gps_lost', trip, ts: before.ts }, { k: 'gps_back', trip, ts: fix.ts }); }
    trail.add(fix);
    patch = { ...patch, fix, why: null, weak: null };
    if (due(fix, sent)) { sent = fix; items.push({ k: 'fix', trip, ...packed(fix) }); }
  }
  if (patch) drive.set({ ...patch, trail: trail.points });
  if (items.length) outbox().add(items, event);
}

TaskManager.defineTask(TASK, async ({ data, error }) => {
  if (stopping || made) return;
  if (!drive.get().sharing && !again()) return void Location.stopLocationUpdatesAsync(TASK).catch(() => {}); // there is no trip any more
  if (!error) take(data?.locations ?? []); // no position in time (a tunnel, indoors): the GPS goes on trying by itself
  await tick();
});
/** Positions of the tester go the same way as real ones. `jump`: it was put somewhere else. */
export function feed(locations, jump) { if (jump) filter.forget(); take(locations); return tick(); }
export const makePlaces = (on) => { made = on; filter.forget(); };

/** Android started the app again in the middle of a trip. */
function again() {
  const s = safe.get(SHARE);
  if (s?.trip == null) return false;
  drive.set({ sharing: true, trip: s.trip, startedAt: s.at, finished: false });
  return true;
}

// ---------- start and end ----------
/** Throws an error with a `key` for what the driver has to allow first. `quietly`: without asking anything. */
export async function mayLocate(quietly = false) {
  const p = quietly ? await Location.getForegroundPermissionsAsync() : await Location.requestForegroundPermissionsAsync();
  if (!p.granted) throw new ApiError('No permission', 403, { key: 'gpsDenied' });
  if (p.android?.accuracy && p.android.accuracy !== 'fine') throw new ApiError('Not precise', 403, { key: 'precise' });
  if (await Location.hasServicesEnabledAsync()) return;
  if (!quietly) await Location.enableNetworkProviderAsync().catch(() => {}); // Android's own "turn on" window
  if (!(await Location.hasServicesEnabledAsync())) throw new ApiError('Location is off', 403, { key: 'gpsOff' });
}

/** `name`: the route, for the line that Android shows while it runs. */
export async function start(trip, name, { goesOn = false, quietly = false } = {}) {
  if (!made) await mayLocate(quietly);
  if (!quietly) await askToTell(); // it works without, so a "no" is fine
  stopping = false;
  filter.forget(); sent = rough = null;
  if (!goesOn) trail.clear();
  const startedAt = (goesOn && safe.get(SHARE)?.at) || Date.now();
  safe.set(SHARE, { trip, name, at: startedAt }); // before the first position arrives
  drive.set({ ...FIRST, ...told(outbox().items), sharing: true, trip, startedAt, trail: trail.points });
  if (made) return;
  const t = wordsOf(getPrefs().lang);
  try {
    await Location.startLocationUpdatesAsync(TASK, {
      accuracy: Location.Accuracy.High, // the GPS itself; "for navigation" gives up more often under trees and between houses
      timeInterval: 2000, distanceInterval: 0, // also while standing, so that a waiting vehicle stays on the map
      foregroundService: { notificationTitle: name ? `${t.running}: ${name}` : t.running, notificationBody: t.runningMore, notificationColor: '#5666b0', killServiceOnDestroy: false },
    });
  } catch (e) { safe.drop(SHARE); drive.set({ sharing: false, trip: null }); throw e; }
  // The phone often knows already where it is: the office sees the start at once, not after the GPS has found its satellites.
  const last = await Location.getLastKnownPositionAsync({ maxAge: 30_000, requiredAccuracy: 50 }).catch(() => null);
  if (last && !filter.last) { take([last]); tick(true); }
}

/** The GPS stops on this phone. What waits stays and is still sent. */
async function halt(patch) {
  stopping = true;
  safe.drop(SHARE); safe.drop(DOWN);
  drive.set({ sharing: false, trip: null, startedAt: null, fix: null, weak: null, why: null, report: undefined, sos: 'idle', ...patch });
  quiet();
  outbox().keep();
  if (await Location.hasStartedLocationUpdatesAsync(TASK).catch(() => false)) await Location.stopLocationUpdatesAsync(TASK).catch(() => {});
}
const over = () => halt({ finished: true });

/** Ends the trip. Without internet it ends on this phone now, and the server hears of it later. */
export async function end() {
  const { trip } = drive.get();
  if (trip != null) outbox().add([{ k: 'end', trip, ts: Date.now() }], true); // behind the positions, so that the server gets those first
  await over();
  await outbox().flush({ soon: true });
}
/** Before somebody logs out. */
export async function leave() { if (drive.get().sharing) await end(); box = null; drive.set(FIRST); trail.clear(); }

/** After the app was opened: a trip that was running goes on. */
export async function wake() {
  const s = safe.get(SHARE);
  outbox();
  if (s?.trip == null || drive.get().sharing) return;
  if (await Location.hasStartedLocationUpdatesAsync(TASK).catch(() => false)) { stopping = false; again(); return; }
  outbox().add([{ k: 'restarted', trip: s.trip, ts: Date.now() }], true);
  await start(s.trip, s.name, { goesOn: true, quietly: true });
}

// ---------- what the driver says ----------
/** 'broken', 'empty', 'seats', 'full' or null. Kept like the positions, so it also arrives after a time without internet. */
export function sayStatus(trip, value) {
  outbox().add([{ k: 'status', trip, ts: Date.now(), value }], true);
  return outbox().flush({ soon: true });
}
/** This stop is left out: the next one is on. It also works without internet. */
export function skipStop(trip, id) {
  const { skipped } = drive.get();
  drive.set({ skipped: { trip, ids: [...(skipped?.trip === trip ? skipped.ids : []), id] } });
  outbox().add([{ k: 'skip', trip, ts: Date.now(), value: id }], true);
  return outbox().flush({ soon: true });
}
/** What is still ahead of a trip. */
export const aheadOf = (trip, etas, skipped) => (skipped?.trip === trip ? (etas ?? []).filter((e) => !skipped.ids.includes(e.stopId)) : etas ?? []);
/** 'jam', 'accident' or null. */
export function sayReport(kind) { drive.set({ report: kind }); return sendReport(kind); }
let telling = false;
async function sendReport(kind) {
  if (telling) return;
  telling = true;
  try { await api('/driver/report', { method: 'POST', body: { kind } }); } catch (e) { if (!e.status || e.status >= 500) { telling = false; return; } } // tried again after the next position
  telling = false;
  if (drive.get().report === kind) drive.set({ report: undefined }); else if (drive.get().report !== undefined) sendReport(drive.get().report);
}
/** Tried again until it gets there. */
export async function callForHelp() {
  sosAt = Date.now();
  if (drive.get().sos !== 'waiting') drive.set({ sos: 'sending' });
  try { await api('/driver/sos', { method: 'POST', ms: 10_000 }); drive.set({ sos: 'sent' }); } catch (e) { drive.set({ sos: e.status && e.status < 500 && e.status !== 429 ? 'failed' : 'waiting' }); }
}
