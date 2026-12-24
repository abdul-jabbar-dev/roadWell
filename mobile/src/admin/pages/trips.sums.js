// What the trip pages of the admin work out without the phone: times of the stops, the state of a running trip, the judgement of
// the server on a vehicle or a driver, the sums of a day and the bill in words. Tested without a phone (test/admin-trips.test.js).
import { plainDigits } from '../../common/words.js';

const HALF_DAY = 43_200_000;
/** ms → '07:30' on this phone's clock. */
export const toInput = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
/** '07:30' → ms on the day nearest to `near` (so 00:10 typed at 23:50 means tomorrow). null when it is no time. */
export function fromInput(text, near) {
  const m = /^\s*(\d{1,2})[:.](\d{2})\s*$/.exec(plainDigits(String(text ?? '')));
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  const d = new Date(near);
  d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  if (d.getTime() - near > HALF_DAY) d.setDate(d.getDate() - 1);
  else if (near - d.getTime() > HALF_DAY) d.setDate(d.getDate() + 1);
  return d.getTime();
}
/**
 * When the vehicle is at each stop: the time typed for it, else the usual driving time after the stop before. The first one without
 * a time is now. `stops`: [{ id, offset (s) }] of /admin/plan, `typed`: { stop id: '07:30' }. A wrong time counts as not typed.
 */
export function timesOf(stops, typed, now = Date.now()) {
  const out = [];
  stops.forEach((s, i) => {
    const usual = i ? out[i - 1] + ((s.offset ?? 0) - (stops[i - 1].offset ?? 0)) * 1000 : now;
    out.push(typed[s.id] ? fromInput(typed[s.id], usual) ?? usual : usual);
  });
  return out;
}
/** The first stop that is earlier than the one before it, or -1. */
export const lateAt = (times) => times.findIndex((x, i) => i > 0 && x < times[i - 1]);
/** Typed times that are no time: the index of the first one, or -1. */
export const badTimeAt = (stops, typed) => stops.findIndex((s) => typed[s.id] && fromInput(typed[s.id], Date.now()) == null);

/** May a vehicle of this type (or of none) make this kind of trip? The same rule as the server and the web (load.jsx). */
export const suits = (kind, type) => kind === 'charter' || (type ? type.category === 'mixed' || type.category === kind : kind === 'passenger');
export const KINDS = ['passenger', 'parcel', 'mixed', 'charter'];
export const forPeople = (kind) => kind === 'passenger' || kind === 'mixed';
export const forCargo = (kind) => kind === 'parcel' || kind === 'mixed';

/**
 * The state of a running trip, from its vehicle on the live map: [word key, tone, minutes]. The same order as the web (TripCard.jsx).
 * Tones are those of Pill: ok, warn, bad, done.
 */
export function tripState(b, now = Date.now()) {
  if (b.status === 'broken') return ['trStopped', 'done'];
  if (b.paused) return ['trPaused', 'warn'];
  if (b.waiting) return ['trWaitDriver', 'warn'];
  if (b.link) return [b.link.kind === 'gps' ? 'trNoGps' : 'trNoNet', 'bad', b.lostAt ? Math.floor((now - b.lostAt) / 60_000) : 0];
  if (!b.online) return ['trNoSignal', 'bad'];
  if (b.offRoute) return ['trOffRoute', 'warn'];
  if (b.delaySec != null && b.delaySec > 120) return ['late', 'warn'];
  return ['trOnWay', 'ok'];
}

/** What the server says of one vehicle or driver for this trip: { stop, warn, why: [texts] }. Nothing known: all fine. */
export function judged(fit, list, id) {
  const x = fit?.[list]?.find((y) => y.id === Number(id));
  return { stop: x?.level === 'stop', warn: x?.level === 'warn', why: x?.why ?? [] };
}

/** The body of POST /admin/trips/check for a form that is not complete yet. Only what was chosen goes along. */
export function checkBody(f, plan, typed, kind, now = Date.now()) {
  const free = f.route === 'none', times = plan && Object.keys(typed).length ? timesOf(plan.stops, typed, now).map((x) => Math.round(x / 60_000) * 60_000) : null;
  return {
    ...(f.route && { route_id: free ? null : Number(f.route) }),
    direction: f.direction,
    ...(times && { ...(typed[plan.stops[0].id] && { start_at: times[0] }), expected_end: times.at(-1) }),
    type: f.type,
    ...(f.bus && { bus_id: Number(f.bus) }),
    ...(f.driver && { driver_id: Number(f.driver) }),
    ...(forPeople(f.type) && kind && f.seats !== '' && f.seats != null && { seats: Number(plainDigits(String(f.seats))) }),
  };
}

/** The body of POST /admin/trips. `names`: the names typed for the places of a trip without a route. */
export function startBody(f, plan, typed, kind, names, now = Date.now()) {
  const free = f.route === 'none', times = timesOf(plan.stops, typed, now);
  return {
    type: f.type,
    ...(forPeople(f.type) && kind && f.seats !== '' && f.seats != null && { seats: Number(plainDigits(String(f.seats))) }),
    driver_id: Number(f.driver), route_id: free ? null : Number(f.route), bus_id: Number(f.bus), direction: f.direction, audience: f.audience ?? 'all',
    note: plan.custom || free ? (f.note ?? '').trim() : '',
    stops: plan.stops.map(({ id, name, lat, lng, via, own }, i) => ({ id, name: free ? (names[i] ?? '').trim() : name, lat, lng, via, ...(own && { own }), at: Math.round(times[i]) })),
  };
}

