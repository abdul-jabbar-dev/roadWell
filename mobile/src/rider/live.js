// What the rider's screens show beside the common things: the lines, and what the rider chose for good.
import { useEffect, useMemo, useRef } from 'react';
import { kept } from '../common/api.js';
import { linesOf, metres } from '../common/line.js';
import { withEnded } from '../common/ended.js';
import { liveNow, lookAt, useGet, useLive } from '../common/live.js';
import { getPrefs, setPref, usePref } from '../common/prefs.js';
import { useShown } from '../common/Shell.jsx';
import { createStore } from '../common/store.js';
import { hereNow, useHere } from './here.js';
import { look, SAME_M, viewOf, withPassed } from './pick.js';
import { useCross, wayNow } from './cross.js';
import { riding, useWaiting } from './waiting.js';

export * from '../common/live.js';

/** Where in the app the rider is. `focus`: the trip to show on the map. `picked`: tapped in the list of what is near. `peek`: looked at for a moment, { stop } or { trip: id }. */
export const nav = createStore({ tab: 'home', focus: null, picking: false, picked: null, peek: null });
export const goTo = (tab, more = {}) => nav.set({ tab, ...more });

let last = {}; // the same answers give the same lines, so that nothing is worked out twice
function linesFor(routes, listed, over) {
  if (last.routes !== routes || last.listed !== listed || last.over !== over) { const trips = withEnded(listed, over); last = { routes, listed, over, trips, ...linesOf(routes, trips) }; }
  return last;
}
export function useLines() {
  const routes = useGet('/routes'), board = useGet('/board'), over = useLive((s) => s.over);
  return { ...linesFor(routes.data, board.data?.trips, over), board: board.data, notices: board.data?.notices, asked: routes.asked && board.asked, error: routes.error ?? board.error, reload() { routes.reload(); board.reload(); } };
}
/** While another page is open, those of before: a hidden page does no work. */
function useBuses() {
  const shown = useShown(), had = useRef(null);
  return had.current = useLive((s) => (shown || !had.current ? s.buses : had.current));
}
export function useLook() {
  const l = useLines(), buses = useBuses(), here = useHere((s) => s.at), route = usePref('route') ?? null, stopId = usePref('stop') ?? null, walk = usePref('walk') ?? 5, picked = nav.use((s) => s.picked), trip = usePref('trip') ?? null, used = usePref('used');
  const on = useWaiting((s) => !!s.ride), asked = useCross((s) => s.way), way = usePref('cross') === 'real' ? asked : null;
  const seen = useMemo(() => look({ lines: l.lines, routes: l.routes, trips: l.trips, buses: [...buses.values()], here, route, stopId, picked, walk, trip, used, riding: on, way }), [l.lines, l.routes, l.trips, buses, here, route, stopId, picked, walk, trip, used, on, way]);
  return { ...l, ...seen, here, route, every: [...buses.values()] };
}
/** Tells the server what is on the screen, so that it sends that and nothing else. It draws nothing. */
export const NOTHING = { routes: [], trips: [] };
export function Looking() {
  const l = useLines(), here = useHere((s) => s.at), route = usePref('route') ?? null, stopId = usePref('stop') ?? null, picked = nav.use((s) => s.picked), focus = nav.use((s) => s.focus?.trip), peek = nav.use((s) => s.peek), ride = useWaiting((s) => s.ride?.tripId), waits = useWaiting((s) => s.tripId), trip = usePref('trip') ?? null, used = usePref('used');
  // Without the vehicles: where I am and what I chose say which stop it is.
  const { stop, mine, first } = useMemo(() => look({ lines: l.lines, routes: l.routes, trips: l.trips, buses: [], here, route, stopId, picked, walk: 0, trip, used, riding: ride != null }), [l.lines, l.routes, l.trips, here, route, stopId, picked, trip, used, ride]);
  const view = JSON.stringify(viewOf({ lines: l.lines, routes: l.routes, route, stop, at: peek?.stop, trips: [focus, peek?.trip, ride, waits, mine?.line.tripId, ...first] }));
  useEffect(() => { lookAt(JSON.parse(view)); }, [view]);
  return null;
}
/** The same, without a screen: for the alert. */
export function lookNow() {
  const routes = kept('/routes'), { route = null, stop: stopId = null, walk = 5, trip = null, used } = getPrefs(), { lines, trips } = linesFor(routes, kept('/board')?.trips, liveNow().over);
  const buses = [...liveNow().buses.values()];
  return { trips: withPassed(trips, buses), ...look({ lines, routes, trips, buses, here: hereNow().at, route, stopId, picked: nav.get().picked, walk, trip, used, riding: riding(), way: wayNow() }) };
}

/** The running trip that the page is about. Null: the nearest one again, by itself; so it is too when a chosen trip is over. */
export const chooseTrip = (id) => { setPref({ trip: id }); if (id == null) nav.set({ picked: null }); };
/** My stop, for good. It belongs to a route: a route that was chosen follows it. A chosen trip that does not go there goes. */
export function chooseStop(id, routes) {
  const of = routes?.filter((r) => r.stops.some((s) => s.id === id)) ?? [], { route, trip } = getPrefs();
  const stops = trip == null ? null : kept('/board')?.trips?.find((x) => x.id === trip)?.stops ?? [], at = stops && id && (of[0]?.stops ?? stops).find((s) => s.id === id);
  if (stops && id && !(at && stops.some((s) => metres(s, at) <= SAME_M))) chooseTrip(null);
  setPref({ stop: id, ...(id && route && of.length && !of.some((r) => r.id === route) && { route: of[0].id }) });
  if (!id) nav.set({ picked: null });
}
/** My route. A stop that is not on it goes, and so does a chosen trip. */
export function chooseRoute(id, routes) {
  const { stop } = getPrefs();
  setPref({ route: id, trip: null, ...(id && stop && !routes?.find((r) => r.id === id)?.stops.some((s) => s.id === stop) && { stop: null }) });
  nav.set({ picked: null });
}
/**
 * The rider is on another route than the one chosen: they showed their place on its road, or wait on it. `hit`: of lineHit() or waitPoint().
 * Its route becomes theirs, and a stop of their own moves to its nearest stop of it, so that the stop, the bus and the walk are of that route.
 */
export function adopt(hit, routes) {
  if (!hit) return;
  const { route, stop, trip } = getPrefs(), on = hit.routeId != null && routes?.find((r) => r.id === hit.routeId);
  if (on && route != null && route !== hit.routeId) setPref({ route: hit.routeId });
  if (on && stop != null && !on.stops.some((s) => s.id === stop)) { const at = hit.stop ?? hit; setPref({ stop: on.stops.reduce((a, b) => (metres(at, b) < metres(at, a) ? b : a)).id }); }
  if (trip != null && trip !== hit.tripId) chooseTrip(hit.tripId ?? null);
  nav.set({ picked: hit.key });
}
