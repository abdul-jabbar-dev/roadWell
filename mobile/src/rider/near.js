// What is around the student: for every route, the nearest stop, the nearest point of its road,
// and when the next bus is at each. Everything is worked out in this browser.
import { locate, measure, stopsAt } from '../line.js';
import { directionAt } from '../campus.js';

const WALK_M_PER_MIN = 75;
const DETOUR = 1.3; // streets are longer than a straight line
const metres = (a, b) => 111_320 * Math.hypot(b.lat - a.lat, (b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180));
export const walkMinutes = (m) => Math.max(0, Math.round((m * DETOUR) / WALK_M_PER_MIN));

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

// The length along a road is worked out once for each road.
const known = new WeakMap();
function roadOf(l) {
  if (!known.has(l)) {
    const path = l.path ?? l.stops.map((s) => [s.lat, s.lng]), cum = measure(path);
    known.set(l, { path, cum, along: path.length > 1 ? stopsAt(path, cum, l.stops) : [] });
  }
  return known.get(l);
}

const soonest = (list) => list.filter((x) => x.seconds != null).sort((a, b) => a.seconds - b.seconds)[0] ?? null;

/** lines: routes and running trips as drawn. Nearest first; one entry for each route and direction. */
export function around(me, lines, buses, now = Date.now()) {
  const found = new Map();
  for (const l of lines) {
    if (!l.stops.length) continue;
    const { path, cum, along } = roadOf(l);
    if (path.length < 2) continue;
    const stop = l.stops.reduce((a, b) => (metres(me, b) < metres(me, a) ? b : a));
    const road = locate(path, cum, [me.lat, me.lng]);
    const coming = buses.filter((b) => b.online && !b.waiting && b.lat != null && (l.tripId ? b.trip?.id === l.tripId : !b.trip && b.routeId === l.id));
    const key = `${l.id}-${l.direction ?? 'incoming'}`;
    const entry = found.get(key) ?? {
      key, routeId: l.id, name: l.name, color: l.color, outgoing: l.direction === 'outgoing', stop,
      walk: Math.round(metres(me, stop)), roadWalk: Math.round(road.off), point: { lat: road.point[0], lng: road.point[1] },
      stopBuses: [], roadBuses: [], planned: null, notStarted: false,
    };
    // A trip that is assigned but whose driver has not started yet: the whole road is still ahead, whatever its planned times said.
    if (l.tripId != null && buses.some((b) => b.trip?.id === l.tripId && b.waiting)) entry.notStarted = true;
    for (const bus of coming) {
      const atStop = bus.etas.find((e) => e.stopId === stop.id);
      if (atStop) entry.stopBuses.push({ bus, seconds: atStop.seconds });
      entry.roadBuses.push({ bus, seconds: etaAt(path, cum, l.stops, along, bus, road.at) });
    }
    const at = l.stops.find((s) => s.id === stop.id)?.at;
    if (at > now && (!entry.planned || at < entry.planned)) entry.planned = at;
    found.set(key, entry);
  }
  const all = [...found.values()].map(({ stopBuses, roadBuses, ...e }) => ({ ...e, atStop: soonest(stopBuses), atRoad: soonest(roadBuses) }));
  // At the university: rides that leave it. Elsewhere: rides to it. Only when there is none of that kind, the others are shown.
  const want = directionAt(me), mode = all.filter((e) => (e.outgoing ? 'outgoing' : 'incoming') === want);
  return (mode.length ? mode : all)
    .sort((a, b) => a.walk - b.walk || (a.atStop?.seconds ?? 1e9) - (b.atStop?.seconds ?? 1e9));
}
