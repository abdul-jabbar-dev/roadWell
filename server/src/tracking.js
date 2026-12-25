import { all, get, run } from './db.js';
import { REACH_M, ROAD_FACTOR, alongRoad, computeEtas, ownWay, paceOf, planRoute, steady } from './eta.js';
import { newTrip, advanceTrip, timetable, typicalTimes, STOP_RADIUS_M, ARRIVE_M } from './trip.js';
import { haversine, snapNear, snapToPolyline, pointsOf } from './geo.js';
import { served, passed, tripOver } from './waiting.js';
import { offeredSeats, freeSeats } from './seats.js';
import { roadPath, cachedRoad, withVia, waypoints } from './roads.js';
import { forgetAnswers } from './answers.js';
import { judge, speedingOf } from './speeding.js';

const STALE_MS = 60_000;      // no update for 60s => bus shown as offline
const DB_WRITE_EVERY_MS = 5_000;
const TRIP_GAP_MS = 30 * 60_000; // silence this long starts a new trip
const TYPICAL_TTL_MS = 10 * 60_000;
const HISTORY = 12;           // samples kept per bus for speed estimation
const ON_ROUTE_M = 100;       // a fix this close to the route counts as driving on it

const history = new Map();    // busId -> [{lat,lng,speed,heading,ts}] newest first
const lastDbWrite = new Map();
const lastFix = new Map();
const trips = new Map();      // busId -> trip in progress
const typicalCache = new Map(); // routeId -> { at, times }
const active = new Map();     // busId -> trip an admin started (a row of `dispatches`)
const closed = new Set();     // ids of finished dispatches, in case a reload reads them before the write lands
const closedAt = new Map();   // busId -> when its dispatch finished
const CLOSE_GRACE_MS = 15_000; // positions still in flight after the end must not start a new trip
const unfinished = new Map(); // dispatch id -> its trip, kept in case the driver goes on with it
const PAUSE_GRACE_MS = 5_000;
const ended = new Set();        // buses whose driver pressed "End trip"
const links = new Map();        // busId -> { kind, since }: 'net' when the phone is away, 'gps' when it has no position. In memory only
const heard = new Map();        // busId -> when its driver's phone last sent anything
const stood = new Map();        // busId -> { lat, lng, ts }: where it has been standing since then (within STOOD_M)
const STOOD_M = 150;
const BOOT = Date.now();
const reports = new Map();      // busId -> { kind, at }: what the driver says is happening. In memory only
const REPORT_MS = 20 * 60_000;

// Buses, stops and timetables live in memory, so a GPS fix never waits for the database.
let buses = [];
let stopsByRoute = new Map();
const backwards = new Map(); // route id -> its stops for an outgoing trip
const arrivals = new Map(); // busId -> its arrival times, and what they were worked out from
let departuresByRoute = new Map();
let names = { users: new Map(), routes: new Map() };
let orgOfRoute = new Map();
let branchOfRoute = new Map();
let goodsRoutes = new Set();
let typeOf = new Map(); // transport type id -> its row
let passes = []; // last 30 days, for usual travel times

const background = (promise) => promise.catch((e) => console.error('[db]', e.message));
const saveLast = (busId, f) => background(run(`
  INSERT INTO last_locations (bus_id, lat, lng, speed, heading, ts) VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT (bus_id) DO UPDATE SET lat=excluded.lat, lng=excluded.lng, speed=excluded.speed, heading=excluded.heading, ts=excluded.ts`,
  busId, f.lat, f.lng, f.speed, f.heading, f.ts));

const groupByRoute = (rows) => rows.reduce((m, r) => m.set(r.route_id, [...(m.get(r.route_id) || []), r]), new Map());

/** (Re)read the data an admin can change. Call at start-up and after every admin edit. */
export async function reload() {
  const [b, stops, schedules, history30, last, users, routes, open, types, loads] = await Promise.all([
    all('SELECT * FROM buses WHERE guest = FALSE OR id IN (SELECT bus_id FROM dispatches WHERE ended_at IS NULL) ORDER BY id'), // one from outside is there only for its trip
    all('SELECT * FROM stops ORDER BY route_id, seq'),
    all('SELECT route_id, departure FROM schedules'),
    all('SELECT bus_id, route_id, stop_id, trip, ts FROM stop_passes WHERE ts > ?', Date.now() - 30 * 86_400_000),
    all('SELECT * FROM last_locations'),
    all("SELECT id, name, COALESCE(trip_phone, phone) AS phone FROM users WHERE role = 'driver'"), // the number for trips
    all('SELECT id, name, org_id, branch_id, rules FROM routes'),
    all('SELECT * FROM dispatches WHERE ended_at IS NULL'),
    all('SELECT * FROM transport_types'),
    loadOf('(SELECT id FROM dispatches WHERE ended_at IS NULL)'),
  ]);
  typeOf = new Map(types.map((t) => [t.id, t]));
  buses = b;
  names = { users: new Map(users.map((u) => [u.id, u])), routes: new Map(routes.map((r) => [r.id, r.name])) };
  orgOfRoute = new Map(routes.map((r) => [r.id, r.org_id]));
  goodsRoutes = new Set(routes.filter((r) => { const kinds = r.rules && JSON.parse(r.rules).kinds; return kinds?.length && !kinds.includes('passenger') && !kinds.includes('mixed'); }).map((r) => r.id));
  branchOfRoute = new Map(routes.map((r) => [r.id, r.branch_id ?? null]));
  stopsByRoute = groupByRoute(stops.map(withVia));
  backwards.clear();
  departuresByRoute = groupByRoute(schedules);
  passes = history30;
  for (const f of last) if (!lastFix.has(f.bus_id)) lastFix.set(f.bus_id, f);
  active.clear();
  for (const d of open) if (!closed.has(d.id)) active.set(d.bus_id, { ...d, plan: parsePlan(d.plan), load: loads(d.id), rev: ++revision });
  typicalCache.clear();
  forgetAnswers();
}

