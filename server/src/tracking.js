import { all, get, run } from './db.js';
import { computeEtas, ownWay, planRoute } from './eta.js';
import { newTrip, advanceTrip, timetable, typicalTimes, STOP_RADIUS_M, ARRIVE_M } from './trip.js';
import { haversine, snapToPolyline, pointsOf } from './geo.js';
import { served, passed, tripOver } from './waiting.js';
import { offeredSeats, freeSeats } from './seats.js';
import { roadPath, cachedRoad, withVia, waypoints } from './roads.js';
import { forgetAnswers } from './answers.js';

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
    all("SELECT id, name, phone FROM users WHERE role = 'driver'"),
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
  Object.assign(d, { load, walk_on: row.walk_on, rev: ++revision });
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

/** A route's stops in travel order. Stored depot -> base; an outgoing trip runs them backwards. */
export function stopsFor(routeId, direction) {
  const stops = stopsByRoute.get(routeId) || [];
  if (direction !== 'outgoing') return stops;
  if (!backwards.has(routeId)) {
    const back = stops.toReversed();
    // A leg's dragged points belong to the stop it now starts from, in the opposite order.
    backwards.set(routeId, back.map((s, i) => ({ ...s, seq: i + 1, via: back[i + 1]?.via.toReversed() ?? [] })));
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
      stops = list.map((s, i) => ({ ...s, via: [...(list[i + 1]?.via ?? [])].reverse() }));
    } else stops = list;
  }
  stops = numberStops(routeId, stops);
  const { offsets, meters, seconds } = planRoute(stops, stops.length ? typicalFor(routeId, stops) : undefined, cachedRoad(waypoints(stops)));
  return { stops: stops.map((s) => ({ ...s, offset: Math.round(offsets.get(s.id)) })), meters, seconds, custom: routeId != null && isCustom(routeId, direction, stops) };
}

/** A stop that is on no route gets a number below zero. `after`: of a trip that starts, `ownNumbers()`, so that no two trips share one: people wait at a stop by its number. */
export function numberStops(routeId, stops, after = 1) {
  const free = new Set((stopsByRoute.get(routeId) || []).map((s) => s.id));
  return stops.map(({ id, name, lat, lng, via, at }, i) => ({ id: free.delete(id) ? id : -(after + i), name, lat, lng, via: via ?? [], at, seq: i + 1 }));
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
  if (kept) { const { passed, lastSeq, atStart, away, joined, reached } = kept; Object.assign(startTrip(bus, now), { passed, lastSeq, atStart, away, joined, reached }); }
}

/** Is the bus at the end of its trip? */
function arrived(bus) {
  const end = stopsOf(bus).at(-1), fix = lastFix.get(bus.id), trip = trips.get(bus.id);
  return !!(end && fix && trip?.away && haversine(end, fix) <= ARRIVE_M);
}

let whenClosed = () => {};
/** Called after the end of any trip. */
export const onClosed = (fn) => { whenClosed = fn; };
/** Trips on the road by how long after their time they still run, and how long nothing was heard from them. Instant trips have their own end. */
export const silentTrips = (now) => [...active].filter(([, d]) => !d.plan?.instant && !d.plan?.open && now > d.expected_end).map(([busId, d]) => ({
  id: d.id, orgId: d.org_id, branchId: d.branch_id ?? null, busId, name: buses.find((b) => b.id === busId)?.name, driverId: d.driver_id, driver: names.users.get(d.driver_id)?.name, over: now - d.expected_end, begun: (lastFix.get(busId)?.ts ?? 0) >= d.created_at,
  silent: now - Math.max(d.start_at, d.created_at, lastFix.get(busId)?.ts ?? 0, heard.get(busId) ?? 0),
}));

