// What the vehicle and people pages work out without the phone: days that end, counts, checks of typed values, and the
// bodies that go to the server. The same rules as the web (web/src/Admin.jsx, Fleet.jsx, Types.jsx). Tested without a phone.
import { plainDigits } from '../../common/words.js';
import { dayKey, fits, numberOf } from '../sums.js';

export const DAY = 86_400_000;
/** Something that is valid until this day counts to its end, so the next midnight is stored ('2026-12-31' → ms). */
export const endOfDay = (key) => { const [y, m, d] = plainDigits(String(key)).trim().split('-').map(Number); return new Date(y, m - 1, d + 1).getTime(); };
/** And back: the last day it is valid, as '2026-12-31'; '' when there is none. */
export const lastDayOf = (until) => (until == null ? '' : dayKey(until - 1));
/** A day moved by some days, as '2026-12-31'. */
export const shiftDay = (key, n) => { const [y, m, d] = String(key).split('-').map(Number); return dayKey(new Date(y, m - 1, d + n, 12).getTime()); };
/** How near the end is: [tone, kind, days]. kind: ended, last (the last day), left. The same steps as the web. */
export function endState(until, now = Date.now()) {
  if (until <= now) return ['bad', 'ended', 0];
  const n = Math.floor((until - now) / DAY);
  return [n <= 7 ? 'bad' : n <= 30 ? 'warn' : 'ok', n === 0 ? 'last' : 'left', n];
}
/** Thirty days more of a driver's access, from today when it ended already. */
export const thirtyMore = (until, now = Date.now()) => endOfDay(shiftDay(lastDayOf(Math.max(until ?? 0, now + DAY)), 30));