let revision = Date.now(); // goes on after a restart, so a page never takes an old map for the newest
/** What is on board: who has a seat and which parcels. `trips`: SQL for their ids. Returns a function of the trip id. */
async function loadOf(trips, ...args) {
  const [seats, cargo] = await Promise.all([
    all(`SELECT trip_id, SUM(CASE state WHEN 'boarded' THEN 1 ELSE 0 END) AS boarded, SUM(CASE state WHEN 'reserved' THEN 1 ELSE 0 END) AS reserved FROM trip_seats WHERE trip_id IN ${trips} GROUP BY trip_id`, ...args),
    all(`SELECT trip_id, COUNT(*) AS parcels, SUM(CASE status WHEN 'delivered' THEN 1 ELSE 0 END) AS delivered, SUM(CASE status WHEN 'delivered' THEN 0 ELSE weight_kg END) AS kg FROM parcels WHERE trip_id IN ${trips} GROUP BY trip_id`, ...args),
  ]);
  return (id) => ({ boarded: 0, reserved: 0, parcels: 0, delivered: 0, kg: 0, ...seats.find((s) => s.trip_id === id), ...cargo.find((c) => c.trip_id === id) });
}
export const loadOfTrip = async (id) => (await loadOf('(SELECT id FROM dispatches WHERE id = ?)', id))(id);

/** Seats or parcels of a running trip changed. Returns the view to broadcast, or null when it is not running. */
export async function refreshLoad(tripId) {
  const [load, row] = await Promise.all([loadOfTrip(tripId), get('SELECT d.bus_id, d.walk_on, b.seats_out FROM dispatches d JOIN buses b ON b.id = d.bus_id WHERE d.id = ?', tripId)]);
  const d = active.get(row?.bus_id);
  if (d?.id !== tripId) return null;
  Object.assign(d, { load: { ...load, standing: d.load?.standing }, walk_on: row.walk_on, rev: ++revision });
  const bus = buses.find((b) => b.id === d.bus_id);
  bus.seats_out = row.seats_out;
  return view(bus, lastFix.get(bus.id) || null);
}
/** The same for seats only, when the caller has just counted them itself: nothing is read. `trip`: with its new walk_on. */
export function seatsChanged(trip, seats) {
  const d = active.get(trip.bus_id);
  if (d?.id !== trip.id) return null;
  Object.assign(d, { load: { ...d.load, ...seats }, walk_on: trip.walk_on, rev: ++revision });
  return view(buses.find((b) => b.id === d.bus_id), lastFix.get(d.bus_id) || null);
}
/** Only for parcels or hire: by the rules of the route, or by what the vehicle is. */
export const goodsRoute = (id) => goodsRoutes.has(id);
export const goodsBus = (id) => { const bus = buses.find((b) => b.id === id); return !!bus && typeOfBus(bus)?.category === 'parcel'; };
export const typeOfBus = (bus) => typeOf.get(bus.type_id) ?? null;

const onWayBack = (s) => (s.back ? { lat: s.back[0], lng: s.back[1], own: true } : null);
/** A route's stops in travel order. Stored depot -> base; an outgoing trip runs them backwards. */
export function stopsFor(routeId, direction) {
  const stops = stopsByRoute.get(routeId) || [];
  if (direction !== 'outgoing') return stops;
  if (!backwards.has(routeId)) {
    const back = stops.toReversed();
    // A leg's dragged points belong to the stop it now starts from, in the opposite order. A stop can have another place on
    // the way back: across a divided road. Then that way is worked out by itself (`own`, see roads.js).
    backwards.set(routeId, back.map((s, i) => ({ ...s, ...onWayBack(s), seq: i + 1, via: back[i + 1]?.via.toReversed() ?? [] })));
  }
  return backwards.get(routeId);
}
export const parsePlan = (text) => (text ? JSON.parse(text) : null);
/** The stops a bus is driving now: its trip's own plan when it has one, else its route. */
const stopsOf = (bus) => {
  const d = active.get(bus.id);
  if (d?.plan) return d.plan.stops;
  return bus.route_id ? stopsFor(bus.route_id, d?.direction) : [];
};

const planFor = (routeId, direction) => {
  const stops = stopsFor(routeId, direction);
  return planRoute(stops, stops.length ? typicalFor(routeId, stops) : undefined, cachedRoad(waypoints(stops)));
};

/** Road distance and travel time of a whole route, for the admin's trip form. */
export const estimate = (routeId, direction) => {
  const { meters, seconds } = planFor(routeId, direction);
  return { meters, seconds };
};

/**
 * A trip's stops in travel order, with the seconds from the start to each.
 * `points` (depot first, without the base) replaces the route's own stops for this trip only.
 * Stops that are not part of the route get negative ids, so they never mix with stored ones.
 */
export function makePlan(routeId, direction, base, points) {
  const usual = stopsFor(routeId, direction);
  let stops = usual;
  if (points && routeId == null) stops = points; // no fixed route: exactly these
  else if (points) {
    const own = stopsByRoute.get(routeId) || [];
    const end = own.at(-1);
    const list = [...points, { ...base, id: end && haversine(end, base) < 200 ? end.id : undefined }];
    if (direction === 'outgoing') {
      list.reverse();
      stops = list.map((s, i) => ({ ...s, ...onWayBack(s), via: [...(list[i + 1]?.via ?? [])].reverse() }));
    } else stops = list;
  }
  stops = numberStops(routeId, stops);
  const { offsets, meters, seconds } = planRoute(stops, stops.length ? typicalFor(routeId, stops) : undefined, cachedRoad(waypoints(stops)));
  return { stops: stops.map((s) => ({ ...s, offset: Math.round(offsets.get(s.id)) })), meters, seconds, custom: routeId != null && isCustom(routeId, direction, stops) };
}