/** Every trip that somebody started, in few words. `begun`: its driver has sent a position. */
export const tripsNow = () => [...active].map(([busId, d]) => ({
  id: d.id, orgId: d.org_id, branchId: d.branch_id ?? null, busId, busName: buses.find((b) => b.id === busId)?.name ?? '', driverId: d.driver_id, driver: names.users.get(d.driver_id)?.name ?? '',
  line: names.routes.get(d.route_id) ?? d.plan?.title ?? '', startAt: d.start_at, createdAt: d.created_at, begun: (lastFix.get(busId)?.ts ?? 0) >= d.created_at, self: !!d.plan?.self, instant: !!d.plan?.instant,
}));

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
 * Remember which stretch of the route this trip has driven: from where the driver joined it
 * (not necessarily the first stop) to the furthest point reached.
 */
function progress(trip, stops, fix) {
  if (stops.length < 2) return;
  const road = cachedRoad(waypoints(stops)), line = road ? pointsOf(road) : waypoints(stops);
  const here = snapToPolyline(fix, line);
  if (here.dist > ON_ROUTE_M) return;
  const point = { lat: fix.lat, lng: fix.lng, ts: fix.ts };
  if (!trip.joined) { trip.joined = trip.reached = point; return; }
  const ahead = here.alongMeters - snapToPolyline(trip.reached, line).alongMeters;
  // A jump further than a bus could drive means the fix landed on another part of the route.
  if (ahead > 0 && ahead < 1500 + (25 * (fix.ts - trip.reached.ts)) / 1000) trip.reached = point;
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
  progress(trip, stops, fix);
  const mine = active.get(bus.id);
  if (mine && Date.now() - fix.ts < 120_000) passed(mine.id, fix);

  for (const { stop, ts } of advanceTrip(trip, stops, fix)) {
    if (Date.now() - ts < 120_000) served(stop.id, mine?.id); // not for one that only arrives now from an offline phone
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

/**
 * When the bus reaches each stop. Worked out again only when it moved or its road, stops or usual times changed: every page
 * that opens or comes back asks for all buses, and after a restart of the server all pages do that at once.
 */
function arrivalsOf(bus, d, fix, stops, through) {
  const past = history.get(bus.id), from = [fix, past, stops, typicalFor(bus.route_id, stops), cachedRoad(through)];
  const known = arrivals.get(bus.id);
  if (known && known.from.every((x, i) => x === from[i])) return known.eta;
  const samples = past || [fix];
  let eta = computeEtas(fix, stops, samples, from[3], from[4]);
  if (eta.offRoute && d?.plan?.instant) eta = ownWay(fix, stops.at(-1), samples);
  arrivals.set(bus.id, { from, eta });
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
  const etas = bus.status === 'broken' ? [] : eta.etas; // it is not going to arrive anywhere
  const left = etas.at(-1)?.seconds;
  const offered = d ? offeredSeats(d, d.plan, bus.seats_out) : null;
  const arrival = d && left != null ? now + left * 1000 : null; // live estimate for the last stop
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
    delaySec: d ? (arrival && Math.round((arrival - d.expected_end) / 1000)) : trips.get(bus.id)?.delay ?? null,
    waiting,
    status: bus.status ?? null,
    statusAt: bus.status_at ?? null,
    trip: d ? { id: d.id, type: d.trip_type, rev: d.rev, title: d.plan?.title ?? null, seats: offered == null ? null : { offered, free: freeSeats(offered, d.load, d.walk_on), aboard: d.load.boarded + d.walk_on, booking: !!d.plan?.needs?.includes('seats') }, load: d.load_kg == null ? null : { limit: d.load_kg, kg: d.load.kg, parcels: d.load.parcels, delivered: d.load.delivered }, self: !!d.plan?.self, instant: !!d.plan?.instant, direction: d.direction, driverName: names.users.get(d.driver_id)?.name ?? null, driverPhone: names.users.get(d.driver_id)?.phone ?? null, startAt: d.start_at, expectedEnd: d.plan?.open ? null : d.expected_end, arrival } : null,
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
