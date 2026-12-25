// What a driver's phone saved and sends here: positions (with time and speed) and things that happened.
// Online that is one position at a time; after a time without internet it is the whole backlog, oldest first.
import { all, run } from './db.js';
import { haversine } from './geo.js';
import { activeTrip, ingest, backfill, setPaused, setStatus, skipStop, closeTrip, lastSeen, statusTime, tripOfDriver, validFix } from './tracking.js';

export const MAX_ITEMS = 200;
const EVENTS = new Set(['pause', 'status', 'skip', 'end', 'net_lost', 'net_back', 'gps_lost', 'gps_back', 'restarted']);
const STATUSES = new Set(['empty', 'seats', 'full', 'broken']);
const num = (x) => (Number.isFinite(x) ? x : null);

// Every position is used (stops, arrival, live map) but few are stored: enough to draw where the bus went.
const EVERY_M = 150;           // one point per this much road
const PARKED_MS = 5 * 60_000;  // and one now and then while standing
const STANDS = 1, STOOD_M = 30; // m/s, m: where it comes to a stop, so that the time it stood is told at the right spot
const FASTER = 1;              // m/s: a new top speed is always kept
const KEEP_DAYS = 30;
const trips = new Map();       // trip id -> { driver, seen: newest time of this driver's phone that was handled, kept: last stored point, top }
let cleaned = 0;

// Which of two positions is newer is told by the phone's own clock. When they arrived says nothing: on slow internet the
// older ones can need seconds longer, and the bus on the map would jump back to them.
const shown = new Map();       // bus id -> { trip, driver, ts: phone time of the newest position on the map }
const show = (busId, trip, driver, ts) => { if (Number.isSafeInteger(ts)) shown.set(busId, { trip, driver, ts }); else shown.delete(busId); };
/** How long after the position on the map this was; below 0 is before it. `at`: its time by our clock, for when another phone sent that one. */
function after(busId, driver, x, at) {
  const s = shown.get(busId);
  return s?.trip === x.trip && s.driver === driver ? x.ts - s.ts : at - lastSeen(busId);
}

// How far a phone's clock is from ours: arrival minus sending, of its quickest request so far. That still has the way of
// this one request in it, but not the seconds that a big batch takes on slow internet.
const clocks = new Map();      // driver id -> ms
const CLOCK_SET_MS = 60_000;   // no request takes this much longer than another: somebody set the clock of the phone
function clockOf(driverId, sentAt) {
  if (!Number.isFinite(sentAt)) return 0;
  const now = Date.now() - sentAt, best = clocks.get(driverId);
  if (best != null && now >= best && now - best < CLOCK_SET_MS) return best;
  if (best != null && Math.abs(now - best) >= CLOCK_SET_MS) clockWasSet(driverId);
  if (clocks.size > 5000) clocks.clear();
  clocks.set(driverId, now);
  return now;
}
/**
 * When something of a trip was, by our clock. Never before that trip: a phone first sends the place that it knew already, from
 * some seconds before Start, and with that time the log of the trip would begin before the trip and belong to no trip at all.
 */
const within = (at, trip, now) => Math.min(Math.max(at, Number(trip.created_at)), now);

/**
 * The phone's clock was set (back or forward). Its times before and after say nothing about each other any more: what was
 * newest by the old clock is forgotten, so that the later positions are not all thrown away as 'older'.
 */
function clockWasSet(driverId) {
  for (const [busId, s] of shown) if (s.driver === driverId) shown.delete(busId);
  for (const t of trips.values()) if (t.driver === driverId) t.seen = 0;
}

const memoryOf = (trip) => trips.get(trip) ?? { seen: 0, kept: null, top: 0 };

/** Choose the positions worth a database row. Changes `memory`, a copy that counts only after everything is saved. */
function worthKeeping(x, memory) {
  const t = memory.get(x.trip), speed = num(x.speed) ?? 0;
  const far = t.kept ? haversine(t.kept, x) : 0, stops = x.speed != null && speed < STANDS && !t.stands && far > STOOD_M;
  if (t.kept && x.at - t.kept.at < PARKED_MS && far < EVERY_M && speed < t.top + FASTER && !stops) return false;
  t.kept = x;
  t.stands = x.speed != null && speed < STANDS;
  t.top = Math.max(t.top, speed);
  return true;
}