/** A stop that is on no route gets a number below zero. `after`: of a trip that starts, `ownNumbers()`, so that no two trips share one: people wait at a stop by its number. */
export function numberStops(routeId, stops, after = 1) {
  const free = new Set((stopsByRoute.get(routeId) || []).map((s) => s.id));
  return stops.map(({ id, name, lat, lng, via, at, own }, i) => ({ id: free.delete(id) ? id : -(after + i), name, lat, lng, via: via ?? [], at, seq: i + 1, ...(own && { own }) }));
}

let lastNumber = 0;
export const ownNumbers = () => (lastNumber = Math.max(lastNumber + 1000, Date.now() * 1000));

const look = (stops) => JSON.stringify(stops.map((s) => [s.id, s.name, s.lat, s.lng, s.via]));
/** Does this trip differ from its normal route? */
export const isCustom = (routeId, direction, stops) => look(stops) !== look(stopsFor(routeId, direction));

export const activeTrip = (busId) => active.get(busId);
export const activeById = (tripId) => [...active.values()].find((d) => d.id === tripId);
export const hasStop = (id, orgId) => [...stopsByRoute].some(([routeId, list]) => orgOfRoute.get(routeId) === orgId && list.some((s) => s.id === id));
const stopsOfTrip = (d) => d.plan?.stops ?? stopsFor(d.route_id, d.direction);
/** The stops that a running trip still comes to; all of them before it has left. */
export function stopsAhead(tripId) {
  const d = activeById(tripId);
  if (!d) return [];
  const gone = trips.get(d.bus_id)?.passed;
  return (lastFix.get(d.bus_id)?.ts ?? 0) < d.created_at ? stopsOfTrip(d) : stopsOfTrip(d).filter((s) => !gone?.has(s.id));
}
export const roadOfTrip = (tripId) => { const d = activeById(tripId); return d ? stopsOfTrip(d) : []; };
export const branchOfStop = (id) => { for (const [routeId, list] of stopsByRoute) if (list.some((s) => s.id === id)) return branchOfRoute.get(routeId) ?? null; return null; };
export const orgOfBus = (busId) => buses.find((b) => b.id === busId)?.org_id ?? null;

/** Forget the bus's previous trip so a newly started one begins clean. */
export function resetBus(busId) {
  if (trips.has(busId)) endTrip(busId);
  closedAt.delete(busId);
}

/** What the driver (or admin) says about the bus: empty, seats, full, broken, or null. Returns the view to broadcast. */
export async function setStatus(busId, status, when = Date.now()) {
  const at = status ? when : null;
  await run('UPDATE buses SET status = ?, status_at = ? WHERE id = ?', status, at, busId);
  const bus = buses.find((b) => b.id === busId);
  if (!bus) return null;
  Object.assign(bus, { status, status_at: at });
  return view(bus, lastFix.get(busId) || null);
}

/** A jam, running late, an accident, or null when it is over. Returns the view to broadcast. */
export function setReport(busId, kind) {
  const bus = buses.find((b) => b.id === busId);
  if (!bus || !active.has(busId)) return null;
  if (kind) reports.set(busId, { kind, at: Date.now() }); else reports.delete(busId);
  return view(bus, lastFix.get(busId) || null);
}

const underWay = (busId, d) => !!d && !d.paused_at && !ended.has(busId) && (lastFix.get(busId)?.ts ?? 0) >= d.created_at;
/** The trips that should be sending: started, not over, no break. */
export const onRoad = () => [...active].filter(([busId, d]) => underWay(busId, d))
  .map(([busId, d]) => ({ busId, driverId: d.driver_id, heardAt: Math.max(BOOT, heard.get(busId) ?? 0, lastFix.get(busId).ts) }));

/** The contact with the driver is worse than it was. A new position makes it good again. Returns the view to broadcast, or null when that is no news. */
export function setLink(busId, kind, since = Date.now()) {
  const bus = buses.find((b) => b.id === busId);
  if (!bus || !underWay(busId, active.get(busId)) || links.get(busId)?.kind === kind) return null;
  links.set(busId, { kind, since });
  return view(bus, lastFix.get(busId) || null);
}
/** The phone sent something, even if it was no position. */
export const hear = (busId) => { heard.set(busId, Date.now()); };

/** The next stop is left out this time. Never the last one: there the trip ends. Returns the view to broadcast, or null when it is not a stop to come. */
export function skipStop(busId, stopId) {
  const d = active.get(busId), bus = buses.find((b) => b.id === busId), stops = bus && d ? stopsOf(bus) : [], stop = stops.find((s) => s.id === stopId), trip = trips.get(busId);
  if (!trip || !stop || stop === stops.at(-1) || stop.seq <= trip.lastSeq) return null;
  leaveOut(trip, stop);
  return view(bus, lastFix.get(busId) || null);
}
const leaveOut = (trip, stop) => { trip.passed.set(stop.id, Date.now()); trip.lastSeq = Math.max(trip.lastSeq, stop.seq); };

