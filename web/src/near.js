// What is around the rider: for every route, the nearest stop, the nearest point of its road,
// and when the next bus is at each. Everything is worked out in this browser.
import { locate, measure, stopsAt } from './line.js';

const WALK_M_PER_MIN = 75; // 4.5 km/h, straight there; the real way is asked for by the rider (Cross.jsx)
export const metres = (a, b) => 111_320 * Math.hypot(b.lat - a.lat, (b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180));
export const walkMinutes = (m) => Math.max(0, Math.round(m / WALK_M_PER_MIN));
const WAY_MS = 10 * 60_000, WAY_OFF_M = 150;
/** What is left of a real way { from, to, path, meters, seconds, at }, or null when it is old, for another place, or the rider went elsewhere. */
export function wayLeft(way, me, to, now = Date.now()) {
  if (!way || !me || !to || now - way.at > WAY_MS || metres(way.to, to) > 30) return null;
  const cum = measure(way.path), on = locate(way.path, cum, [me.lat, me.lng]), part = on && 1 - on.at / (cum.at(-1) || 1);
  return !on || on.off > WAY_OFF_M ? null : { minutes: Math.max(1, Math.round((way.seconds / 60) * part)), meters: Math.round(way.meters * part) };
}

/** Seconds until the bus passes `at` metres along the line, from its times at the stops ahead. Null once it has passed. */
function etaAt(line, cum, stops, along, bus, at) {
  const from = locate(line, cum, [bus.lat, bus.lng]);
  if (from.off > 150 || at < from.at - 60) return null;
  let before = { at: from.at, seconds: 0 };
  for (const [i, stop] of stops.entries()) {
    const seconds = bus.etas.find((e) => e.stopId === stop.id)?.seconds;
    if (seconds == null || along[i] < from.at - 60) continue;
    if (along[i] >= at) {
      const part = along[i] > before.at ? Math.max(0, Math.min(1, (at - before.at) / (along[i] - before.at))) : 1;
      return Math.round(before.seconds + (seconds - before.seconds) * part);
    }
    before = { at: along[i], seconds };
  }
  return null;
}

const soonest = (list) => list.filter((x) => x.seconds != null).sort((a, b) => a.seconds - b.seconds)[0] ?? null;

const soon = (r) => r.atStop?.seconds ?? (r.silent ? 1e8 : 1e9);

/** lines: routes and running trips as drawn. Nearest first; one entry for each route and direction. */
export function around(me, lines, buses, now = Date.now()) {
  const found = new Map();
  for (const l of lines) {
    if (!l.stops.length) continue;
    const path = l.path ?? l.stops.map((s) => [s.lat, s.lng]);
    if (path.length < 2) continue;
    const cum = measure(path), along = stopsAt(path, cum, l.stops);
    const stop = l.stops.reduce((a, b) => (metres(me, b) < metres(me, a) ? b : a));
    const road = locate(path, cum, [me.lat, me.lng]);
    const coming = buses.filter((b) => b.online && !b.waiting && b.lat != null && (l.tripId ? b.trip?.id === l.tripId : !b.trip && b.routeId === l.id));
    const key = `${l.id ?? `trip${l.tripId}`}-${l.direction ?? 'incoming'}`;
    const entry = found.get(key) ?? {
      key, routeId: l.id, name: l.name, color: l.color, outgoing: l.direction === 'outgoing', stop,
      walk: Math.round(metres(me, stop)), roadWalk: Math.round(road.off), point: { lat: road.point[0], lng: road.point[1] },
      stopBuses: [], roadBuses: [], planned: null, silent: false,
    };
    for (const bus of coming) {
      const atStop = bus.etas.find((e) => e.stopId === stop.id);
      if (atStop) entry.stopBuses.push({ bus, seconds: atStop.seconds });
      entry.roadBuses.push({ bus, seconds: etaAt(path, cum, l.stops, along, bus, road.at) });
    }
    if (l.tripId && buses.some((b) => b.trip?.id === l.tripId && !b.online && !b.waiting && !b.passed?.includes(stop.id))) entry.silent = true; // on its way, but nothing is heard of it now
    const at = l.tripId && buses.find((b) => b.trip?.id === l.tripId)?.passed?.includes(stop.id) ? null : l.stops.find((s) => s.id === stop.id)?.at;
    if (at > now && (!entry.planned || at < entry.planned)) entry.planned = at;
    found.set(key, entry);
  }
  return [...found.values()]
    .map(({ stopBuses, roadBuses, ...e }) => ({ ...e, atStop: soonest(stopBuses), atRoad: soonest(roadBuses) }))
    .sort((a, b) => a.walk - b.walk || soon(a) - soon(b));
}

const SAME_M = 80; // this close to a stop, one waits at the stop
/** Where one can wait near `at`: { tripId, line, stopId, name, lat, lng }, a stop that a running trip still comes to, else the point of its road. Null when no trip passes within `reach` metres. */
export function waitPoint(at, lines, buses, reach) {
  let best = null;
  for (const l of lines) {
    const bus = l.tripId && buses.find((b) => b.trip?.id === l.tripId), path = l.path ?? l.stops.map((s) => [s.lat, s.lng]);
    if (!bus || path.length < 2) continue;
    const road = locate(path, measure(path), [at.lat, at.lng]), point = { lat: road.point[0], lng: road.point[1] };
    if (road.off > reach || (best && best.off <= road.off)) continue;
    const stop = stopsLeft(l, bus).map((s) => [metres(s, at), s]).filter(([m]) => m <= Math.max(SAME_M, reach)).sort((a, b) => a[0] - b[0])[0]?.[1];
    best = { off: road.off, tripId: l.tripId, line: l.name, stopId: stop?.id ?? null, name: stop?.name ?? null, lat: stop?.lat ?? point.lat, lng: stop?.lng ?? point.lng };
  }
  return best;
}
/** The stops that this trip has not been through. */
export const stopsLeft = (line, bus) => line.stops.filter((s) => bus.waiting || !bus.passed?.includes(s.id));
/** The running trip that comes to one of these stops first: { tripId, stopId }, or null. */
export function tripTo(ids, lines, buses) {
  const all = lines.flatMap((l) => { const bus = l.tripId && buses.find((b) => b.trip?.id === l.tripId), stop = bus && stopsLeft(l, bus).find((s) => ids.has(s.id)); return stop ? [{ tripId: l.tripId, stopId: stop.id, seconds: bus.etas?.find((e) => e.stopId === stop.id)?.seconds ?? 1e9 }] : []; });
  return all.sort((a, b) => a.seconds - b.seconds)[0] ?? null;
}