/** The same record for a position that came in live, by the web page or an old app. A few rows per kilometre. */
export function keepLive(trip, busId, fix) {
  if (!trip) return shown.delete(busId);
  show(busId, Number(trip.id), trip.driver_id, fix.ts);
  const at = Date.now(), id = Number(trip.id), x = { trip: id, at, lat: fix.lat, lng: fix.lng, speed: fix.speed };
  if (!trips.has(id)) trips.set(id, { seen: 0, kept: null, top: 0 });
  if (!worthKeeping(x, trips)) return;
  insertNew('trip_path', ['trip_id', 'bus_id', 'phone_ts', 'ts', 'lat', 'lng', 'speed'], [{ trip_id: id, bus_id: busId, phone_ts: Number.isSafeInteger(fix.ts) ? fix.ts : at, ts: at, lat: fix.lat, lng: fix.lng, speed: num(fix.speed) }])
    .catch((e) => console.error('[sync]', e.message));
}

/** Insert in one statement; rows already there (sent twice) are skipped. */
async function insertNew(table, columns, rows) {
  if (!rows.length) return;
  const marks = `(${columns.map(() => '?').join(',')})`;
  await run(`INSERT INTO ${table} (${columns.join(',')}) VALUES ${rows.map(() => marks).join(',')} ON CONFLICT DO NOTHING`,
    ...rows.flatMap((r) => columns.map((c) => r[c])));
}

/**
 * Live first: the newest position alone, while older ones still wait on the phone (weak internet, or a long backlog).
 * It moves the bus on the map at once and stores nothing: the same position comes again later with the backlog,
 * which is then stored as usual. Returns the view to broadcast (or null) and the driver's trip now.
 */
export async function live(driverId, fix, sentAt) {
  const now = Date.now();
  const trip = tripOfDriver(driverId);
  if (!trip || Number(trip.id) !== fix.trip || !validFix(fix) || !Number.isSafeInteger(fix.ts)) return { view: null, trip: trip?.id ?? null };
  const busId = Number(trip.bus_id);
  const at = within(fix.ts + clockOf(driverId, sentAt), trip, now);
  if (activeTrip(busId)?.id !== fix.trip || after(busId, driverId, fix, at) <= 0) return { view: null, trip: trip.id };
  const view = ingest(busId, fix, Math.max(at, lastSeen(busId)), { showOnly: true });
  show(busId, fix.trip, driverId, fix.ts);
  return { view, trip: trip.id };
}

// One batch at a time per driver: a phone that gave up waiting sends the same one again while the first is still running.
const running = new Map(); // driver id -> promise
/** Returns the views to broadcast and the driver's trip now (null: nothing to share any more). */
export function sync(driverId, items, sentAt) {
  const mine = (running.get(driverId) ?? Promise.resolve()).catch(() => {}).then(() => handle(driverId, items, sentAt));
  running.set(driverId, mine);
  const done = () => { if (running.get(driverId) === mine) running.delete(driverId); };
  mine.then(done, done);
  return mine;
}

/**
 * The phone deletes a batch once this succeeds, so nothing may be marked as handled before it is saved. When any step
 * throws, the phone sends the batch again: every step can therefore be repeated without counting anything twice.
 */