/** The driver takes a break, or goes on. A new position also ends the break. Returns the view to broadcast. */
export async function setPaused(busId, paused, at = Date.now()) {
  const d = active.get(busId);
  const bus = buses.find((b) => b.id === busId);
  if (!d || !bus) return null;
  d.paused_at = paused ? at : null;
  await run('UPDATE dispatches SET paused_at = ? WHERE id = ?', d.paused_at, d.id);
  return view(bus, lastFix.get(busId) || null);
}

/** Rebuild a trip's progress from the log, after a server restart or when an ended trip goes on. */
async function restore(d) {
  const log = await get('SELECT started FROM trip_log WHERE bus_id = ? AND driver_id = ? AND started >= ? ORDER BY started DESC LIMIT 1', d.bus_id, d.driver_id, d.created_at);
  if (!log) return;
  const stops = d.plan?.stops ?? stopsFor(d.route_id, d.direction);
  const legs = [...(d.plan?.legs ?? []).filter((l) => l.started), { busId: d.bus_id, started: log.started }]; // with the vehicles and drivers before
  const trip = { ...newTrip(log.started), routeId: d.route_id, driverId: d.driver_id, savedAt: log.started, away: true };
  for (const leg of legs) for (const s of await all('SELECT seq, ts FROM stop_log WHERE bus_id = ? AND started = ? ORDER BY ts', leg.busId, leg.started)) {
    const stop = stops.find((x) => x.seq === s.seq);
    if (!stop) continue;
    trip.passed.set(stop.id, s.ts);
    trip.lastSeq = Math.max(trip.lastSeq, stop.seq);
    trip.joined ??= { lat: stop.lat, lng: stop.lng, ts: s.ts };
    trip.reached = { lat: stop.lat, lng: stop.lng, ts: s.ts };
  }
  for (const { value } of await all("SELECT value FROM trip_events WHERE trip_id = ? AND type = 'skip'", d.id)) { const stop = stops.find((s) => s.id === Number(value)); if (stop) leaveOut(trip, stop); }
  trips.set(d.bus_id, trip);
}

/** Go on with a trip that ended too early. Throws on a unique index when the bus or driver is busy again. */
export async function reopen(d) {
  await run('UPDATE dispatches SET ended_at = NULL, end_reason = NULL, paused_at = NULL WHERE id = ?', d.id);
  await run('UPDATE buses SET driver_id = NULL WHERE driver_id = ? AND id <> ?', d.driver_id, d.bus_id);
  await run('UPDATE buses SET route_id = ?, driver_id = ? WHERE id = ?', d.route_id, d.driver_id, d.bus_id);
  closed.delete(d.id);
  closedAt.delete(d.bus_id);
  await reload();
  const kept = unfinished.get(d.id);
  if (kept) trips.set(d.bus_id, kept); else await restore(active.get(d.bus_id));
  unfinished.delete(d.id);
  const trip = trips.get(d.bus_id);
  if (trip) await run('UPDATE trip_log SET ended = NULL WHERE bus_id = ? AND started = ?', d.bus_id, trip.start);
  background(whenBegun(d.org_id, d.driver_id, Date.now()));
}

/** Where this trip is now, and when its present vehicle and driver began to drive it: for the change to others. */
export const legOf = (busId) => ({ started: trips.get(busId)?.start ?? null, from: lastFix.has(busId) && trips.has(busId) ? { lat: lastFix.get(busId).lat, lng: lastFix.get(busId).lng } : active.get(busId)?.plan?.from ?? null });
/**
 * Another vehicle or driver goes on with a running trip. `next`: the changed columns of its row, `plan` as an object.
 * The history gets a line for each part; the stops already passed count on. The rows in the database are the caller's work.
 */
export function handOver(oldBusId, next) {
  const d = active.get(oldBusId), kept = trips.get(oldBusId), now = Date.now(), busId = next.bus_id;
  endTrip(oldBusId, now);
  if (busId !== oldBusId) {
    active.delete(oldBusId);
    reports.delete(oldBusId);
    links.delete(oldBusId);
    closedAt.set(oldBusId, now); // positions still in flight belong to no new trip
    resetBus(busId);
  }
  const old = buses.find((b) => b.id === oldBusId), bus = buses.find((b) => b.id === busId);
  if (old.status !== 'broken') Object.assign(old, { status: null, status_at: null });
  for (const b of buses) if (b.driver_id === next.driver_id || b.id === oldBusId) b.driver_id = null;
  Object.assign(bus, { route_id: d.route_id, driver_id: next.driver_id });
  Object.assign(d, next, { rev: ++revision });
  active.set(busId, d);
  ended.delete(busId);
  if (kept) { const { passed, lastSeq, atStart, away, joined, reached, line, here, hereAt } = kept; Object.assign(startTrip(bus, now), { passed, lastSeq, atStart, away, joined, reached, line, here, hereAt }); }
}

/** Is the bus at the end of its trip? */
function arrived(bus) {
  const end = stopsOf(bus).at(-1), fix = lastFix.get(bus.id), trip = trips.get(bus.id);
  return !!(end && fix && trip?.away && haversine(end, fix) <= ARRIVE_M);
}

let whenClosed = () => {};
/** Called after the end of any trip. */
export const onClosed = (fn) => { whenClosed = fn; };
let whenBegun = async () => {};
/** Called with (orgId, driverId, at) when a driver sends the first position of a trip, or takes one over, or goes on with one. */
export const onBegun = (fn) => { whenBegun = fn; };
let whenEnded = async () => {};
/** A trip's own part is over: (orgId, driverId, from, to), its first position and its end. */
export const onEnded = (fn) => { whenEnded = fn; };
/** Trips on the road by how long after their time they still run, and how long nothing was heard from them. Instant trips have their own end. */
export const silentTrips = (now) => [...active].filter(([, d]) => !d.plan?.instant && !d.plan?.open && now > d.expected_end).map(([busId, d]) => ({
  id: d.id, orgId: d.org_id, branchId: d.branch_id ?? null, busId, name: buses.find((b) => b.id === busId)?.name, driverId: d.driver_id, driver: names.users.get(d.driver_id)?.name, over: now - d.expected_end, begun: (lastFix.get(busId)?.ts ?? 0) >= d.created_at,
  silent: now - Math.max(d.start_at, d.created_at, lastFix.get(busId)?.ts ?? 0, heard.get(busId) ?? 0),
  stood: now - Math.max(d.start_at, d.created_at, stood.get(busId)?.ts ?? 0), // how long it has not moved, while its phone may still send
}));

