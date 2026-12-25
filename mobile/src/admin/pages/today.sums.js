// What the Today tab and the live map work out from the vehicles, the board and the lists, without the phone. The same rules
// as the web (web/src/Today.jsx, TripCard.jsx, presence.js, TellDriver.jsx). Tested without a phone (test/admin-today.test.js).

export const LATE_SEC = 120; // the web's limit for "running late"
export const SHOWN_MS = 60_000; // a position older than this is no "now"
export const DAY_MS = 86_400_000;

export const isBroken = (b) => b?.status === 'broken';
/** The office cannot see where this vehicle is now. */
export const isLost = (b) => !b.waiting && !b.paused && (!!b.link || !b.online);
export const isLate = (b) => !!b.online && !b.link && !b.paused && !b.waiting && b.delaySec > LATE_SEC;

/** The vehicles of the place, each with `online` as it is now: told online, and heard from within a minute. */
export function liveList(buses, inPlace, now = Date.now()) {
  const out = [];
  for (const b of buses?.values?.() ?? []) {
    if (!b || (b.guest && !b.trip)) continue; // a vehicle from outside is there only for its one trip
    if (inPlace && !inPlace(b.branchId)) continue;
    const online = !!b.online && now - (b.seenAt ?? 0) < SHOWN_MS;
    out.push(online === b.online ? b : { ...b, online });
  }
  return out;
}

/** What a trip is doing, as a word key and a tone of a Pill. `minutes`: how many, for a lost connection. */
export function tripState(b, now = Date.now()) {
  if (isBroken(b)) return { key: 'tdStopped', tone: 'done' };
  if (b.paused) return { key: 'tdPausedBy', tone: 'warn' };
  if (b.waiting) return { key: 'tdWaitDriver', tone: 'warn' };
  if (b.link) return { key: b.link.kind === 'gps' ? 'tdNoGps' : 'tdNoNet', tone: 'bad', minutes: b.lostAt ? Math.floor((now - b.lostAt) / 60_000) : 0 };
  if (!b.online) return { key: 'tdNoSignal', tone: 'bad' };
  if (b.offRoute) return { key: 'tdOffRoute', tone: 'warn' };
  if (b.delaySec != null) return { key: 'delay', tone: isLate(b) ? 'warn' : 'ok', delay: b.delaySec };
  return { key: 'tdOnWay', tone: 'ok' };
}

/** Is the driver of a ride there right now? -> { key, tone, since } */
export function presenceOf(b) {
  if (b.waiting) return { key: 'idle', tone: 'done', since: null };
  if (b.paused) return { key: 'paused', tone: 'warn', since: null };
  const since = b.lostAt ?? b.seenAt ?? null;
  if (b.link?.kind === 'gps') return { key: 'nogps', tone: 'warn', since };
  if (b.link || !b.online) return { key: 'offline', tone: 'bad', since };
  return { key: 'online', tone: 'ok', since: null };
}

const BACK = ['offline', 'nogps'];
function change(from, to) {
  if (to === 'online') return from === 'idle' ? 'started' : from === 'paused' ? 'goesOn' : BACK.includes(from) ? 'back' : null;
  return { offline: 'offline', nogps: 'noGps', paused: 'paused' }[to] ?? null;
}
/**
 * What drivers did between what `seen` holds and `list`: `seen` (bus id -> state) is brought up to date. A vehicle seen for the
 * first time tells nothing. -> [{ at, busId, name, driver, what, tone }], `what`: started, ended, goesOn, back, offline, noGps, paused.
 */
export function activity(seen, list, now = Date.now()) {
  const out = [], here = new Set();
  const tell = (was, what, tone) => out.push({ at: now, busId: was.busId, name: was.name, driver: was.driver, what, tone });
  for (const bus of list) {
    here.add(bus.busId);
    const was = seen.get(bus.busId), p = bus.trip && presenceOf(bus);
    const is = { busId: bus.busId, name: bus.name, driver: bus.trip?.driverName ?? '', trip: bus.trip?.id ?? null, key: p?.key ?? null };
    seen.set(bus.busId, is);
    if (!was) continue;
    if (was.trip !== is.trip) {
      if (was.trip != null) tell(was, 'ended', 'done');
      if (is.key === 'online') tell(is, 'started', 'ok');
    } else if (is.trip != null && was.key !== is.key) {
      const what = change(was.key, is.key);
      if (what) tell(is, what, p.tone);
    }
  }
  for (const [id, was] of seen) {
    if (here.has(id)) continue;
    if (was.trip != null) tell(was, 'ended', 'done');
    seen.delete(id);
  }
  return out;
}

