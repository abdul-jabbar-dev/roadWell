// What the pages of parcels, duty and reports work out without the phone: states, counts, months, shifts and CSV.
// Pure, so that it is tested with node --test (test/admin-ops.test.js).
import { dayKey } from '../sums.js';

const MIN = 60_000, DAY = 86_400_000;

// ---------- CSV ----------
/** Rows as CSV. A text that starts like a formula gets a quote before it: a spreadsheet would run it, and names come from people. */
export const csv = (rows) => rows.map((r) => r.map((v) => {
  let s = String(v ?? '');
  if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}).join(',')).join('\r\n');

// ---------- parcels ----------
const STATE = { waiting: ['plan', 'opWaiting'], on_trip: ['warn', 'opOnTrip'], failed: ['bad', 'opFailed'], delivered: ['ok', 'opDelivered'] };
/** [tone, word key] of a parcel. A parcel whose trip ended without handing it over is a problem. */
export const parcelState = (p) => (p?.status === 'on_trip' && p.tripOver ? ['bad', 'opTripOver'] : STATE[p?.status] ?? ['done', 'opWaiting']);
/** [tone, word key] of the counting of its goods, or null when it has no list. */
export function countOf(p) {
  const items = p?.items ?? [];
  if (!items.length) return null;
  if (p.differs) return ['bad', p.differs === 'seen' ? 'opDiffSeen' : 'opDiffers'];
  if (p.loadedAt == null) return ['plan', p.status === 'delivered' ? 'opNotCounted' : 'opNotCountedYet'];
  return ['ok', p.status === 'delivered' && items.every((i) => i.received != null) ? 'opAllGot' : 'opLoadedOk'];
}
/** How far a count is from what it should be: { n, less } or null when it is the same or not counted. */
export const gapOf = (n, of) => (n == null || of == null || n === of ? null : { n: Math.round(Math.abs(n - of) * 10) / 10, less: n < of });
/** Which parcels the list shows: 'open' (not delivered), 'waiting' or 'delivered'. */
export const shownParcels = (list, show) => (list ?? []).filter((p) => (show === 'open' ? p.status !== 'delivered' : p.status === show));
/** Cash taken on delivery today, on this phone's calendar. */
export const cashToday = (list, now = Date.now()) => (list ?? []).filter((p) => p.cashTaken && p.doneAt && dayKey(p.doneAt) === dayKey(now)).reduce((n, p) => n + p.cashTaken, 0);
/** The body of a parcel for the server, from the form. `lines`: [{ id?, name, qty, unit }]. Numbers are numbers already. */
export function parcelBody(f, lines) {
  return {
    secure: !!f.secure, item: f.item.trim(), weight_kg: f.weight, sender_name: f.senderName.trim(), sender_phone: f.senderPhone.trim(), receiver_name: f.receiverName.trim(), receiver_phone: f.receiverPhone.trim(),
    pickup: f.pickup.trim(), dropoff: f.dropoff.trim(), cod_amount: f.cod ?? 0, route_id: f.routeId ?? null, direction: (f.routeId && f.direction) || null,
    items: lines.map((l) => ({ ...(l.id && { id: l.id }), name: l.name.trim(), qty: l.qty, unit: l.unit })),
  };
}
/** A phone number as the server takes it, or '' when empty. */
export const isPhone = (s) => !String(s ?? '').trim() || /^\+?[\d -]{6,20}$/.test(String(s).trim());

// ---------- months and days ----------
/** This month and the eleven before: ['2026-12', '2026-11', …]. */
export const lastMonths = (now = Date.now()) => Array.from({ length: 12 }, (_, i) => { const d = new Date(now); d.setDate(1); d.setMonth(d.getMonth() - i); return dayKey(d.getTime()).slice(0, 7); });
/** The middle of a month, for its name. */
export const monthMiddle = (m) => { const [y, n] = m.split('-').map(Number); return new Date(y, n - 1, 15, 12).getTime(); };
/** '2026-12-31' moved by n days. */
export const shiftDay = (day, n) => { const [y, m, d] = day.split('-').map(Number); return dayKey(new Date(y, m - 1, d + n, 12).getTime()); };
/** Something valid until this day counts to its end: the next midnight is stored. */
export const endOfDay = (day) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d + 1).getTime(); };
export const lastDayOf = (until) => (until == null ? '' : dayKey(until - 1));
/** '07:30' of a time. */
export const hhmm = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
/** A day and a time of this phone → ms. */
export const msOf = (day, time) => { const [y, m, d] = day.split('-').map(Number), [h, min] = time.split(':').map(Number); return new Date(y, m - 1, d, h, min).getTime(); };
/** A time typed again; what was not touched stays exact to the second. */
export const typedBack = (day, time, was) => (!day && !time ? null : was != null && day === dayKey(was) && time === hhmm(was) ? was : msOf(day, time));

