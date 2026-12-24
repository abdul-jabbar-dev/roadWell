// What the rider's screens show beside the common things: the lines, and what the rider chose for good.
import { useMemo, useRef } from 'react';
import { kept } from '../common/api.js';
import { linesOf } from '../common/line.js';
import { liveNow, useGet, useLive } from '../common/live.js';
import { getPrefs, setPref, usePref } from '../common/prefs.js';
import { useShown } from '../common/Shell.jsx';
import { createStore } from '../common/store.js';
import { hereNow, useHere } from './here.js';
import { look } from './pick.js';

export * from '../common/live.js';

/** Where in the app the rider is. `focus`: the trip to show on the map. `picked`: tapped in the list of what is near. */
export const nav = createStore({ tab: 'home', focus: null, picking: false, picked: null });
export const goTo = (tab, more = {}) => nav.set({ tab, ...more });

let last = {}; // the same answers give the same lines, so that nothing is worked out twice
function linesFor(routes, trips) {
  if (last.routes !== routes || last.trips !== trips) last = { routes, trips, ...linesOf(routes, trips) };
  return last;
}
export function useLines() {
  const routes = useGet('/routes'), board = useGet('/board');
  return { ...linesFor(routes.data, board.data?.trips), notices: board.data?.notices, routes: routes.data, trips: board.data?.trips, asked: routes.asked && board.asked, error: routes.error ?? board.error, reload() { routes.reload(); board.reload(); } };
}
/** While another page is open, those of before: a hidden page does no work. */
function useBuses() {
  const shown = useShown(), had = useRef(null);
  return had.current = useLive((s) => (shown || !had.current ? s.buses : had.current));
}
export function useLook() {
  const l = useLines(), buses = useBuses(), here = useHere((s) => s.at), route = usePref('route') ?? null, stopId = usePref('stop') ?? null, walk = usePref('walk') ?? 5, picked = nav.use((s) => s.picked);
  const seen = useMemo(() => look({ lines: l.lines, routes: l.routes, trips: l.trips, buses: [...buses.values()], here, route, stopId, picked, walk }), [l.lines, l.routes, l.trips, buses, here, route, stopId, picked, walk]);
  return { ...l, ...seen, here, route };
}
/** The same, without a screen: for the alert. */
export function lookNow() {
  const routes = kept('/routes'), trips = kept('/board')?.trips, { route = null, stop: stopId = null, walk = 5 } = getPrefs(), { lines } = linesFor(routes, trips);
  return { trips, ...look({ lines, routes, trips, buses: [...liveNow().buses.values()], here: hereNow().at, route, stopId, picked: nav.get().picked, walk }) };
}

/** My stop, for good. It belongs to a route: a route that was chosen follows it. */
export function chooseStop(id, routes) {
  const of = routes?.filter((r) => r.stops.some((s) => s.id === id)) ?? [], { route } = getPrefs();
  setPref({ stop: id, ...(id && route && of.length && !of.some((r) => r.id === route) && { route: of[0].id }) });
  if (!id) nav.set({ picked: null });
}
/** My route. A stop that is not on it goes. */
export function chooseRoute(id, routes) {
  const { stop } = getPrefs();
  setPref({ route: id, ...(id && stop && !routes?.find((r) => r.id === id)?.stops.some((s) => s.id === stop) && { stop: null }) });
  nav.set({ picked: null });
}