/** Every trip that somebody started, in few words. `begun`: its driver has sent a position. */
export const tripsNow = () => [...active].map(([busId, d]) => ({
  id: d.id, orgId: d.org_id, branchId: d.branch_id ?? null, busId, busName: buses.find((b) => b.id === busId)?.name ?? '', driverId: d.driver_id, driver: names.users.get(d.driver_id)?.name ?? '',
  line: names.routes.get(d.route_id) ?? d.plan?.title ?? '', startAt: d.start_at, createdAt: d.created_at, begun: (lastFix.get(busId)?.ts ?? 0) >= d.created_at, self: !!d.plan?.self, instant: !!d.plan?.instant,
}));

const shares = new Map(); // trip id -> { at, begun, share }
const SHARE_MS = 55_000;
/**
 * Where a running trip goes, and how much of it is driven, 0 to 1: from the furthest place its positions reached on the road
 * that is known already, or by the timetable when that says nothing. Null: neither is known. Worked out once a minute.
 * `passed`: { stop id: when }, without those where nobody knows when.
 */
export function howFar(busId, now = Date.now()) {
  const d = active.get(busId);
  if (!d) return null;
  const stops = stopsOfTrip(d), begun = (lastFix.get(busId)?.ts ?? 0) >= d.created_at, ends = { from: stops[0]?.name ?? null, to: stops.length > 1 ? stops.at(-1).name : null };
  let known = shares.get(d.id);
  if (!known || known.begun !== begun || now - known.at > SHARE_MS) {
    const trip = trips.get(busId), along = begun && trip?.line && trip.reached?.along != null && stops.length > 1 ? alongRoad(trip.line, stops) : null, whole = along ? along.at(-1) - along[0] : 0;
    const planned = d.plan?.open || !(d.expected_end > d.start_at) ? null : (now - d.start_at) / (d.expected_end - d.start_at);
    const share = !begun ? 0 : whole > 0 ? (trip.reached.along - along[0]) / whole : planned;
    known = { at: now, begun, share: share == null ? null : Math.round(100 * Math.min(0.99, Math.max(0, share))) / 100 }; // whole only when it is over
    shares.set(d.id, known);
  }
  const trip = begun ? trips.get(busId) : null;
  return { ...ends, share: known.share, passed: Object.fromEntries([...(trip?.passed ?? [])].filter(([id]) => !trip.unsure?.has(id))) };
}

/** Finish the bus's started trip. `by`: arrived, driver, admin, silent (nothing heard any more) or idle (never began). Returns the view to broadcast. */
export function closeTrip(busId, by = 'admin', at = Date.now()) {
  const d = active.get(busId);
  if (d) {
    const own = buses.find((b) => b.id === busId);
    const reason = own && arrived(own) ? 'arrived' : by;
    if (reason === 'driver' && trips.has(busId)) {
      if (unfinished.size > 100) unfinished.clear();
      unfinished.set(d.id, trips.get(busId));
    }
    active.delete(busId);
    shares.delete(d.id);
    closed.add(d.id);
    closedAt.set(busId, Date.now());
    reports.delete(busId);
    links.delete(busId);
    forgetAnswers();
    tripOver(d.id, (stopId, orgId) => [...active.values()].find((x) => x.org_id === orgId && stopsAhead(x.id).some((s) => s.id === stopId))?.id ?? null);
    background(run('UPDATE dispatches SET ended_at = ?, end_reason = ? WHERE id = ?', at, reason, d.id).then(forgetAnswers));
    whenClosed();
  }
  // Everyone has got off, so "full" no longer holds. A broken bus stays broken until someone says otherwise.
  const bus = buses.find((b) => b.id === busId);
  if (bus?.status && bus.status !== 'broken') {
    Object.assign(bus, { status: null, status_at: null });
    background(run('UPDATE buses SET status = NULL, status_at = NULL WHERE id = ?', busId));
  }
  return endTrip(busId, at);
}

function typicalFor(routeId, stops) {
  const key = `${routeId}:${stops[0].id}`; // each direction starts at a different stop
  let c = typicalCache.get(key);
  if (!c || Date.now() - c.at > TYPICAL_TTL_MS) {
    c = { at: Date.now(), times: typicalTimes(passes.filter((p) => p.route_id === routeId), stops[0].id) };
    typicalCache.set(key, c);
  }
  return c.times;
}