// ---------- duty ----------
/** Hours with two decimals, for a spreadsheet. */
export const hoursOf = (ms) => (ms == null ? '' : Math.round(ms / 36_000) / 100);
/** The duty of a month for a spreadsheet. `heads`: the names of the columns, `note(x)`: what is said of one day. */
export const dutyRows = (drivers, heads, clock, note) => [heads, ...(drivers ?? []).flatMap((d) => [...(d.list ?? [])].reverse().map((x) => [d.name, x.day, x.shift ?? '', clock(x.in), x.out ? clock(x.out) : '', hoursOf(x.ms), hoursOf(x.drove), hoursOf(x.over), note(x)]))];
/** For the top of the page: drivers, hours on duty and overtime in all. */
export const dutyTotals = (drivers) => ({ drivers: (drivers ?? []).length, ms: (drivers ?? []).reduce((n, d) => n + (d.ms ?? 0), 0), over: (drivers ?? []).reduce((n, d) => n + (d.over ?? 0), 0), now: (drivers ?? []).filter((d) => d.since).length });

// ---------- trip history ----------
const sum = (list, of) => list.reduce((n, x) => n + (of(x) ?? 0), 0);
/** What a day of trips carried, in all. */
export function dayFigures(trips) {
  const list = trips ?? [], people = list.filter((t) => t.riders), cargo = list.filter((t) => t.parcels), paid = list.filter((t) => t.spent);
  return {
    trips: list.filter((t) => !t.went_on).length, riders: sum(people, (t) => t.riders.carried), riderTrips: people.length,
    delivered: sum(cargo, (t) => t.parcels.delivered), parcels: sum(cargo, (t) => t.parcels.total), kg: Math.round(sum(cargo, (t) => t.parcels.kg) * 10) / 10, cash: sum(cargo, (t) => t.parcels.cash),
    paid: sum(paid, (t) => t.spent.total), cases: sum(paid, (t) => t.spent.case), cargoTrips: cargo.length, paidTrips: paid.length,
  };
}
/** The names of the stops passed this day, once each, in order. */
export const stopNames = (trips) => [...new Set((trips ?? []).flatMap((t) => (t.stops ?? []).map((s) => s.stop_name)).filter(Boolean))].sort();
/** One row for every time a bus passed this stop. */
export const atStop = (trips, stop) => (trips ?? []).flatMap((t) => (t.stops ?? []).filter((s) => s.stop_name === stop).map((s) => ({ ...t, at: s.ts, delay: s.delay_sec, key: `${t.bus_id}-${s.ts}` }))).sort((a, b) => a.at - b.at);
/** Seconds late at the last stop, or null. */
export const lastDelay = (t) => t?.stops?.at(-1)?.delay_sec ?? null;
export const endOf = (t) => t.ended ?? t.last_seen;

