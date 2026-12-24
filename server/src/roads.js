import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { atAnyBase } from './orgs.js';
import { haversine, once, pointsOf, snapToPolyline } from './geo.js';

// Turns a route's stops into the path along real roads, using the free Valhalla routing server run
// by FOSSGIS, in its "bus" mode: it keeps to main roads where a car router would cut through lanes.
// It only draws better lines: whenever it is unavailable the app falls back to straight lines.
// Fair use only, so results are cached and requests are queued. Set ROAD_URL to your own Valhalla
// server's /route address, or to '' to switch this off.
const BASE = process.env.ROAD_URL ?? 'https://valhalla1.openstreetmap.de/route';
const BUS = { use_living_streets: 0, use_tracks: 0, service_penalty: 300 }; // stay out of lanes and alleys
const RETRY_MS = 60_000;
const MAX_CACHED = 2000; // shared by all customers

// key -> [[lat, lng], ...]. Kept on disk too, so a saved route keeps the same curve after a restart,
// even when the routing server cannot be reached.
const FILE = process.env.ROAD_FILE || fileURLToPath(new URL('../road-cache.json', import.meta.url));
const stored = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return []; } };
const cache = new Map(BASE ? stored() : []);
const persist = () => {
  try {
    fs.writeFileSync(`${FILE}.tmp`, JSON.stringify([...cache]));
    fs.renameSync(`${FILE}.tmp`, FILE);
  } catch (e) { console.error('[roads]', e.message); }
};
const pending = new Map(); // key -> promise
const failed = new Map();  // key -> time of the failure
let queue = Promise.resolve();

const plainKey = once((stops) => stops.map((s) => `${s.lng.toFixed(6)},${s.lat.toFixed(6)}${s.through ? '*' : ''}`).join(';'));
// The number goes up when the way of routing changes, so that saved routes are worked out again.
const keyOf = (stops) => `4|${plainKey(stops)}`;
/** A path saved the old way: better than straight lines while the new one is not there yet. */
const older = (stops) => cache.get(`3|${plainKey(stops)}`) ?? cache.get(`2|${plainKey(stops)}`) ?? cache.get(plainKey(stops)) ?? null;

// A dragged point is only there to choose a road: any street, but not a service lane or alley, and the
// bus does not stop or turn round at it. Within `radius` metres the router takes the better road, so a
// point beside a main road stays on it, and either side of a divided road will do. At a stop on the way the bus drives on: no U-turn there.
const location = (p, i, all, uturn) => (p.through
  ? { lat: p.lat, lon: p.lng, type: 'through', radius: 30, search_filter: { min_road_class: 'residential' } }
  : { lat: p.lat, lon: p.lng, type: uturn || i === 0 || i === all.length - 1 ? 'break' : 'break_through' });

async function ask(stops, uturn) {
  const res = await fetch(BASE, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': 'routewell' },
    body: JSON.stringify({ locations: stops.map((p, i) => location(p, i, stops, uturn)), costing: 'bus', costing_options: { bus: BUS } }),
    signal: AbortSignal.timeout(5000),
  });
  return (await res.json()).trip.legs.map((leg) => decodePolyline(leg.shape));
}

// A pin on the other side of a divided road can be reached only by driving on to the next gap and back, sometimes for
// kilometres. No bus does that: people cross the road to it. So such a stop does not bend the way; the line drives past it.
const DETOUR = 3, DETOUR_M = 150; // a leg this many times the straight way, and this much longer
const BESIDE_M = 80;              // the line has to come this near to a stop, or the long way is the only one: a bridge, a loop
const lengthOf = (leg) => leg.reduce((m, [lat, lng], i) => (i ? m + haversine({ lat: leg[i - 1][0], lng: leg[i - 1][1] }, { lat, lng }) : 0), 0);
const isDetour = (leg, a, b) => { const straight = haversine(a, b), m = lengthOf(leg); return m > straight * DETOUR && m > straight + DETOUR_M; };
/** The line through these points. `ask(points)` gives the legs between them. The ends and dragged points always count. */
export async function throughStops(points, ask) {
  const legs = await ask(points), long = legs.map((leg, i) => isDetour(leg, points[i], points[i + 1])), whole = legs.flat();
  const loose = new Set(points.filter((p, i) => i > 0 && i < points.length - 1 && !p.through && (long[i - 1] || long[i])));
  for (let tries = 0; loose.size && tries < 3; tries++) {
    const line = (await ask(points.filter((p) => !loose.has(p)))).flat(), at = pointsOf(line);
    const far = [...loose].filter((p) => snapToPolyline(p, at).dist > BESIDE_M);
    if (!far.length) return lengthOf(line) < lengthOf(whole) ? line : whole;
    for (const p of far) loose.delete(p);
  }
  return whole;
}
const pause = () => new Promise((r) => setTimeout(r, 1000).unref()); // fair use: one question a second