/** How many riders wait at the stops of each route: [{ route, n }], the most first; and all of them. */
export function waitingByRoute(routes, waiting) {
  const list = (routes ?? []).map((r) => ({ route: r, n: (r.stops ?? []).reduce((sum, s) => sum + (Number(waiting?.[s.id]) || 0), 0) }));
  return { list: list.filter((x) => x.n > 0).sort((a, b) => b.n - a.n), total: list.reduce((sum, x) => sum + x.n, 0) };
}

/** The day at a glance, from the vehicles of the place. `calls`: the drivers who call for help. */
export function dayOf(list, calls = []) {
  const running = list.filter((b) => b.trip), guests = running.filter((b) => b.guest).length;
  const moving = running.filter((b) => b.online && !b.link && !b.waiting && !isBroken(b));
  const late = moving.filter(isLate), lost = running.filter((b) => isLost(b) && !isBroken(b));
  const broken = list.filter(isBroken), reported = running.filter((b) => b.report && !isBroken(b));
  const sos = list.filter((b) => calls.some((x) => x.busId === b.busId));
  return { running, guests, moving, late, lost, broken, reported, sos, fleet: list.filter((b) => !b.guest), issues: sos.length + broken.length + lost.length + reported.length };
}

/** Trips of the board that are made but not started yet, and the runs of schedules still to come today, by time. */
export function comingOf(board, inPlace, now = Date.now()) {
  const trips = (board?.trips ?? []).filter((x) => !x.active && !x.endedAt && x.startAt > now && (!inPlace || inPlace(x.branchId)))
    .map((x) => ({ key: `t${x.id}`, at: x.startAt, name: x.routeName, bus: x.busName, driver: x.driverName, phone: x.driverPhone, made: true }));
  const planned = (board?.planned ?? []).filter((x) => x.startAt > now)
    .map((x) => ({ key: `p${x.key}`, at: x.startAt, name: x.name || x.routeName, route: x.routeName, bus: x.busName, made: false }));
  return [...trips, ...planned].sort((a, b) => a.at - b.at);
}

/** Notices this place sees: a notice for the whole organization is read in every branch. */
export const noticesOf = (board, inPlace) => (board?.notices ?? []).filter((n) => n.branch_id == null || !inPlace || inPlace(n.branch_id));
/** May this person delete the notice? The web: a company admin any, others only those of a branch. */
export const mayDrop = (n, place) => place.can('trips') && (place.company || n.branch_id != null);

/** A paper that ended, or ends within 30 days: 'ended', 'soon', or null. */
export const paperState = (until, now = Date.now()) => (until == null ? null : until <= now ? 'ended' : until - now < 30 * DAY_MS ? 'soon' : null);
/**
 * Papers of vehicles and people that ended or end soon, the soonest first. A newer one with the same name takes over.
 * `owners`: [kind, Map(owner id -> name)]. -> [{ file, kind, name, state }]
 */
export function endingPapers(groups, now = Date.now()) {
  const out = [], had = new Set();
  for (const [kind, files, owners] of groups) {
    for (const f of files ?? []) { // newest first, as the server gives them
      const name = owners.get(f.ownerId), same = `${kind}|${f.ownerId}|${String(f.title ?? '').toLowerCase()}`;
      if (!name || had.has(same)) continue;
      had.add(same);
      const state = paperState(f.until, now);
      if (state) out.push({ file: f, kind, name, state });
    }
  }
  return out.sort((a, b) => a.file.until - b.file.until);
}

