import { snapNear, projectOnSegment, snapToPolyline, haversine, pointsOf } from './geo.js';

const FALLBACK_SPEED = 6; // m/s (~22 km/h), typical base/city bus average
const MAX_OFF_ROUTE_M = 150; // farther than this from the route => bus is off route

export const REACH_M = 1500; // no bus gets further than this between two positions; a longer gap looks at the whole line
const MIN_SPEED = 2;   // m/s
const MAX_SPEED = 15;  // m/s
const RECENCY = 0.7;   // each older sample counts this much less

/**
 * Speed (m/s) used to turn "metres remaining" into "seconds remaining".
 * Stopped samples are ignored (red lights), newer samples weigh more (reacts to jams),
 * and the result is clamped so one odd reading cannot make the ETA absurd.
 *
 * @param {Array<{speed:number|null, ts:number}>} samples recent samples, NEWEST FIRST
 * @returns {number} speed in m/s, always > 0
 */
export function chooseSpeed(samples) {
  let sum = 0, weights = 0, weight = 1;
  for (const { speed } of samples) {
    if (typeof speed !== 'number' || speed <= 1) continue;
    sum += speed * weight;
    weights += weight;
    weight *= RECENCY;
  }
  return weights ? Math.min(MAX_SPEED, Math.max(MIN_SPEED, sum / weights)) : FALLBACK_SPEED;
}

// Routes are straight lines between stops; real roads are longer, and buses wait at stops.
export const ROAD_FACTOR = 1.3;
const STOP_WAIT_S = 30;
const travelSeconds = (meters, speed, stopsBetween, factor = ROAD_FACTOR, pace = speed, wait = STOP_WAIT_S) => Math.min(meters * factor, SOON_M) / speed + Math.max(0, meters * factor - SOON_M) / pace + stopsBetween * wait;

// How fast it drives this minute says something about the next few hundred metres, and nothing about the end of the route:
// a bus that crawls out of its stop would come an hour late. Further on counts how this trip went so far.
const SOON_M = 500, USUAL_M = 2000; // m; at first the usual speed counts, as much as this stretch of road
const within = (speed) => Math.min(MAX_SPEED, Math.max(MIN_SPEED, speed));
/** m/s over the whole trip: `driven` metres in `ms`. `usual`: the speed that its times were planned with. */
export const paceOf = (driven, ms, usual = FALLBACK_SPEED) => within((Math.max(0, driven) + USUAL_M) / (Math.max(0, ms) / 1000 + USUAL_M / within(usual)));

const measured = new WeakMap(); // road -> { stops, along }: the stops of a road are always the same ones
const samePlaces = (a, b) => a === b || (a.length === b.length && a.every((s, i) => s.lat === b[i].lat && s.lng === b[i].lng));
export function alongRoad(line, stops) {
  let known = measured.get(line);
  if (!known || !samePlaces(known.stops, stops)) measured.set(line, (known = { stops, along: measureStops(line, stops) }));
  return known.along;
}
/** Metres along the road to each stop, in order. A road can pass a place twice: the first pass counts. */
function measureStops(line, stops) {
  const { cumulative } = snapToPolyline(stops[0], line);
  let from = 0;
  return stops.map((stop) => {
    let best = null, at = from;
    for (let i = from; i < line.length - 1; i++) {
      const r = projectOnSegment(stop, line[i], line[i + 1]);
      if (!best || r.dist < best.dist) { best = { dist: r.dist, along: cumulative[i] + (cumulative[i + 1] - cumulative[i]) * r.t }; at = i; }
      else if (best.dist < 60 && r.dist > best.dist + 200) break;
    }
    from = at;
    return best?.along ?? cumulative.at(-1);
  });
}

/**
 * Planned seconds from the first stop to each stop, plus the road distance.
 * Uses times learned from past trips when the whole route has them, otherwise distance and average speed.
 */
export function planRoute(stops, typical = new Map(), road = null) {
  const points = road && pointsOf(road);
  const along = points?.length > 1 && stops.length ? alongRoad(points, stops) : null;
  const learned = stops.length > 1 && stops.slice(1).every((s) => typical.has(s.id));
  const offsets = new Map();
  let meters = 0;
  stops.forEach((stop, i) => {
    if (along) meters = along[i] - along[0];
    else if (i) meters += haversine(stops[i - 1], stop);
    offsets.set(stop.id, i === 0 ? 0 : learned ? typical.get(stop.id) : travelSeconds(meters, FALLBACK_SPEED, i - 1, along ? 1 : ROAD_FACTOR));
  });
  return { offsets, meters: Math.round(meters * (along ? 1 : ROAD_FACTOR)), seconds: Math.round(offsets.get(stops.at(-1)?.id) ?? 0) };
}

/** The same for a driver who chooses the way: no road is the wrong one, and what counts is how far the last stop is. */
export function ownWay(pos, stop, samples = []) {
  const meters = haversine(pos, stop) * ROAD_FACTOR;
  return { offRoute: false, etas: [{ stopId: stop.id, name: stop.name, meters: Math.round(meters), seconds: Math.round(meters / chooseSpeed(samples)) }] };
}