// Valhalla sends each leg as an encoded polyline with 6 decimals.
function decodePolyline(text) {
  const out = [];
  let i = 0, lat = 0, lng = 0;
  const next = () => {
    let shift = 0, value = 0, byte;
    do {
      byte = text.charCodeAt(i++) - 63;
      value |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    return value & 1 ? ~(value >> 1) : value >> 1;
  };
  while (i < text.length) {
    lat += next();
    lng += next();
    out.push([lat / 1e6, lng / 1e6]);
  }
  return out;
}

/** A stop row as stored (`via` and `back` are JSON text) -> with via as a list of [lat, lng], and back as one [lat, lng] or null. */
export const withVia = (s) => ({ ...s, via: s.via ? JSON.parse(s.via) : [], back: s.back ? JSON.parse(s.back) : null });

/** Everything the road must pass through: each stop, then the dragged points on the way to the next one. */
export const waypoints = once((stops) => stops.flatMap((s, i) => [
  s, ...(i < stops.length - 1 ? (s.via ?? []).map(([lat, lng]) => ({ lat, lng, through: true })) : []),
]));

// The admin sets one path, and everyone sees that one. A trip from the base is the same path driven
// backwards, so it is always worked out in the direction that ends at the base. Unless some stop has its own place for the
// way back (`own`): then that way is a road of its own.
const homeward = (stops) => stops.length > 1 && !stops.some((s) => s.own) && atAnyBase(stops[0]) && !atAnyBase(stops.at(-1));
const flip = once((list) => list.toReversed());
const turned = (path) => (path ? flip(path) : null);

/** Is the path for these stops the one worked out by today's rules, not an older one standing in? */
export const isCurrent = (stops) => (homeward(stops) ? isCurrent(flip(stops)) : cache.has(keyOf(stops)));

/** The road path if we already have it, else null. Never waits. */
export const cachedRoad = (stops) => (homeward(stops) ? turned(cachedRoad(flip(stops))) : cache.get(keyOf(stops)) ?? older(stops));

/** The road path if it is ready soon, else null: a page must not wait for a slow routing server. */
export const roadSoon = (stops, ms = 2500) => {
  if (homeward(stops)) return Promise.resolve(roadSoon(flip(stops), ms)).then(turned);
  return cache.get(keyOf(stops)) ?? Promise.race([roadPath(stops), new Promise((r) => setTimeout(r, ms, older(stops)))]);
};

/** The road path through the stops in order, or null if it cannot be found. */
export function roadPath(stops) {
  if (!BASE || stops.length < 2) return Promise.resolve(null);
  if (homeward(stops)) return roadPath(flip(stops)).then(turned);
  const key = keyOf(stops);
  if (cache.has(key)) return Promise.resolve(cache.get(key));
  if (pending.has(key)) return pending.get(key);
  if (Date.now() - (failed.get(key) ?? 0) < RETRY_MS) return Promise.resolve(older(stops));

  const request = queue.then(async () => {
    try {
      // Where driving on is impossible (a dead end), allow turning round after all.
      let asked = 0;
      const legs = async (points) => { if (asked++) await pause(); return ask(points, false).catch(() => ask(points, true)); };
      const path = await throughStops(stops, legs);
      if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value);
      cache.set(key, path);
      persist();
      return path;
    } catch {
      failed.set(key, Date.now());
      return older(stops);
    } finally {
      pending.delete(key);
    }
  });
  pending.set(key, request);
  queue = request.then(pause);
  return request;
}

// ---------- the way of a rider to the bus ----------
// Along streets, bridges and crossings, for somebody who does not want to run across the road. Asked for only when they press
// for it (never while the phone only tells where it is), and kept for a few minutes.
const WALK_KMH = 4.5, WALK_KEEP_MS = 5 * 60_000, WALKS = 300;
const walks = new Map(); // key -> { at, way: a promise of { path, meters, seconds } or null }
export function walkWay(from, to, now = Date.now()) {
  if (!BASE) return Promise.resolve(null);
  const point = (p, digits) => `${p.lat.toFixed(digits)},${p.lng.toFixed(digits)}`, key = `${point(from, 4)}>${point(to, 5)}`; // about ten metres more or less are the same place
  const had = walks.get(key);
  if (had && now - had.at < WALK_KEEP_MS) return had.way;
  const way = queue.then(async () => {
    const res = await fetch(BASE, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'user-agent': 'routewell' },
      body: JSON.stringify({ locations: [from, to].map((p) => ({ lat: Number(p.lat.toFixed(5)), lon: Number(p.lng.toFixed(5)) })), costing: 'pedestrian', costing_options: { pedestrian: { walking_speed: WALK_KMH } } }),
      signal: AbortSignal.timeout(6000),
    });
    const { summary, legs } = (await res.json()).trip;
    return { path: legs.flatMap((leg) => decodePolyline(leg.shape)), meters: Math.round(summary.length * 1000), seconds: Math.round(summary.time) };
  }).catch(() => { walks.delete(key); return null; });
  walks.delete(key);
  if (walks.size >= WALKS) walks.delete(walks.keys().next().value);
  walks.set(key, { at: now, way });
  queue = way.then(pause);
  return way;
}
