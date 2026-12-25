// What the rider wants to know, worked out on the phone: what is around them, the next bus at their stop, and when to set off.
// The same rules as web/src/near.js, advice.js and RiderMap.jsx. No phone code in here, so that it can be tested.
import { locate, measure, metres, stopsAt } from '../common/line.js';

const WALK_M_PER_MIN = 75; // 4.5 km/h, straight there; the real way is asked for by the rider (cross.js)
export const SAME_M = 80;       // two stops this close are one place: every route has stops of its own
export const WALKED_M = 3000;   // farther away nobody walks: then the chosen time counts
const FAR_MIN = 20;      // nobody runs for a bus that far away
const BESIDE_M = 150;    // stops that differ by less are equally near
export const walkMinutes = (m) => Math.max(0, Math.round(m / WALK_M_PER_MIN));
const WAY_MS = 10 * 60_000, WAY_OFF_M = 150;
/** Minutes left of a real way { from, to, path, seconds, at }, or null when it is old, for another place, or the rider went elsewhere. */
export function wayLeft(way, me, to, now = Date.now()) {
  if (!way || !me || !to || now - way.at > WAY_MS || metres(way.to, to) > 30) return null;
  const cum = measure(way.path), on = locate(way.path, cum, [me.lat, me.lng]);
  return !on || on.off > WAY_OFF_M ? null : { minutes: Math.max(1, Math.round((way.seconds / 60) * (1 - on.at / (cum.at(-1) || 1)))), meters: Math.round(way.meters * (1 - on.at / (cum.at(-1) || 1))) };
}