/**
 * Compute per-stop ETAs for one bus.
 * @param {{lat:number,lng:number}} pos current bus position
 * @param {Array<{id:number,name:string,lat:number,lng:number,seq:number}>} stops ordered by seq
 * @param {Array<{speed:number|null, ts:number}>} samples recent samples, newest first
 * @param {Map<number,number>} [typical] usual seconds from the first stop to each stop
 * @param {Array<[number,number]>} [road] the path along real roads; without it "off route" assumes straight lines
 * @param {{along?:number, seq?:number, pace?:number, wait?:number}} [trip] how far along the line the bus was last, the last stop that is behind it, its speed so far, and the seconds at each stop when those are not in that speed
 */
export function computeEtas(pos, stops, samples = [], typical = new Map(), road = null, { along = null, seq = 0, pace, wait } = {}) {
  if (stops.length < 2) return { offRoute: false, etas: [] };
  const points = road && pointsOf(road);
  const snap = snapNear(pos, points ?? stops, along, REACH_M, MAX_OFF_ROUTE_M);
  // With the road, distances follow its bends; without it they are straight lines, stretched a little.
  const stopsAlong = points ? alongRoad(points, stops) : snap.cumulative;
  const factor = points ? 1 : ROAD_FACTOR;
  const offRoute = snap.dist > MAX_OFF_ROUTE_M;
  const speed = chooseSpeed(samples);
  const etas = [];
  let next = null; // the first stop still ahead
  stops.forEach((stop, i) => {
    const stopAlong = stopsAlong[i];
    const remaining = stopAlong - snap.alongMeters;
    if (stop.seq <= seq || remaining < -30) return; // already passed
    const meters = Math.max(0, remaining);
    let seconds = travelSeconds(meters, speed, etas.length, factor, pace, wait);
    // Beyond the next stop, how long this road usually takes beats today's momentary speed.
    if (next && typical.has(stop.id) && typical.has(next.id)) seconds = next.seconds + typical.get(stop.id) - typical.get(next.id);
    else if (!next) next = { id: stop.id, seconds };
    etas.push({
      stopId: stop.id,
      name: stop.name,
      meters: Math.round(meters),
      seconds: offRoute ? null : Math.round(seconds),
    });
  });
  return { offRoute, speed, etas };
}

// The estimate of one moment jumps: a red light, a fast stretch, a position that landed on another road. What people are told
// is one time for each stop, which follows the estimates little by little. The delay and every screen come from the same time.
const SETTLE_S = 25, SETTLE_NEAR_S = 6, NEAR_S = 120; // it has mostly followed after this long; sooner for a stop that comes up
const LONG_WAY = 3, LONG_WAY_M = 300;                 // more than this many times the straight way from stop to stop cannot be
const JUMP_M = 300, JUMP_SPEED = 40;                  // m, m/s: nothing drives this far in that time
const KEEP_GOOD_MS = 5 * 60_000;                      // ... unless it stays like that: then it is a bridge, or a road around
/**
 * `raw`: what computeEtas gave for the position `pos` (with its `ts`). `last`: what this gave before, for the same trip, or null.
 * Returns { at, ts, good, times: Map(stop id -> epoch ms) }. Off the route there are none; `kept` are those from before.
 */
export function steady(raw, pos, stops, last) {
  if (last && haversine(last.at, pos) > JUMP_M + (JUMP_SPEED * Math.max(0, pos.ts - last.ts)) / 1000) last = null; // it was not there before, or was set down somewhere else
  const spot = { lat: pos.lat, lng: pos.lng };
  if (raw.offRoute) return { at: spot, ts: last?.ts ?? pos.ts, good: last?.good ?? 0, times: new Map(), kept: last?.kept ?? last?.times };
  const place = new Map(stops.map((s) => [s.id, s])), dt = last ? Math.max(0, pos.ts - last.ts) / 1000 : Infinity;
  let straight = 0, from = pos, odd = false;
  for (const e of raw.etas) { const to = place.get(e.stopId); straight += haversine(from, to); from = to; if (e.meters > straight * LONG_WAY + LONG_WAY_M) odd = true; }
  const keep = odd && last?.good && pos.ts - last.good < KEEP_GOOD_MS;
  const times = new Map();
  let before = 0;
  for (const { stopId, seconds } of raw.etas) {
    if (seconds == null) continue;
    const now = pos.ts + seconds * 1000, old = (last?.kept ?? last?.times)?.get(stopId);
    let at = now;
    if (old != null) at = keep ? old : old + (now - old) * (1 - Math.exp(-dt / (seconds < NEAR_S ? SETTLE_NEAR_S : SETTLE_S)));
    else if (keep) continue;
    times.set(stopId, before = Math.max(before, Math.round(at))); // never before the stop in front of it
  }
  return { at: spot, ts: pos.ts, good: odd ? last?.good ?? 0 : pos.ts, times };
}
