// Pure trip logic: which stops a bus has passed, and whether it is running late.
import { projectOnSegment, haversine } from './geo.js';

export const STOP_RADIUS_M = 60;
export const ARRIVE_M = 100; // this close to the end of the route, the trip is over
const AWAY_M = 300;          // ... but only for a bus that has been at least this far from it
const SCHEDULE_WINDOW_MS = 45 * 60_000; // a departure further off than this belongs to no timetable slot
const MIN_TRIPS = 3;                    // travel times are trusted only after this many trips

export const newTrip = (now) => ({ start: now, passed: new Map(), lastSeq: 0, atStart: null, prev: null, sched: null, delay: null, away: false, line: null, here: null, joined: null, reached: null });

const BEHIND_M = 50;     // a stop this far behind the bus is passed, also when the bus did not come close to it
const SAME_PASS_M = 400; // a stop beside the bus, but this much further along the line, is for later: the road comes here twice
/** Stops that the bus has left behind without coming close: no signal there, or the pin is on another road. [{stop, ts}] */
function leftBehind(trip, stops, along, fix) {
  if (trip.here == null || trip.reached?.along == null || trip.joined?.along == null) return [];
  // Only on the way that it really drove: not before the place where it began, and not while it is still coming to its start.
  const out = stops.flatMap((stop, i) => (i && i < stops.length - 1 && stop.seq > trip.lastSeq && along[i] >= trip.joined.along && along[i] < trip.reached.along - BEHIND_M ? [{ stop, along: along[i] }] : []));
  if (!out.length) return [];
  const a = trip.before ?? { along: trip.joined.along, ts: trip.joined.ts }, b = { along: trip.reached.along, ts: fix.ts };
  return out.map((x) => ({ stop: x.stop, behind: true, ts: b.along > a.along ? Math.round(Math.min(b.ts, Math.max(a.ts, a.ts + ((x.along - a.along) / (b.along - a.along)) * (b.ts - a.ts)))) : fix.ts }));
}

/**
 * Feed one position into a trip. Returns the stops newly passed as [{stop, ts, behind}].
 * The first stop counts when the bus LEAVES it (departure), the others when it reaches them.
 * `along`: metres along the line to each stop. With it a stop also counts once it is behind the bus (`behind`).
 */
export function advanceTrip(trip, stops, fix, along = null) {
  if (!stops.length) return [];
  const out = [];
  // Check the whole stretch since the last position, so a fast bus cannot jump over a stop.
  const prev = trip.prev && fix.ts - trip.prev.ts < 30_000 && haversine(trip.prev, fix) < 500 ? trip.prev : fix;
  trip.prev = fix;
  const end = stops.at(-1);
  const near = (stop) => projectOnSegment(stop, prev, fix).dist <= (stop === end ? ARRIVE_M : STOP_RADIUS_M);
  if (haversine(end, fix) > Math.min(AWAY_M, haversine(stops[0], end) / 2)) trip.away = true;
  const record = (stop, ts, behind = false) => {
    trip.passed.set(stop.id, ts);
    trip.lastSeq = Math.max(trip.lastSeq, stop.seq);
    out.push({ stop, ts, behind });
  };

  const [first, ...rest] = stops;
  if (trip.lastSeq < first.seq) {
    if (haversine(first, fix) <= STOP_RADIUS_M) { trip.atStart = fix.ts; return out; } // still waiting there
    if (trip.atStart != null) record(first, trip.atStart);
    else if (near(first)) record(first, fix.ts);
  }
  const later = along && trip.here != null ? (stop) => along[stops.indexOf(stop)] > trip.here + SAME_PASS_M : () => false;
  const beside = rest.filter((stop) => stop.seq > trip.lastSeq && (stop !== end || trip.away) && near(stop) && !later(stop));
  const behind = along ? leftBehind(trip, stops, along, fix).filter((x) => !beside.includes(x.stop)) : [];
  for (const x of [...beside.map((stop) => ({ stop, ts: fix.ts })), ...behind].sort((a, b) => a.stop.seq - b.stop.seq)) record(x.stop, x.ts, x.behind);
  return out;
}

/** Epoch ms of the timetable departure ('HH:MM', server local time) closest to `ts`, or null. */
export function matchSchedule(departures, ts) {
  let best = null;
  for (const hhmm of departures) {
    const [h, m] = hhmm.split(':').map(Number);
    const d = new Date(ts);
    d.setHours(h, m, 0, 0);
    const t = d.getTime();
    if (Math.abs(ts - t) <= SCHEDULE_WINDOW_MS && (best == null || Math.abs(ts - t) < Math.abs(ts - best))) best = t;
  }
  return best;
}

/**
 * Delay (seconds, + is late) when the bus passes a stop that is usually `usual` seconds after departure.
 * A trip started mid-route has no departure yet, so work back to it: ts - usual.
 * Returns {sched, delay}; both null when no timetable slot fits.
 */
export function timetable(sched, departures, ts, usual) {
  const slot = sched ?? matchSchedule(departures, ts - usual * 1000);
  return { sched: slot, delay: slot == null ? null : Math.round((ts - slot) / 1000 - usual) };
}

/** Typical seconds from the first stop to each stop: median over past trips. */
export function typicalTimes(rows, firstStopId) {
  const trips = new Map();
  for (const r of rows) {
    const key = `${r.bus_id}:${r.trip}`;
    if (!trips.has(key)) trips.set(key, new Map());
    trips.get(key).set(r.stop_id, r.ts);
  }
  const samples = new Map();
  for (const passes of trips.values()) {
    const start = passes.get(firstStopId);
    if (start == null) continue;
    for (const [stopId, ts] of passes) {
      if (ts < start) continue; // passed before this stop: the trip ran the other way
      if (!samples.has(stopId)) samples.set(stopId, []);
      samples.get(stopId).push((ts - start) / 1000);
    }
  }
  const out = new Map();
  for (const [stopId, list] of samples) {
    if (list.length < MIN_TRIPS) continue;
    list.sort((a, b) => a - b);
    const mid = list.length >> 1;
    out.set(stopId, list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2);
  }
  return out;
}