function startTrip(bus, ts) {
  const trip = { ...newTrip(ts), routeId: bus.route_id, driverId: bus.driver_id, savedAt: ts };
  trips.set(bus.id, trip);
  background(whenBegun(bus.org_id, bus.driver_id, ts));
  background(run(
    'INSERT INTO trip_log (org_id, branch_id, bus_id, started, last_seen, driver_id, driver_name, bus_name, plate, route_name, trip_type) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    bus.org_id, active.get(bus.id)?.branch_id ?? bus.branch_id ?? null, bus.id, ts, ts, bus.driver_id, names.users.get(bus.driver_id)?.name ?? null, bus.name, bus.plate, names.routes.get(bus.route_id) ?? active.get(bus.id)?.plan?.title ?? null, active.get(bus.id)?.trip_type ?? null));
  return trip;
}

const touchTrip = (busId, trip, ts) => {
  trip.savedAt = ts;
  background(run('UPDATE trip_log SET last_seen = ? WHERE bus_id = ? AND started = ?', ts, busId, trip.start));
};

/**
 * Remember where on the line the bus is, and which stretch of the route this trip has driven: from where the driver joined it
 * (not necessarily the first stop) to the furthest point reached. Returns the metres along the line to each stop.
 */
function progress(trip, stops, fix) {
  if (stops.length < 2) return null;
  const road = cachedRoad(waypoints(stops)), line = road ? pointsOf(road) : waypoints(stops), along = alongRoad(line, stops);
  if (trip.line !== line) { // the real road is here now, or the trip was read from the log: measured again
    const at = (p) => p && { ...p, along: snapToPolyline(p, line).alongMeters };
    Object.assign(trip, { line, here: null, joined: at(trip.joined), reached: at(trip.reached), before: null });
    trip.here = trip.reached?.along ?? (haversine(stops[0], fix) <= ON_ROUTE_M ? 0 : null); // a round trip ends where it starts
  }
  // No bus drives faster than this: a jump further along means the fix landed on another part of the route.
  const quiet = trip.hereAt ? (fix.ts - trip.hereAt) / 1000 : 0, here = snapNear(fix, line, trip.here, REACH_M + 25 * quiet, ON_ROUTE_M);
  if (here.dist > ON_ROUTE_M) return along;
  Object.assign(trip, { here: here.alongMeters, hereAt: fix.ts });
  const point = { lat: fix.lat, lng: fix.lng, ts: fix.ts, along: here.alongMeters };
  if (!trip.joined || (trip.lastSeq < stops[0].seq && haversine(stops[0], fix) <= STOP_RADIUS_M)) { trip.joined = trip.reached = point; trip.before = null; return along; } // it begins at the start, however it got there
  const ahead = point.along - trip.reached.along;
  if (ahead > 0 && ahead < REACH_M + (25 * (fix.ts - trip.reached.ts)) / 1000) { trip.before = trip.reached; trip.reached = point; }
  return along;
}

/** Log the trip, record passed stops and keep the delay (seconds, + is late) up to date. */
function track(bus, fix, previousTs) {
  const stops = stopsOf(bus);
  let trip = trips.get(bus.id);
  const finished = stops.length && trip?.passed.has(stops.at(-1).id) && trip.lastSeq > stops[0].seq;
  const restarting = finished && haversine(stops[0], fix) <= STOP_RADIUS_M;
  if (!trip || trip.routeId !== bus.route_id || trip.driverId !== bus.driver_id || (restarting && !active.has(bus.id)) || (previousTs && fix.ts - previousTs > TRIP_GAP_MS && !active.has(bus.id))) {
    trip = startTrip(bus, fix.ts);
  } else if (fix.ts - trip.savedAt > 30_000) touchTrip(bus.id, trip, fix.ts);
  const along = progress(trip, stops, fix);
  const mine = active.get(bus.id);
  if (mine && Date.now() - fix.ts < 120_000) passed(mine.id, fix);

  for (const { stop, ts, behind } of advanceTrip(trip, stops, fix, along)) {
    if (Date.now() - ts < 120_000) served(stop.id, mine?.id); // not for one that only arrives now from an offline phone
    if (behind) { // it is over, but when exactly nobody knows: that is no measure for the delay or for other days
      (trip.unsure ??= new Set()).add(stop.id);
      background(run('INSERT INTO stop_log (org_id, bus_id, started, stop_name, seq, ts, delay_sec) VALUES (?, ?, ?, ?, ?, ?, ?)', bus.org_id, bus.id, trip.start, stop.name, stop.seq, ts, null));
      continue;
    }
    if (stop.id > 0) passes.push({ bus_id: bus.id, route_id: bus.route_id, stop_id: stop.id, trip: trip.start, ts });
    if (stop.id > 0) background(run('INSERT INTO stop_passes (bus_id, route_id, stop_id, trip, ts) VALUES (?, ?, ?, ?, ?)', bus.id, bus.route_id, stop.id, trip.start, ts));
    // The first stop is departure itself; for others we need to know how long the stretch usually takes.
    const usual = stop.id === stops[0].id ? 0 : typicalFor(bus.route_id, stops).get(stop.id);
    let delay = null;
    const d = active.get(bus.id);
    if (d && stop.at) delay = Math.round((ts - stop.at) / 1000);
    else if (d) {
      // Spread the planned time over the stops, stretched to the end time the admin chose.
      const plan = planFor(bus.route_id, d.direction);
      const planned = plan.seconds ? (plan.offsets.get(stop.id) / plan.seconds) * (d.expected_end - d.start_at) : 0;
      delay = Math.round((ts - d.start_at - planned) / 1000);
    } else if (usual != null) {
      const slots = (departuresByRoute.get(bus.route_id) || []).map((r) => r.departure);
      const result = timetable(trip.sched, slots, ts, usual);
      Object.assign(trip, result);
      delay = result.delay;
    }
    background(run('INSERT INTO stop_log (org_id, bus_id, started, stop_name, seq, ts, delay_sec) VALUES (?, ?, ?, ?, ?, ?, ?)', bus.org_id, bus.id, trip.start, stop.name, stop.seq, ts, delay));
    touchTrip(bus.id, trip, fix.ts);
  }
}

export function validFix(f) {
  return (
    f && Number.isFinite(f.lat) && Number.isFinite(f.lng) &&
    Math.abs(f.lat) <= 90 && Math.abs(f.lng) <= 180
  );
}

/** How fast this trip goes, for the stops further on: as its times were planned, and more and more as it really drives. */
function paceNow(trip, stops, fix, road) {
  if (trip?.joined?.along == null) return {};
  const factor = road ? 1 : ROAD_FACTOR, driven = (trip.reached.along - trip.joined.along) * factor, ms = fix.ts - trip.joined.ts, [first, last] = [stops[0], stops.at(-1)], planned = (last.at - first.at) / 1000;
  if (!(planned > 0)) return { pace: paceOf(driven, ms) };
  const along = alongRoad(trip.line, stops);
  return { pace: paceOf(driven, ms, ((along.at(-1) - along[0]) * factor) / planned), wait: 0 }; // the stops are in those times
}
/**
 * When the bus reaches each stop. Worked out again only when it moved or its road, stops or usual times changed: every page
 * that opens or comes back asks for all buses, and after a restart of the server all pages do that at once.
 */
function arrivalsOf(bus, d, fix, stops, through) {
  const trip = trips.get(bus.id), past = history.get(bus.id), from = [fix, past, stops, typicalFor(bus.route_id, stops), cachedRoad(through), trip?.lastSeq];
  const known = arrivals.get(bus.id);
  if (known && known.trip === trip && known.from.every((x, i) => x === from[i])) return known.eta;
  const samples = past || [fix];
  let eta = computeEtas(fix, stops, samples, from[3], from[4], { along: trip?.here, seq: trip?.lastSeq, ...paceNow(trip, stops, fix, from[4]) });
  if (eta.offRoute && d?.plan?.instant) eta = ownWay(fix, stops.at(-1), samples);
  const times = steady(eta, fix, stops, known && known.trip === trip ? known.times : null);
  arrivals.set(bus.id, { trip, from, eta: (eta = { ...eta, times: times.times }), times });
  return eta;
}

const round = (x, by) => (x == null ? null : Math.round(x * by) / by); // 14 digits of a filtered position are data that nobody sees
function view(bus, lastKnown, now = Date.now()) {
  const d = active.get(bus.id);
  // A started trip has no position until the driver shares one: show the bus at the route's start.
  const waiting = !!d && (!lastKnown || lastKnown.ts < d.created_at);
  const fix = waiting ? null : lastKnown;
  const stops = stopsOf(bus);
  const through = waypoints(stops);
  if (stops.length >= 2) roadPath(through); // fetched in the background, used from the next fix
  const eta = fix && stops.length >= 2 ? arrivalsOf(bus, d, fix, stops, through) : { offRoute: false, etas: [] };
  // One time for each stop. A bus that nothing is heard of stands still, as far as we know: the times move on with it.
  const still = fix ? Math.max(0, now - fix.ts - STALE_MS) : 0, timeOf = (id) => { const t = eta.times?.get(id); return t == null ? null : t + still; };
  const etas = bus.status === 'broken' ? [] : eta.etas.map((e) => { const at = timeOf(e.stopId); return { ...e, seconds: at == null ? null : Math.max(0, Math.round((at - now) / 1000)) }; }); // a broken one is not going to arrive anywhere
  const end = etas.length ? timeOf(etas.at(-1).stopId) : null;
  const standing = d ? Math.max(d.walk_on, d.load.standing ?? 0) : 0; // without a seat of their own: counted by the driver, or known from their phones
  const offered = d ? offeredSeats(d, d.plan, bus.seats_out) : null;
  const arrival = d && end != null ? Math.max(now, end) : null; // live estimate for the last stop
  return {
    busId: bus.id,
    name: bus.name,
    plate: bus.plate,
    routeId: bus.route_id,
    driverId: bus.driver_id,
    lat: round((waiting ? d.plan?.from ?? stops[0] : fix)?.lat, 1e6), // `from`: where the vehicle before it stopped
    lng: round((waiting ? d.plan?.from ?? stops[0] : fix)?.lng, 1e6),
    speed: round(fix?.speed, 10),
    heading: fix?.heading ?? null,
    ts: fix?.ts ?? null,
    accuracy: fix?.accuracy ?? null,
    ageMs: fix ? now - fix.ts : null,
    paused: !!d?.paused_at,
    report: d && now - (reports.get(bus.id)?.at ?? 0) < REPORT_MS ? reports.get(bus.id) : null,
    link: underWay(bus.id, d) && links.has(bus.id) ? { ...links.get(bus.id), ms: now - links.get(bus.id).since } : null,
    icon: bus.icon ?? null,
    audience: bus.audience ?? 'all',
    branchId: bus.branch_id ?? null,
    guest: !!bus.guest,
    typeId: bus.type_id ?? null,
    defaultRouteId: bus.default_route_id ?? null,
    defaultDriverId: bus.default_driver_id ?? null,
    online: !!fix && !d?.paused_at && !ended.has(bus.id) && now - fix.ts < STALE_MS,
    offRoute: eta.offRoute,
    speeding: d ? speedingOf(bus) : null, // { kmh, since, limit }: too fast for a while, by the organization's rule
    delaySec: d ? (arrival && Math.round((arrival - d.expected_end) / 1000)) : trips.get(bus.id)?.delay ?? null,
    waiting,
    status: bus.status ?? null,
    statusAt: bus.status_at ?? null,
    trip: d ? { id: d.id, type: d.trip_type, rev: d.rev, title: d.plan?.title ?? null, seats: offered == null ? null : { offered, free: freeSeats(offered, d.load, standing), aboard: d.load.boarded + standing, booking: !!d.plan?.needs?.includes('seats') }, load: d.load_kg == null ? null : { limit: d.load_kg, kg: d.load.kg, parcels: d.load.parcels, delivered: d.load.delivered }, self: !!d.plan?.self, instant: !!d.plan?.instant, direction: d.direction, driverName: names.users.get(d.driver_id)?.name ?? null, driverPhone: names.users.get(d.driver_id)?.phone ?? null, startAt: d.start_at, expectedEnd: d.plan?.open ? null : d.expected_end, arrival } : null,
    etas,
    passed: [...(trips.get(bus.id)?.passed.keys() ?? [])], // ids of the stops this trip has been through
    done: trips.get(bus.id)?.joined ? [trips.get(bus.id).joined, trips.get(bus.id).reached].map((p) => [p.lat, p.lng]) : null,
  };
}

/**
 * A position that is older than the one on the map, from a phone that was offline: the bus stays where it is, but the
 * stops passed then still count. Returns the view to broadcast, or null.
 */
export function backfill(busId, raw, at) {
  const bus = buses.find((b) => b.id === busId);
  const trip = trips.get(busId);
  if (!bus || (trip?.prev && at <= trip.prev.ts)) return null; // counted already
  track(bus, { lat: raw.lat, lng: raw.lng, ts: at });
  return finishIfArrived(bus, at) ?? view(bus, lastFix.get(busId) || null);
}

/** At the base, or at the depot for an outgoing trip: over. */
const finishIfArrived = (bus, at) => (active.has(bus.id) && trips.get(bus.id)?.passed.has(stopsOf(bus).at(-1)?.id) ? closeTrip(bus.id, 'arrived', at) : null);

/**
 * Called for every GPS fix from a driver. `at`: when it was taken, for one sent late. Returns the view to broadcast.
 * `showOnly`: older positions are still on their way, so move the bus on the map but leave the stops to them;
 * counting this one now would skip every stop in between.
 */
export function ingest(busId, raw, at, { showOnly = false } = {}) {
  const bus = buses.find((b) => b.id === busId);
  if (!bus) return null;
  const now = Date.now();
  // Server time: a phone clock that is slow by 50s would make a live bus look stale.
  const ts = at ?? now;
  if (now - (closedAt.get(busId) || 0) < CLOSE_GRACE_MS) return view(bus, lastFix.get(busId) || null, now);
  const paused = active.get(busId)?.paused_at;
  if (paused && ts - paused < PAUSE_GRACE_MS) return view(bus, lastFix.get(busId) || null, now); // sent before the break
  if (paused) background(setPaused(busId, false));
  ended.delete(busId);
  links.delete(busId);
  hear(busId);
  const fix = {
    lat: raw.lat, lng: raw.lng,
    speed: Number.isFinite(raw.speed) && raw.speed >= 0 ? raw.speed : null,
    heading: Number.isFinite(raw.heading) ? raw.heading : null,
    accuracy: Number.isFinite(raw.accuracy) && raw.accuracy >= 0 ? raw.accuracy : null,
    ts,
  };
  const h = history.get(busId) || [];
  if (!showOnly) track(bus, fix, h[0]?.ts);
  h.unshift(fix);
  h.length = Math.min(h.length, HISTORY);
  lastFix.set(busId, fix);
  history.set(busId, h);
  judge(bus, active.get(busId), fix);
  const was = stood.get(busId);
  if (!was || haversine(was, fix) > STOOD_M) stood.set(busId, { lat: fix.lat, lng: fix.lng, ts: fix.ts });

  if (now - (lastDbWrite.get(busId) || 0) > DB_WRITE_EVERY_MS) {
    saveLast(busId, fix);
    lastDbWrite.set(busId, now);
  }
  return finishIfArrived(bus, ts) ?? view(bus, fix, now);
}

/** Driver ended the trip. Returns the offline view to broadcast. */
export function endTrip(busId, at = Date.now()) {
  const bus = buses.find((b) => b.id === busId);
  if (!bus) return null;
  ended.add(busId);
  const trip = trips.get(busId);
  if (trip) {
    background(run('UPDATE trip_log SET last_seen = ?, ended = ? WHERE bus_id = ? AND started = ?', at, at, busId, trip.start));
    background(whenEnded(bus.org_id, trip.driverId ?? bus.driver_id, trip.start, at));
  }
  trips.delete(busId);
  history.delete(busId);
  const latest = lastFix.get(busId);
  if (latest) saveLast(busId, latest); // keep the final position
  return view(bus, latest || null);
}

/** Current state of one organization's buses (used on page load / socket connect). Without an organization: none. */
export const snapshot = (orgId) => (orgId == null ? [] : viewsOf(buses.filter((b) => b.org_id === orgId && (!b.guest || active.has(b.id)))));
/** Every organization's buses. For the server's own housekeeping: never send this to anybody. */
export const everyBus = () => viewsOf(buses);
function viewsOf(list) {
  const now = Date.now();
  return list.map((bus) => view(bus, lastFix.get(bus.id) || null, now));
}

export const lastSeen = (busId) => lastFix.get(busId)?.ts ?? 0;
export const statusTime = (busId) => buses.find((b) => b.id === busId)?.status_at ?? 0;
export const tripOfDriver = (userId) => [...active.values()].find((d) => d.driver_id === userId);

export function busForDriver(userId) {
  return buses.find((b) => b.driver_id === userId);
}

/** The bus this request is about: the driver's own, or for the debug driver any bus of its organization that it names. */
export function busFor(user, busId) {
  return (user.developer && busId ? buses.find((b) => b.id === Number(busId) && b.org_id === user.orgId) : null) ?? busForDriver(user.id);
}

await reload();
for (const d of active.values()) await restore(d);