// ---------- shift ETA (the same as web/src/shift.js) ----------
/** Start of a shift today, in ms. */
export const startOfShift = (shift, now) => { const [h, m] = String(shift.starts ?? '00:00').split(':').map(Number); return new Date(now).setHours(h || 0, m || 0, 0, 0); };
/** When this trip reaches the base: what happened, what the phone says, else the timetable plus the delay so far. */
export function arrival(trip, bus, now) {
  if (trip.endedAt) return trip.endReason === 'arrived' ? { at: trip.endedAt, sure: true } : null; // ended by hand: nobody knows whether it came
  const planned = trip.stops?.at(-1)?.at ?? trip.expectedEnd ?? trip.startAt;
  const mine = bus?.trip?.id === trip.id ? bus : null;
  if (mine?.status === 'broken') return null;
  const left = mine && mine.online && !mine.waiting ? mine.etas?.at(-1)?.seconds : null;
  if (left != null) return { at: now + left * 1000, live: true };
  return { at: planned + Math.max(0, mine && !mine.waiting ? (mine.delaySec ?? 0) * 1000 : now - trip.startAt), live: false };
}
function shiftOf(trip, shifts, now) {
  const planned = trip.stops?.at(-1)?.at ?? trip.expectedEnd;
  if (planned == null) return null;
  const near = shifts.map((s) => ({ s, gap: startOfShift(s, now) - planned })).filter((x) => x.gap >= -60 * MIN && x.gap <= 90 * MIN).sort((a, b) => Math.abs(a.gap) - Math.abs(b.gap));
  return near[0]?.s ?? null;
}
/** Everyone for this shift, the latest first. `late`: whole minutes after the start; null when nobody knows. */
export function rowsFor(shift, shifts, trips, busOf, now) {
  const start = startOfShift(shift, now);
  return (trips ?? []).filter((t) => t.direction === 'incoming' && !t.instant && t.type !== 'parcel' && shiftOf(t, shifts, now)?.id === shift.id).map((trip) => {
    const bus = busOf(trip.busId), eta = arrival(trip, bus, now);
    return { trip, bus, eta, late: eta && Math.max(0, Math.ceil((eta.at - start) / MIN)) };
  }).sort((a, b) => (b.late ?? Infinity) - (a.late ?? Infinity) || (b.eta?.at ?? 0) - (a.eta?.at ?? 0));
}
/** The shift that starts next, or that started less than an hour ago; else the last one. */
export const nextShift = (shifts, now) => shifts.find((s) => startOfShift(s, now) > now - 60 * MIN) ?? shifts.at(-1) ?? null;
/** [tone, word key, minutes] of one row. */
export const shiftState = (r) => (r.late == null ? (r.trip.endedAt ? ['done', 'opEndedHand', null] : ['bad', 'opBroken', null]) : r.late ? ['warn', 'opMinLate', r.late] : [r.eta.live || r.eta.sure ? 'ok' : 'plan', r.eta.sure ? 'opArrived' : r.eta.live ? 'onTime' : 'opNotOnWay', null]);

// ---------- what ends ----------
/** [tone, word key, days left] of a paper or access that ends at `until`. */
export function endState(until, now = Date.now()) {
  if (until <= now) return ['bad', 'opEnded', 0];
  const n = Math.floor((until - now) / DAY);
  return [n <= 7 ? 'bad' : n <= 30 ? 'warn' : 'ok', n === 0 ? 'opLastDay' : 'opDaysLeft', n];
}
/** How many end in a time: ended, within 7 days, later. */
export const endCounts = (items, now = Date.now()) => ({ ended: items.filter((x) => x.until <= now).length, week: items.filter((x) => x.until > now && x.until <= now + 7 * DAY).length, later: items.filter((x) => x.until > now + 7 * DAY).length });
/** Driver access 30 days longer than its last day, or than today. */
export const thirtyMore = (until, now = Date.now()) => endOfDay(shiftDay(lastDayOf(Math.max(until, now + DAY)), 30));

// ---------- money ----------
export const perTrip = (r) => (r.trips ? Math.round(r.cost / r.trips) : 0);
/** What is left of the price of a trip, as a part of it; null without a price. */
export const margin = (r) => (r.bill ? (r.bill - perTrip(r)) / r.bill : null);
export const marginTone = (m) => (m == null ? 'done' : m < 0 ? 'bad' : m < 0.05 ? 'warn' : 'ok');
/** The kinds of cost in their order, those that have an amount. */
export const COST_KINDS = ['fuel', 'rent', 'allowance', 'toll', 'case', 'maintenance', 'other'];
export const FUEL_CHECK = { ok: 'ok', watch: 'warn', review: 'bad', none: 'done', unset: 'done', nokm: 'done' };
export const litres = (n) => Math.round((n ?? 0) * 10) / 10;