/** The last twelve months, this one first: ['2026-12', '2026-11', …]. */
export function lastMonths(now = Date.now(), n = 12) {
  const d = new Date(now);
  return Array.from({ length: n }, (_, i) => { const x = new Date(d.getFullYear(), d.getMonth() - i, 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`; });
}
/** '2026-12' → the middle of that month, in ms, to write its name. */
export const monthMs = (m) => { const [y, n] = m.split('-').map(Number); return new Date(y, n - 1, 15, 12).getTime(); };

// ---------- checks of what was typed ----------
/** '' when the number fits, else the key of the fault. `whole`: no part after the point. Empty is fine unless `need`. */
export function numberFault(text, { min = -Infinity, max = Infinity, whole = false, need = false } = {}) {
  const n = numberOf(text);
  if (n == null) return need ? 'required' : '';
  if (Number.isNaN(n) || (whole && !Number.isInteger(n))) return whole && !Number.isNaN(n) ? 'flWhole' : 'badNumber';
  return n < min || n > max ? 'flRange' : '';
}
export const PHONE = /^\+?[\d -]{6,20}$/;
export const phoneFault = (text, need = false) => { const p = plainDigits(String(text ?? '')).trim(); return !p ? (need ? 'required' : '') : PHONE.test(p) ? '' : 'badPhone'; };
export const emailFault = (text) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(text ?? '').trim()) ? '' : 'flBadEmail');
/** The first fault of a list of faults, or ''. */
export const firstFault = (...faults) => faults.find(Boolean) ?? '';
const int = (text) => { const n = numberOf(text); return n == null ? null : n; };

// ---------- vehicles ----------
/** What only the office knows of each bus (/admin/fleet), by bus id. */
export const factsOf = (fleet) => new Map((Array.isArray(fleet) ? fleet : []).map((f) => [f.id, f]));
/** Buses whose service is due within a week, or over. */
export const serviceSoon = (buses, facts, now = Date.now()) => buses.filter((b) => { const due = facts.get(b.busId)?.serviceDue; return due != null && due <= now + 7 * DAY; });
/** Its own vehicles of this place, newest view first: from /buses, with what the live connection knows now. */
export function busesHere(list, live, inPlace) {
  return (Array.isArray(list) ? list : []).filter((b) => !b.guest && inPlace(b.branchId ?? null)).map((b) => live?.get?.(b.busId) ?? b);
}
/** The usual capacity of a type: { seats, kg }; either may be null. */
export const capacityOf = (t) => ({ seats: t?.seats || null, kg: t?.loadKg || null });
/** A new bus, as POST /admin/buses wants it. Returns { fault } or { body }. */
export function busBody(f, branch) {
  const fault = firstFault(!String(f.name ?? '').trim() && 'required', String(f.plate ?? '').trim().length < 2 && 'flPlateShort');
  if (fault) return { fault };
  return { body: { name: f.name.trim(), plate: f.plate.trim(), icon: f.icon || 'bus', audience: f.audience === 'priority' ? 'priority' : 'all', branch_id: branch ?? null, type_id: f.type_id ?? null, default_route_id: f.default_route_id ?? null, default_driver_id: f.default_driver_id ?? null } };
}
/** The seats out of use after one is pressed: every one that is out for good, with this one in or out. */
export const seatsOutAfter = (seats, seat, out) => (seats ?? []).filter((s) => (s.seat === seat ? out : s.state === 'out' && !s.spare)).map((s) => s.seat);

// ---------- types ----------
/** A type as POST or PATCH /admin/types wants it, with only what its category carries. Returns { fault } or { body }. */
export function typeBody(f, costs = true) {
  const people = f.category !== 'parcel', parcels = f.category !== 'passenger';
  const fault = firstFault(String(f.name ?? '').trim().length < 2 && 'flNameShort', people && numberFault(f.seats, { min: 1, max: 200, whole: true, need: true }), parcels && numberFault(f.load, { min: 1, max: 100_000, whole: true, need: true }));
  if (fault) return { fault };
  const needs = (f.needs ?? []).filter((n) => (n === 'seats' ? people : parcels && (costs || n !== 'cod')));
  return { body: { name: f.name.trim(), category: f.category, seats: people ? int(f.seats) : null, load_kg: parcels ? int(f.load) : null, needs: [...new Set(needs)], status: f.status === 'draft' ? 'draft' : 'active' } };
}

// ---------- vendors ----------
export function vendorBody(f) {
  const fault = firstFault(String(f.name ?? '').trim().length < 2 && 'flNameShort', phoneFault(f.phone), numberFault(f.target, { min: 1, max: 100, whole: true, need: true }), numberFault(f.rate, { min: 0, max: 100_000_000, whole: true }), numberFault(f.penalty, { min: 0, max: 100_000_000, whole: true }));
  if (fault) return { fault };
  return { body: { name: f.name.trim(), phone: plainDigits(String(f.phone ?? '')).trim(), target: int(f.target), penalty: int(f.penalty) ?? 0, rate: int(f.rate) ?? 0 } };
}

// ---------- fuel and costs ----------
/** The day something was bought, as a time on that day; nothing for today: then the server takes now. */
export const timeOn = (key, now = Date.now()) => (!key || key === dayKey(now) ? undefined : endOfDay(key) - 43_200_000);
/** Fuel or another cost, as POST /admin/fuel or /admin/costs wants it. Returns { fault } or { path, body }. */
export function spendBody(f, { fuel, trip, now = Date.now() } = {}) {
  const fault = firstFault(
    !trip && !f.bus && 'flPickBus',
    fuel && numberFault(f.litres, { min: 0.1, max: 2000, need: true }),
    numberFault(f.amount, { min: fuel ? 0 : 1, max: 100_000_000, whole: true, need: true }),
    fuel && numberFault(f.odometer, { min: 0, max: 10_000_000, whole: true }),
    !trip && f.on && (endOfDay(f.on) - DAY > now) && 'flFuture',
  );
  if (fault) return { fault };
  const both = { bus_id: Number(trip?.busId ?? f.bus), ...(trip ? { trip_id: trip.id } : { at: timeOn(f.on, now) }) };
  return fuel
    ? { path: '/admin/fuel', body: { ...both, litres: numberOf(f.litres), cost: int(f.amount), odometer: int(f.odometer) } }
    : { path: '/admin/costs', body: { ...both, kind: f.kind, amount: int(f.amount), note: String(f.note ?? '').trim() } };
}
/** Fuel that looks like too much, the most first; and buses whose km per litre is missing. */
export function fuelLook(buses) {
  const list = Array.isArray(buses) ? buses : [];
  return { flagged: list.filter((b) => b.check === 'review' || b.check === 'watch').sort((a, b) => b.over - a.over), unset: list.filter((b) => b.check === 'unset') };
}
export const perTrip = (r) => (r.trips ? Math.round(r.cost / r.trips) : 0);
/** What is left of the price of a trip, as a part of it; null when no price is set. */
export const margin = (r) => (r.bill ? (r.bill - perTrip(r)) / r.bill : null);
/** Kinds of cost that were spent, in the order of the web, with their part of the total. */
export const COST_KINDS = ['fuel', 'rent', 'allowance', 'toll', 'case', 'maintenance', 'other'];
export const kindsOf = (data) => COST_KINDS.filter((k) => data?.kinds?.[k]).map((k) => ({ kind: k, amount: Math.round(data.kinds[k]), part: data.total ? Math.round((100 * data.kinds[k]) / data.total) : 0 }));

/** A table as text that a spreadsheet opens. */
export const csv = (rows) => rows.map((r) => r.map((x) => { const s = String(x ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\n');

// ---------- papers that end ----------
export function endCounts(items, now = Date.now()) {
  const count = (from, to) => items.filter((x) => x.until > from && x.until <= to).length;
  return { ended: count(-Infinity, now), week: count(now, now + 7 * DAY), later: count(now + 7 * DAY, Infinity) };
}

// ---------- people ----------
/** Who waits to be let in, and everybody else who is no team member. */
export function splitPeople(users) {
  const list = Array.isArray(users) ? users : [];
  return { waiting: list.filter((u) => u.status === 'pending'), members: list.filter((u) => u.status !== 'pending' && u.role !== 'admin') };
}
export const countRole = (list, role) => list.filter((u) => u.role === role).length;
export const personFits = (q, u) => fits(q, u.name, u.email, u.memberId, u.phone, u.tripPhone);
/** A new driver, as POST /admin/users wants it. Returns { fault } or { body }. */
export function driverBody(f, branch, now = Date.now()) {
  const kind = f.kind ?? 'permanent';
  const fault = firstFault(
    String(f.name ?? '').trim().length < 2 && 'flNameShort', phoneFault(f.phone, true), emailFault(f.email), String(f.password ?? '').length < 8 && 'flPasswordShort',
    kind === 'temporary' && !f.until && 'flUntilNeeded', f.until && !/^\d{4}-\d{2}-\d{2}$/.test(plainDigits(f.until).trim()) && 'badDate', f.until && endOfDay(f.until) <= now && 'flUntilPast',
  );
  if (fault) return { fault };
  return { body: { name: f.name.trim(), email: f.email.trim().toLowerCase(), phone: plainDigits(f.phone).trim(), password: f.password, role: 'driver', branch_id: branch ?? null, driver_type: kind, ...(kind !== 'permanent' && { vendor_id: f.vendor ?? null, access_until: f.until ? endOfDay(f.until) : null }) } };
}
/** What a rider is shown or not shown in particular: the kinds the server knows, and who may change each. */
export const SIGHT_RIGHT = { route: 'routes', bus: 'buses', trip: 'trips' };
/** What can still be added for one kind: those without a rule of this rider. */
export const notNamed = (things, kind, items) => (items ?? []).filter((x) => !(things ?? []).some((t) => t.kind === kind && t.id === x.id));
