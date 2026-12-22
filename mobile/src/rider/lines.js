import { metres } from '../gps.js';

const SAME_M = 80;
/** Every route has its own stops, so one place, like the university, has several ids. Returns all of them. */
export const samePlace = (stop, lines) => new Set(stop ? [stop.id, ...lines.flatMap((l) => l.stops).filter((s) => metres(s, stop) <= SAME_M).map((s) => s.id)] : []);

/** What to draw. A running trip may differ from its route, so it replaces it. */
export function linesOf(routes, trips) {
  const byId = new Map(routes.map((r) => [r.id, r]));
  const running = trips.filter((t) => t.active);
  const ofTrip = new Map(running.map((t) => [t.id, {
    key: `trip-${t.id}`, id: t.routeId, tripId: t.id, name: t.routeName, color: t.color, custom: t.custom, note: t.note, direction: t.direction,
    stops: t.stops, path: t.path ?? (t.custom ? null : byId.get(t.routeId)?.[t.direction === 'outgoing' ? 'back' : 'path']),
  }]));
  const plain = new Map(routes.map((r) => [r.id, { ...r, key: `route-${r.id}` }]));
  const busy = new Set(running.map((t) => t.routeId));
  return {
    lines: [...[...plain.values()].filter((r) => !busy.has(r.id)), ...ofTrip.values()],
    lineOf: (bus) => ofTrip.get(bus?.trip?.id) ?? plain.get(bus?.routeId),
  };
}

/** The next planned time today at a place, given as the set of its stop ids: { at, route }, or null. */
export const plannedAt = (trips, ids, now) => trips
  .flatMap((t) => t.stops.filter((s) => ids.has(s.id) && s.at > now).map((s) => ({ at: s.at, route: t.routeName })))
  .sort((a, b) => a.at - b.at)[0] ?? null;