/** Runs of a schedule that cannot start as they are, and those that did not start in the last half day. */
export const stuckRuns = (runs, inPlace, now = Date.now()) => (runs ?? []).filter((r) => (!inPlace || inPlace(r.branchId)) && r.problem && (r.state !== 'missed' || r.startAt > now - 12 * 3_600_000));

/** '12.5' per cent on time, or null when nothing was measured. */
export const onTimeShare = (f) => (f?.measured ? Math.round((1000 * f.onTime) / f.measured) / 10 : null);

/** The vehicles whose phone lost the connection, newest first; `closed`: keys that were closed. */
export const lostKey = (b) => `${b.busId}-${b.link?.since ?? b.lostAt ?? ''}`;
export function lostDrivers(list, closed = []) {
  return list.filter((b) => b.trip && b.link && !b.paused && !isBroken(b) && !closed.includes(lostKey(b))).sort((a, b) => (b.link.since ?? 0) - (a.link.since ?? 0));
}
/** Vehicles driving too fast for a while: the server judges it, this only shows it. -> [{ bus, kmh, since, limit, key }] */
export const speeding = (list, closed = []) => list.filter((b) => b.online && b.trip && b.speeding).map((b) => ({ bus: b, ...b.speeding, key: `fast-${b.busId}-${b.speeding.since}` })).filter((x) => !closed.includes(x.key));

/** The state of a message to a driver: [tone, key]. */
export const messageState = (m) => (m.seenAt ? ['ok', 'tdSeen'] : m.deliveredAt ? ['plan', 'tdOnPhone'] : ['warn', 'tdWaitsPhone']);

/** Phone digits for a call, an SMS or WhatsApp. */
export const digits = (phone) => String(phone ?? '').replace(/[^\d+]/g, '');
export const smsLink = (phone, text) => `sms:${digits(phone)}${text ? `?body=${encodeURIComponent(text)}` : ''}`;
export function whatsappLink(phone, text) {
  let d = digits(phone).replace(/^\+/, '');
  if (d.startsWith('01') && d.length === 11) d = `88${d}`; // a Bangladeshi number without the country
  return `https://wa.me/${d}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

/** km/h from metres a second. */
export const kmh = (speed) => Math.round((Number(speed) || 0) * 3.6);

/**
 * Where riders wait, each place once: at a stop, or on the road. Only for the trips that are drawn. -> [{ key, n, lat, lng, stopId, tripId }]
 */
export function waitPlaces(spots, tripIds) {
  const at = new Map();
  for (const s of spots ?? []) {
    if (!Number.isFinite(s?.lat) || !Number.isFinite(s?.lng) || (tripIds && !tripIds.has(s.tripId))) continue;
    const key = s.stopId == null ? `at${s.id}` : `stop${s.stopId}`, had = at.get(key), n = Number(s.n) || 1;
    at.set(key, had ? { ...had, n: had.n + n } : { key, n, lat: s.lat, lng: s.lng, stopId: s.stopId ?? null, tripId: s.tripId ?? null });
  }
  return [...at.values()];
}

/** What a driver reported on the road: the key of its word. */
export const REPORT = { jam: 'jam', late: 'tdReportLate', accident: 'accident' };

/** A cost a driver wrote down: [what, kind] keys for words. */
export const costWords = (c) => [c.what === 'removed' ? 'tdCostRemoved' : c.what === 'changed' ? 'tdCostChanged' : 'tdCostAdded', COST[c.kind] ?? 'tdCostOther'];
export const COST = { fuel: 'tdCostFuel', rent: 'tdCostRent', allowance: 'tdCostAllowance', toll: 'tdCostToll', case: 'tdCostCase', maintenance: 'tdCostRepair', other: 'tdCostOther' };

/** The parts of a parcel whose count differs: [{ name, n, of, step }]. */
export const gapsOf = (p) => (p?.items ?? []).flatMap((i) => [[i.loaded, i.qty, 'loaded'], [i.received, i.loaded ?? i.qty, 'received']]
  .filter(([n, of]) => n != null && n !== of).map(([n, of, step]) => ({ name: i.name, n, of, unit: i.unit, step })));