// ---------- a day of history ----------
const sum = (list, value) => list.reduce((n, x) => n + (value(x) ?? 0), 0);
/** The figures over a day of /history: trips, passengers, parcels, cash, paid on the way. */
export function dayFigures(trips) {
  const people = trips.filter((t) => t.riders), cargo = trips.filter((t) => t.parcels), paid = trips.filter((t) => t.spent);
  return {
    trips: trips.filter((t) => !t.went_on).length,
    riders: people.length ? sum(people, (t) => t.riders.carried) : null, riderTrips: people.length,
    delivered: cargo.length ? sum(cargo, (t) => t.parcels.delivered) : null, parcels: sum(cargo, (t) => t.parcels.total), kg: sum(cargo, (t) => t.parcels.kg),
    cash: cargo.length ? sum(cargo, (t) => t.parcels.cash) : null,
    paid: paid.length ? sum(paid, (t) => t.spent.total) : null, cases: sum(paid, (t) => t.spent.case),
  };
}
/** Every stop name of a day, once, in order of the alphabet. */
export const stopNames = (trips) => [...new Set(trips.flatMap((t) => (t.stops ?? []).map((s) => s.stop_name)).filter(Boolean))].sort();
/** One row for every time a vehicle passed this stop. */
export const passesAt = (trips, stop) => trips.flatMap((t) => (t.stops ?? []).filter((s) => s.stop_name === stop).map((s) => ({ ...t, at: s.ts, delay: s.delay_sec, key: `${t.bus_id}-${s.ts}` }))).sort((a, b) => a.at - b.at);
/** The end of a trip of the history: when it ended, or when it was seen last. */
export const endOf = (t) => t.ended ?? t.last_seen ?? null;
/** The delay at the last stop passed, in seconds, or null. */
export const lastDelay = (t) => t.stops?.at(-1)?.delay_sec ?? null;

const cell = (x) => { const s = x == null ? '' : String(x); return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
const hm = (ms) => (ms == null ? '' : toInput(ms));
export const PAID = ['fuel', 'toll', 'case', 'maintenance', 'allowance', 'other'];
/** The day as a table for a spreadsheet, like the web's export. Heads in English, like the web's. */
export function historyCsv(trips) {
  const head = ['Started', 'Ended', 'Minutes', 'Kind', 'Route', 'Bus', 'Plate', 'Driver', 'Driver type', 'Passengers', 'Got off on the way', 'Did not come', 'Seats offered', 'Parcels', 'Delivered', 'Not delivered', 'Kilos', 'Cash taken (BDT)', 'Parcels with another count', ...PAID.map((k) => `Paid: ${k} (BDT)`), 'Stops passed', 'Top speed km/h', 'Late at the last stop (min)'];
  const rows = trips.map((t) => [hm(t.started), t.ended ? hm(t.ended) : '', endOf(t) == null ? '' : Math.round((endOf(t) - t.started) / 60_000), t.trip_type, t.route_name, t.bus_name, t.plate, t.driver_name, t.driver_type,
    t.riders?.carried, t.riders?.gotOff, t.riders?.absent, t.riders?.seats, t.parcels?.total, t.parcels?.delivered, t.parcels ? t.parcels.failed + t.parcels.open : '', t.parcels?.kg, t.parcels?.cash, t.parcels?.differ,
    ...PAID.map((k) => t.spent?.[k]), t.stops?.length ?? 0, t.topSpeed == null ? '' : Math.round(t.topSpeed * 3.6), lastDelay(t) == null ? '' : Math.round(lastDelay(t) / 60)]);
  return [head, ...rows].map((r) => r.map(cell).join(',')).join('\n');
}

/** The bill of a trip in words, to send on. `word(kind)`: the name of a cost. `money(n)`: ৳120. */
export function billText(b, { word, money, litres, total, trip, noRoute, when }) {
  return [`${trip} ${b.id}: ${b.name ?? noRoute}`, when, [b.bus, b.driver].filter(Boolean).join(', '), '',
    ...(b.lines ?? []).map((x) => `${word(x.kind)}${x.litres ? ` ${x.litres} ${litres}` : ''}${x.note ? ` (${x.note})` : ''}: ${money(x.amount)}`), `${total}: ${money(b.total ?? 0)}`].join('\n');
}

/** Phone numbers in links: only digits and a plus. WhatsApp wants the country too: 017… is a number of Bangladesh. */
export const digitsOf = (phone) => String(phone ?? '').replace(/[^\d+]/g, '');
export const smsOf = (phone, text) => `sms:${digitsOf(phone)}${text ? `?body=${encodeURIComponent(text)}` : ''}`;
export const whatsappOf = (phone, text) => `https://wa.me/${digitsOf(phone).replace(/^\+/, '').replace(/^00/, '').replace(/^0(?=1\d{9}$)/, '880')}?text=${encodeURIComponent(text ?? '')}`;

/** The riders and parcels of /admin/links/trip/:id that can still go on with another trip, like the web (TripChange.jsx). */
export function movable(x) {
  const of = (title) => x?.groups?.find((g) => g.title === title)?.items ?? [];
  const arrived = x?.facts?.some(([k, v]) => k === 'Ended' && String(v).endsWith('arrived'));
  return { riders: arrived ? [] : of('Riders').filter((r) => r.booking != null), parcels: of('Parcels').filter((p) => !String(p.more ?? '').endsWith('delivered') || String(p.more).endsWith('not delivered')) };
}