// ---------- what is around ----------
// The length along a road is worked out once for each road, and where the rider is on it once for each place.
const roads = new WeakMap();
function roadOf(l) {
  if (!roads.has(l)) {
    const path = l.path ?? l.stops.map((s) => [s.lat, s.lng]), cum = measure(path);
    roads.set(l, { path, cum, along: path.length > 1 ? stopsAt(path, cum, l.stops) : [], me: null, at: null });
  }
  return roads.get(l);
}
function placeOn(l, me) {
  const r = roadOf(l);
  if (r.path.length < 2) return null;
  if (r.me?.lat !== me.lat || r.me?.lng !== me.lng) {
    const stop = l.stops.reduce((a, b) => (metres(me, b) < metres(me, a) ? b : a)), road = locate(r.path, r.cum, [me.lat, me.lng]);
    r.me = me; r.at = { stop, road, walk: Math.round(metres(me, stop)) };
  }
  return { ...r, ...r.at };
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

/** The key of a line in what is around: one for each route and direction. */
export const keyOf = (l) => `${l.id ?? `trip${l.tripId}`}-${l.direction ?? 'incoming'}`;
/** Where `at` is on one line: { routeId, tripId, key, stop: its nearest stop, point: the nearest point of its road, off: metres from it }. */
export function lineHit(l, at) {
  const r = roadOf(l);
  if (r.path.length < 2 || !l.stops.length) return null;
  const road = locate(r.path, r.cum, [at.lat, at.lng]), stop = l.stops.reduce((a, b) => (metres(at, b) < metres(at, a) ? b : a));
  return { routeId: l.id ?? null, tripId: l.tripId ?? null, key: keyOf(l), stop, point: { lat: road.point[0], lng: road.point[1] }, off: road.off };
}
/** The line whose road passes nearest to `at`, not farther than `reach` metres; null when none does. */
export const lineAt = (at, lines, reach) => lines.map((l) => lineHit(l, at)).filter((h) => h && h.off <= reach).sort((a, b) => a.off - b.off)[0] ?? null;

/** `lines`: routes and running trips as drawn. Nearest first; one entry for each route and direction. */
export function around(me, lines, buses, now = Date.now()) {
  const found = new Map();
  for (const l of lines) {
    const on = l.stops.length ? placeOn(l, me) : null;
    if (!on) continue;
    const { path, cum, along, stop, road, walk } = on;
    const key = keyOf(l);
    const entry = found.get(key) ?? {
      key, routeId: l.id, name: l.name, color: l.color, outgoing: l.direction === 'outgoing', stop, walk, roadWalk: Math.round(road.off), point: { lat: road.point[0], lng: road.point[1] },
      stopBuses: [], roadBuses: [], planned: null,
    };
    for (const bus of buses) {
      if (!bus.online || bus.waiting || bus.lat == null || !(l.tripId ? bus.trip?.id === l.tripId : !bus.trip && bus.routeId === l.id)) continue;
      const atStop = bus.etas?.find((e) => e.stopId === stop.id);
      if (atStop) entry.stopBuses.push({ bus, seconds: atStop.seconds });
      entry.roadBuses.push({ bus, seconds: etaAt(path, cum, l.stops, along, bus, road.at) });
    }
    const at = l.tripId && (busOf(l, buses) ?? l).passed?.includes(stop.id) ? null : l.stops.find((s) => s.id === stop.id)?.at;
    if (at > now && (!entry.planned || at < entry.planned)) entry.planned = at;
    found.set(key, entry);
  }
  return [...found.values()].map(({ stopBuses, roadBuses, ...e }) => ({ ...e, atStop: soonest(stopBuses), atRoad: soonest(roadBuses) }))
    .sort((a, b) => a.walk - b.walk || (a.atStop?.seconds ?? 1e9) - (b.atStop?.seconds ?? 1e9));
}

// ---------- where to wait ----------
/** The stops that this trip has not been through. */
export const stopsLeft = (line, bus) => line.stops.filter((s) => bus.waiting || !bus.passed?.includes(s.id));
const busOf = (l, buses) => (l.tripId ? buses.find((b) => b.trip?.id === l.tripId) : null);
/** Where one can wait near `at`: { tripId, line, stopId, name, lat, lng }, a stop that a running trip still comes to, else the point of its road. Null when no trip passes within `reach` metres. */
export function waitPoint(at, lines, buses, reach) {
  let best = null;
  for (const l of lines) {
    const bus = busOf(l, buses), { path, cum } = bus ? roadOf(l) : {};
    if (!bus || path.length < 2) continue;
    const road = locate(path, cum, [at.lat, at.lng]);
    if (road.off > reach || (best && best.off <= road.off)) continue;
    const stop = stopsLeft(l, bus).map((s) => [metres(s, at), s]).filter(([m]) => m <= Math.max(SAME_M, reach)).sort((a, b) => a[0] - b[0])[0]?.[1];
    best = { off: road.off, tripId: l.tripId, routeId: l.id ?? null, key: keyOf(l), line: l.name, stopId: stop?.id ?? null, name: stop?.name ?? null, lat: stop?.lat ?? road.point[0], lng: stop?.lng ?? road.point[1] };
  }
  return best;
}
/** The running trip that comes to one of these stops first: { tripId, stopId }, or null. */
export function tripTo(ids, lines, buses) {
  const all = lines.flatMap((l) => { const bus = busOf(l, buses), stop = bus && stopsLeft(l, bus).find((s) => ids.has(s.id)); return stop ? [{ tripId: l.tripId, stopId: stop.id, seconds: bus.etas?.find((e) => e.stopId === stop.id)?.seconds ?? 1e9 }] : []; });
  return all.sort((a, b) => a.seconds - b.seconds)[0] ?? null;
}

// ---------- what the rider looks at ----------
/**
 * The routes and trips on the screen, { routes: [ids], trips: [ids] }: the server tells live of these only.
 * The chosen route, else those that come to the stop on the first page. Beside it `trips`, what was opened or is ridden on,
 * and `at`, a stop that was tapped on the map.
 */
export function viewOf({ lines, routes, route, stop, at, trips = [] }) {
  const ids = { routes: new Set(route ? [route] : []), trips: new Set(trips.filter((id) => id != null)) };
  for (const place of [route ? null : stop, at]) {
    if (!place) continue;
    for (const l of [...(routes ?? []), ...lines]) {
      if (!l.stops.some((s) => metres(s, place) <= SAME_M)) continue;
      if (l.id != null) ids.routes.add(l.id); else ids.trips.add(l.tripId); // a trip without a route
    }
  }
  const list = (set) => [...set].sort((a, b) => a - b);
  return { routes: list(ids.routes), trips: list(ids.trips) };
}
/** The code in what somebody typed or pasted: the link of a route, or only its code. Null when there is none. */
export const codeIn = (text) => (/#\/?route\/([a-z0-9]{8})(?![a-z0-9])/i.exec(text) ?? /^\s*([a-z0-9]{8})\s*$/i.exec(text))?.[1].toUpperCase() ?? null;

// ---------- the rider's stop ----------
/** One place, like the base, is a stop of several routes. The ids of all of them. */
export const samePlace = (stop, lines) => new Set(stop ? [stop.id, ...lines.flatMap((l) => l.stops).filter((s) => metres(s, stop) <= SAME_M).map((s) => s.id)] : []);
/** The trips of the board with the stops that their vehicles, as far as they are known live, have been through since. An early one does not come there again. */
export const withPassed = (trips, buses) => (buses.some((b) => b.trip && b.passed?.length) ? trips?.map((t) => { const { passed } = (t.active && buses.find((b) => b.trip?.id === t.id)) || {}; return passed?.length ? { ...t, passed } : t; }) : trips);
/** The next planned time at a place today: { at, route, direction }, or null. */
export const plannedAt = (trips, ids, { routeId = null, direction = null } = {}, now = Date.now()) => (trips ?? [])
  .filter((t) => !t.endedAt && (!routeId || t.routeId === routeId) && (!direction || t.direction === direction))
  .flatMap((t) => t.stops.filter((s) => ids.has(s.id) && s.at > now && !t.passed?.includes(s.id)).map((s) => ({ at: s.at, route: t.routeName, direction: t.direction })))
  .sort((a, b) => a.at - b.at)[0] ?? null;

/**
 * The running trips that still come to the rider, the one for the top of the page first. The nearest is always first; of those that are
 * equally near, one that can take them, then the route they ride most (`used`: { route id: times }), then the soonest.
 * With a stop of their own, a chosen route or a line `picked` in the list of what is near: only trips of that.
 */
export function tripsFor({ lines, buses, near, own, route, picked, used = {} }) {
  const only = near.some((r) => r.key === picked) ? picked : null, byKey = new Map(near.map((r) => [r.key, r])), found = [];
  for (const l of lines) {
    const spot = l.tripId && byKey.get(keyOf(l)), stop = l.tripId && (own ?? (spot && l.stops.reduce((a, b) => (metres(spot.stop, b) < metres(spot.stop, a) ? b : a), l.stops[0])));
    if (!stop || (route && l.id !== route) || (only && keyOf(l) !== only)) continue;
    const here = l.stops.filter((s) => metres(s, stop) <= SAME_M), bus = busOf(l, buses);
    if (!here.length || (!bus?.waiting && here.every((s) => (bus ?? l).passed?.includes(s.id)))) continue;
    found.push({ line: l, walk: own ? 0 : spot.walk, cannot: ['full', 'broken'].includes(bus?.status) ? 1 : 0, times: used[l.id] ?? 0, seconds: (bus?.online && !bus.waiting && bus.etas?.find((e) => here.some((s) => s.id === e.stopId))?.seconds) || (bus?.waiting ? 2e9 : 1e9) });
  }
  const nearest = Math.min(...found.map((x) => x.walk)), place = (x) => (x.walk <= nearest + BESIDE_M ? 0 : x.walk);
  return found.sort((a, b) => place(a) - place(b) || a.cannot - b.cannot || b.times - a.times || a.seconds - b.seconds || a.line.tripId - b.line.tripId);
}

/**
 * Everything the first page and the map show.
 * `riding`: on a bus nothing is near any more: only a stop that the rider chose counts. `way`: a real way on foot, see cross.js.
 * `trip`: the running trip that the rider chose; else the first of tripsFor() is taken by itself. All is about that one: at their own stop when
 * it goes there, else at its nearest stop. `mine`: { line, bus, auto }; `first`: the trips to know live, so that the right one can be taken.
 * `route`, `stopId`: what the rider chose for good. `picked`: what they tapped in the list of what is near. `walk`: the minutes they said they need.
 */
export function look({ lines, routes, trips: listed, buses, here, route, stopId, picked, walk, trip = null, used, riding = false, way = null }, now = Date.now()) {
  const trips = withPassed(listed, buses);
  const wish = stopId == null ? null : [...(routes ?? []), ...lines].flatMap((r) => r.stops).find((s) => s.id === stopId) ?? null, nearby = here && !riding ? around(here, lines, buses, now) : [];
  const first = riding ? [] : tripsFor({ lines, buses, near: nearby, own: wish, route, picked, used }), [best] = first;
  // Nobody is sent far for a trip that runs now while a later one comes to the very nearest stop.
  const fits = best && (wish || best.walk <= FAR_MIN * WALK_M_PER_MIN || best.walk <= nearby[0].walk + BESIDE_M || !plannedAt(trips, samePlace(nearby[0].stop, lines), {}, now));
  const said = (trip != null && !riding && lines.find((l) => l.tripId === trip)) || null, line = said ?? (fits ? best.line : null), key = line ? keyOf(line) : picked;
  // Another trip of the same route would be counted in with it.
  const near = line && nearby.length ? around(here, [line, ...lines.filter((l) => keyOf(l) !== key)], buses, now) : nearby;
  const chosen = near.find((r) => r.key === key) ?? near.find((r) => r.routeId === route) ?? near[0] ?? null;
  const own = wish && (!line || line.stops.some((x) => metres(x, wish) <= SAME_M)) ? wish : null;
  const stop = own ?? chosen?.stop ?? null, ids = samePlace(stop, lines);
  const toStop = here && stop ? metres(here, stop) : null;
  const walkTo = !here || !stop || riding ? null : own || !chosen ? stop : chosen.roadWalk < chosen.walk - 150 ? chosen.point : chosen.stop;
  const real = walkTo && metres(walkTo, stop) < SAME_M ? wayLeft(way, here, walkTo, now) : null;
  const known = toStop != null && toStop <= WALKED_M ? real?.minutes ?? walkMinutes(toStop) : null; // from where the rider is, when that is known
  const all = buses.map((b) => ({ ...b, eta: (b.online && !b.waiting && b.etas?.find((e) => ids.has(e.stopId) && e.seconds != null)) || null })).sort((a, b) => (a.eta?.seconds ?? 1e9) - (b.eta?.seconds ?? 1e9));
  const list = route ? all.filter((b) => b.routeId === route) : all;
  const live = line ? all.find((b) => b.trip?.id === line.tripId) ?? null : null, coming = (own ? list : all).filter((b) => b.eta);
  // Full or broken ones still come first in the list, but the advice is for one that can take you.
  const bus = line ? (live?.eta ? live : null) : coming.find((b) => b.status !== 'full') ?? coming[0] ?? null;
  return {
    near, chosen, own, stop, ids, walkTo, known, walk: known ?? walk, tooFar: known > FAR_MIN, list, bus, after: (!said && bus && coming.find((b) => b !== bus && b.eta.seconds >= bus.eta.seconds)) || null,
    planned: line ? plannedAt(trips?.filter((x) => x.id === line.tripId), ids, {}, now) : stop ? plannedAt(trips, ids, { routeId: own ? route : null }, now) : null,
    mine: line && { line, bus: live, auto: !said }, first: first.slice(0, 3).map((x) => x.line.tripId),
  };
}

// ---------- when to go ----------
const SPARE_S = 120; // spare time below which it is "go now" rather than "go later"
/** `eta`: seconds until the bus is at the stop. `walk`: minutes to get there. `go`: tell them now. */
export function advice(eta, walk) {
  const spare = eta - walk * 60;
  if (spare > SPARE_S) return { say: 'later', minutes: Math.round((spare - SPARE_S / 2) / 60), go: false };
  if (spare >= -30) return { say: walk ? 'now' : 'soon', go: true };
  return eta <= 60 ? { say: walk ? 'there' : 'soon', go: walk === 0 } : { say: 'run', go: true };
}
/** When to remind someone who has left the app: a minute before they must set off. Null when it is too late to help. */
export function remindAt(eta, walk, now = Date.now()) {
  const at = now + (eta - walk * 60 - 60) * 1000;
  return at > now + 10_000 ? at : null;
}

/** Is a running bus so near that I may be getting on it? Wide on purpose: the server is the one that decides. */
export const besideBus = (at, buses) => at.accuracy <= 60 && buses.some((b) => metres(at, b) < 60 + Math.min(b.speed ?? 0, 30) * 4);

// ---------- one day on the map ----------
/** 2026-12-24, by the clock of the phone. */
export const dayKey = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** Noon of the day `n` days from now: the same day whatever the clock says. */
export const inDays = (n, now = Date.now()) => { const d = new Date(now); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d.getTime(); };
/** The routes that run on a day, by its board: its trips and what its schedules still have. Null while there is no board. */
export const routesOn = (board) => (board ? new Set([...(board.trips ?? []), ...(board.planned ?? [])].map((x) => x.routeId).filter((id) => id != null)) : null);
/**
 * The lines of a day. Today: the lines of now, without the routes that have nothing today (a running trip is always there).
 * Another day: the routes of its trips and schedules, and the trips that go their own way. Nothing while its board is not there.
 */
export function linesOn(board, { lines, byId }, today) {
  const runs = routesOn(board);
  if (today) return runs ? lines.filter((l) => l.tripId || runs.has(l.id)) : lines;
  if (!board) return [];
  const found = new Map();
  for (const x of board.trips ?? []) {
    const r = !x.custom && byId?.get(x.routeId);
    if (r) found.set(r.key, r); else if (x.stops?.length) found.set(`trip-${x.id}`, { key: `trip-${x.id}`, id: x.routeId, tripId: x.id, name: x.routeName, color: x.color, direction: x.direction, stops: x.stops, path: x.path ?? null });
  }
  for (const x of board.planned ?? []) { const r = byId?.get(x.routeId); if (r) found.set(r.key, r); }
  return [...found.values()];
}
/** What comes to one place on a day: [{ key, name, bus, at, starts }], by time. `starts`: a schedule that has no trip yet, at its departure. */
export function timesAt(board, ids, byId) {
  const trips = (board?.trips ?? []).flatMap((x) => { const s = x.stops?.find((p) => ids.has(p.id)); return s ? [{ key: `t${x.id}`, name: x.routeName, bus: x.busName, at: s.at, starts: false }] : []; });
  const later = (board?.planned ?? []).filter((x) => byId?.get(x.routeId)?.stops.some((s) => ids.has(s.id))).map((x) => ({ key: `p${x.key}`, name: x.routeName, bus: x.busName, at: x.startAt, starts: true }));
  return [...trips, ...later].sort((a, b) => a.at - b.at);
}