async function handle(driverId, items, sentAt) {
  const now = Date.now();
  const offset = clockOf(driverId, sentAt); // the phone's clock may be wrong
  const good = items.filter((x) => x && Number.isSafeInteger(x.trip) && x.trip > 0 && Number.isSafeInteger(x.ts) &&
    (x.k === 'fix' ? validFix(x) : EVENTS.has(x.k)));
  const ids = [...new Set(good.map((x) => x.trip))];
  const own = ids.length ? await all(`SELECT id, bus_id, org_id, created_at FROM dispatches WHERE driver_id = ? AND id IN (${ids.map(() => '?').join(',')})`, driverId, ...ids) : [];
  const trip = new Map(own.map((d) => [Number(d.id), d]));
  const list = good.filter((x) => trip.has(x.trip)).sort((a, b) => a.ts - b.ts)
    .map((x) => ({ ...x, busId: Number(trip.get(x.trip).bus_id), orgId: trip.get(x.trip).org_id, at: within(x.ts + offset, trip.get(x.trip), now) }));

  // What was handled before? A phone repeats a batch when the answer got lost.
  const memory = new Map(own.map((d) => {
    const m = memoryOf(Number(d.id));
    return [Number(d.id), { ...m, driver: driverId, seen: m.driver === driverId ? m.seen : 0 }]; // another driver took over: another phone, another clock
  }));
  const notes = list.filter((x) => x.k !== 'fix');
  const before = new Set(notes.length ? (await all(`SELECT phone_ts, type FROM trip_events WHERE driver_id = ? AND phone_ts IN (${notes.map(() => '?').join(',')})`, driverId, ...notes.map((x) => x.ts))).map((r) => `${r.type}:${Number(r.phone_ts)}`) : []);
  const fresh = list.filter((x) => {
    if (x.k !== 'fix') { const key = `${x.k}:${x.ts}`; return !before.has(key) && before.add(key); }
    const t = memory.get(x.trip);
    return x.ts > t.seen && (t.seen = x.ts);
  });

  const base = (x) => ({ trip_id: x.trip, bus_id: x.busId, phone_ts: x.ts, ts: x.at });
  await insertNew('trip_path', ['trip_id', 'bus_id', 'phone_ts', 'ts', 'lat', 'lng', 'speed'],
    fresh.filter((x) => x.k === 'fix' && worthKeeping(x, memory)).map((x) => ({ ...base(x), lat: x.lat, lng: x.lng, speed: num(x.speed) })));

  // Replay in the order it happened, so stops, pauses and the arrival come out as if it had been live.
  const views = new Map();
  for (const x of fresh) {
    const on = activeTrip(x.busId)?.id === x.trip;
    let view = null;
    const later = after(x.busId, driverId, x, x.at);
    if (x.k === 'fix') {
      if (!on) continue;
      if (later > 0) { view = ingest(x.busId, x, Math.max(x.at, lastSeen(x.busId))); show(x.busId, x.trip, driverId, x.ts); }
      else view = backfill(x.busId, x, x.at);
    } else if (x.k === 'pause') { if (on && later >= 0) view = await setPaused(x.busId, true, Math.max(x.at, lastSeen(x.busId))); } // not when it has driven on since
    else if (x.k === 'skip') { if (on) view = skipStop(x.busId, Number(x.value)); }
    else if (x.k === 'end') { if (on) view = closeTrip(x.busId, 'driver', x.at); }
    else if (x.k === 'status') {
      const status = STATUSES.has(x.value) ? x.value : null;
      // A broken bus stays broken even if the word arrives after the trip.
      if ((on || status === 'broken') && x.at > statusTime(x.busId)) view = await setStatus(x.busId, status, x.at);
    }
    if (view) views.set(x.busId, view);
  }
  await insertNew('trip_events', ['org_id', 'trip_id', 'bus_id', 'driver_id', 'phone_ts', 'ts', 'type', 'value'],
    fresh.filter((x) => x.k !== 'fix').map((x) => ({ ...base(x), org_id: x.orgId, driver_id: driverId, type: x.k, value: x.value != null && ['string', 'number'].includes(typeof x.value) ? String(x.value).slice(0, 20) : null })));

  // Everything is saved: from here on these items are done.
  if (trips.size > 5000) trips.clear();
  for (const [id, t] of memory) trips.set(id, t);
  if (now - cleaned > 86_400_000) { cleaned = now; run('DELETE FROM trip_path WHERE ts < ?', now - KEEP_DAYS * 86_400_000).catch((e) => console.error('[sync] clean-up:', e.message)); }
  return { views: [...views.values()], trip: tripOfDriver(driverId)?.id ?? null };
}
