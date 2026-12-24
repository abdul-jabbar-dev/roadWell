// What the pages of routes, places, schedules and instant trips work out without the phone. Tested without a phone
// (test/admin-routes.test.js). The same rules as the web (RouteBuilder.jsx, EditablePath.jsx, Schedules.jsx, DaySchedule.jsx).

/** The colours a route can have: the same as on the web. They are data of the route, not of the app's look. */
export const ROUTE_COLORS = ['#3b17d6', '#2563eb', '#16a34a', '#ea580c', '#9333ea', '#0891b2', '#db2777', '#ca8a04', '#dc2626'];
/** The kinds of saved place, as the server knows them (server/src/places.js). */
export const PLACE_KINDS = ['branch', 'depot', 'factory', 'office', 'school', 'station', 'customer', 'other'];
/** The kinds of trip (server/src/transport.js TRIP_TYPES). */
export const TRIP_KINDS = ['passenger', 'parcel', 'mixed', 'charter'];
/** The week as it is shown here: it starts on Saturday. 0 is Sunday, as the server keeps it. */
export const WEEK_SHOWN = [6, 0, 1, 2, 3, 4, 5];

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
export const isSpot = (p) => !!p && isNum(p.lat) && isNum(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
/** Metres between two points. */
export function metres(a, b) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// ---------- one route being drawn ----------
let nextKey = 0;
/** A stop as the editor keeps it: with a key of its own (a new one has no id yet), its dragged road points and its other side. */
export const toPoint = ({ id, name, lat, lng, via, back }) => ({ key: id != null ? `s${id}` : `new-${++nextKey}`, id, name: name ?? '', lat, lng, via: Array.isArray(via) ? via : [], back: back ?? null });
/** Without the key, as the server takes it. */
export const strip = ({ key, ...p }) => p;

/** An existing route split into its depot and its stops. The end at the base is added by the server. */
export function splitRoute(route, base) {
  const own = Array.isArray(route?.stops) ? route.stops.filter(isSpot) : [];
  const end = own.at(-1), endsAtBase = !!end && isSpot(base) && metres(end, base) < 200;
  const rest = endsAtBase ? own.slice(0, -1) : own;
  return { depot: rest[0] ? toPoint(rest[0]) : null, stops: rest.slice(1).map(toPoint) };
}

/** Dragged road points belong to a leg: a leg whose ends change loses them. These follow that rule. */
export function addStop({ depot, stops }, place) {
  if (!depot) return { depot: toPoint(place), stops };
  if (!stops.length) return { depot: { ...depot, via: [] }, stops: [toPoint(place)] };
  return { depot, stops: [...stops.slice(0, -1), { ...stops.at(-1), via: [] }, toPoint(place)] };
}
export function removeStop({ depot, stops }, i) {
  if (i < 0) return { depot: null, stops }; // the depot: then a new one is chosen first
  return { depot: i === 0 && depot ? { ...depot, via: [] } : depot, stops: stops.map((s, j) => (j === i - 1 ? { ...s, via: [] } : s)).filter((_, j) => j !== i) };
}
/** Stop `i` one place up (-1) or down (+1). */
export function shiftStop({ depot, stops }, i, by) {
  const j = i + by;
  if (j < 0 || j >= stops.length || i < 0 || i >= stops.length) return { depot, stops };
  const first = Math.min(i, j), list = stops.map((s, k) => (k >= first - 1 && k <= first + 1 ? { ...s, via: [] } : s));
  [list[i], list[j]] = [list[j], list[i]];
  return { depot: first === 0 && depot ? { ...depot, via: [] } : depot, stops: list };
}
/** Stop `i` (-1: the depot) to another place. More than 100 m away its other side of the road is somewhere else too. */
export function moveStop({ depot, stops }, i, to) {
  const p = i < 0 ? depot : stops[i];
  if (!p) return { depot, stops };
  const now = { ...p, lat: to.lat, lng: to.lng, via: [], ...(metres(p, to) > 100 && { back: null }) };
  if (i < 0) return { depot: now, stops };
  return { depot: i === 0 && depot ? { ...depot, via: [] } : depot, stops: stops.map((s, j) => (j === i ? now : j === i - 1 ? { ...s, via: [] } : s)) };
}
export const renameStop = ({ depot, stops }, i, name) => (i < 0 ? { depot: { ...depot, name }, stops } : { depot, stops: stops.map((s, j) => (j === i ? { ...s, name } : s)) });

/** Everything the road must pass through: each stop, then its dragged points on the way to the next one. */
export const waypointsOf = (points) => points.flatMap((p, leg) => [
  { lat: p.lat, lng: p.lng, through: false },
  ...(leg < points.length - 1 ? (p.via ?? []).map(([lat, lng]) => ({ lat, lng, through: true })) : []),
]);

/** What is wrong before saving, as a word, or ''. */
export function routeFault({ name, depot, stops }) {
  if (!String(name ?? '').trim()) return 'rtNeedName';
  if (!depot) return 'rtNeedDepot';
  if ([depot, ...stops].some((p) => !String(p.name ?? '').trim())) return 'rtNeedStopNames';
  return '';
}
/** What the server gets: POST /admin/routes or PUT /admin/routes/:id. The branch only when it changed (or always for a new one). */
export function routeBody({ name, color, branch, depot, stops }, route, firstBranch) {
  return { name: name.trim(), color, ...(branch !== (route ? firstBranch ?? null : undefined) && { branch_id: branch ?? null }), depot: strip(depot), stops: stops.map(strip) };
}

// ---------- repeating trips ----------
/** A day switched on or off in '012346'. Kept sorted, like the server. */
export const flipDay = (days, d) => { const k = String(d), now = String(days ?? ''); return (now.includes(k) ? now.replace(k, '') : now + k).split('').sort().join(''); };
/** The form of a schedule, from the plan of /admin/planning or for a new one. */
export const planForm = (plan, routes) => (plan
  ? { name: plan.name ?? '', route: plan.routeId ?? null, direction: plan.direction ?? 'incoming', bus: plan.busId ?? null, driver: plan.driverId ?? null, days: plan.days ?? '', departure: plan.departure ?? '', from: plan.from ?? '', until: plan.until ?? '', skip: plan.skipHolidays ?? true, active: plan.status !== 'paused' }
  : { name: '', route: routes?.[0]?.id ?? null, direction: 'incoming', bus: null, driver: null, days: '012346', departure: '07:00', from: '', until: '', skip: true, active: true });
/** The name it gets when none is written: the route and the time. */
export const usualName = (routeName, departure) => { const time = departure ? `, ${departure}` : ''; return `${String(routeName ?? '').slice(0, 80 - time.length)}${time}`; };
/** What the server gets for POST /admin/plans and PATCH /admin/plans/:id. */
export const planBody = (f, routeName) => ({
  name: f.name.trim() || usualName(routeName, f.departure), route_id: Number(f.route), direction: f.direction, bus_id: f.bus ?? null, driver_id: f.driver ?? null,
  days: f.days, departure: f.departure.trim(), from_date: f.from.trim() || null, until_date: f.until.trim() || null, skip_holidays: !!f.skip, status: f.active ? 'active' : 'paused',
});

/**
 * Is the next run of a schedule ready? [tone, word, more]. `runs`: of /admin/planning, `bus(id)`, `fact(id)` of /admin/fleet,
 * `driverId`: the driver it will have, as far as it is known now.
 */
export function planReady(p, runs, bus, fact, driverId, now = Date.now()) {
  if (p.status === 'paused') return ['done', 'paused'];
  if (p.clash) return ['bad', 'rtClash', p.clash];
  if (!p.next) return ['done', 'rtNoMoreDays'];
  const next = (runs ?? []).find((r) => r.planId === p.id && r.startAt > now);
  if (next?.state === 'started') return ['ok', 'rtStarted'];
  if (next?.state === 'skipped') return ['done', 'rtSkipped'];
  const busId = next ? next.busId : p.busId, driver = next ? next.driverId : driverId;
  if (bus(busId)?.status === 'broken') return ['bad', 'rtBusBroken'];
  if (fact(busId)?.blocked) return ['bad', 'rtBusBlocked'];
  if (!busId) return ['warn', 'rtNoBus'];
  return driver ? ['ok', 'rtReady'] : ['warn', 'rtNoDriver'];
}

// ---------- one day ----------
const MIN = 60_000, LATE = 5 * MIN;
export const gone = (r) => ['over', 'missed', 'skipped'].includes(r?.state);
const PRESS = { bus: 'rtPickBus', driver: 'rtPickDriver', broken: 'rtPickOtherBus', missed: 'rtSendNow' };
/** What needs somebody: [what is wrong (the server's text, or a word), the word for what to do]. Null when all is as planned. */
export function dayNeed(r, now = Date.now()) {
  if (r.problem) return [r.problem.text, PRESS[r.problem.kind] ?? 'change'];
  return r.state === 'ready' && now > r.from + 10 * MIN ? ['rtNotStarted', 'rtSeeTrip'] : null;
}
const ENDED = { driver: 'rtEndedEarly', admin: 'rtEndedOffice', idle: 'rtNoBegin', silent: 'rtEndedItself', parked: 'rtEndedItself' };
/** The state of a departure: [tone, word or '', minutes late]. */
export function dayState(r, now = Date.now()) {
  if (r.state === 'running') return r.due && r.to > r.due + LATE ? ['warn', 'rtLate', Math.round((r.to - r.due) / MIN)] : ['ok', 'onRoad'];
  if (r.state === 'ready') return ['warn', 'rtWaitDriver'];
  if (r.state === 'over') return ['done', ENDED[r.reason] ?? 'rtArrived'];
  if (r.state === 'skipped') return ['done', 'rtSkipped'];
  if (r.state === 'missed') return ['bad', 'rtMissed'];
  return dayNeed(r, now) ? ['bad', ''] : ['plan', ''];
}
/** How many are still to come, on the road and done. */
export function dayCounts(items) {
  const list = items ?? [];
  return { left: list.filter((r) => ['waiting', 'planned'].includes(r.state)).length, road: list.filter((r) => ['running', 'ready'].includes(r.state)).length, done: list.filter((r) => r.state === 'over').length };
}
/** Can this departure be changed for this one day? */
export const changesToday = (r, now = Date.now()) => !!r.runId && !r.tripId && ['waiting', 'skipped'].includes(r.state) && r.from > now - 60 * MIN;
/** What else this bus or driver does at the time of `r`: the end of it, or null. The server has the last word. */
export function busyUntil(items, r, key, id) {
  const o = (items ?? []).find((x) => x.key !== r.key && x[key] === id && !gone(x) && x.leaves < r.to && x.to > r.leaves);
  return o ? o.to : null;
}
/** The seven days from `today`, as '2026-12-31'. */
export function weekFrom(today) {
  const [y, m, d] = today.split('-').map(Number);
  return Array.from({ length: 7 }, (_, i) => { const x = new Date(y, m - 1, d + i); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; });
}

// ---------- instant trips ----------
export const INSTANT_STATE = { waiting: ['plan', 'rtInWaiting'], running: ['ok', 'rtInRunning'], ended: ['done', 'rtInEnded'], cancelled: ['done', 'rtInCancelled'], expired: ['warn', 'rtInExpired'] };
/** The private link of an instant trip. What comes after # never reaches a server's log. */
export const instantLink = (server, token) => `${server}/#go/${token}`;
/** What may be done with it now. */
export const instantActs = (r) => ({ link: ['waiting', 'running', 'expired'].includes(r?.state), cancel: ['waiting', 'running'].includes(r?.state) });

// ---------- rules and who sees ----------
/** A list of the rules that is chosen but empty: the server would take it as "any". */
export const rulesFault = (r) => (['kinds', 'types', 'drivers'].some((k) => Array.isArray(r?.[k]) && !r[k].length) ? 'rtRulesEmpty' : '');
/** The body of PUT /admin/sight/:kind/:id from what is shown now. */
export const sightBody = (d) => ({ others: d.others, hideNew: !!d.hideNew, show: (d.people ?? []).filter((p) => p.says === 'show').map((p) => p.id), hide: (d.people ?? []).filter((p) => p.says === 'hide').map((p) => p.id) });
