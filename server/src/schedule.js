// What is planned, and who is busy when. Everything that asks "is this bus or driver free then?" asks here: a new schedule,
// one day of it, a trip made by hand, the page that shows a day, and the reminders.
import { all } from './db.js';
import { baseOf } from './orgs.js';
import { makePlan, snapshot } from './tracking.js';
import { rulesOf } from './rules.js';

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
export const LATE_MS = HOUR;    // a run that has not started this long after its time is missed
const WORTH_SAYING = 5 * MIN;   // a run that leaves less than this too late is no news

// ---------- days ----------
/** 'YYYY-MM-DD' in the server's time zone, which is that of the customers (TZ in .env). */
export const dateOf = (ms) => { const d = new Date(ms), two = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
export const startOf = (date, time) => new Date(`${date}T${time}:00`).getTime();
const weekday = (date) => new Date(`${date}T12:00:00`).getDay();
const shift = (date, days) => { const d = new Date(`${date}T12:00:00`); d.setDate(d.getDate() + days); return dateOf(d); };
export const clock = (ms) => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const dayName = (date) => new Date(`${date}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

/** Does this plan drive on this day? */
export function fits(plan, date, holidays) {
  if (plan.status !== 'active' || !plan.days.includes(String(weekday(date)))) return false;
  if ((plan.from_date && date < plan.from_date) || (plan.until_date && date > plan.until_date)) return false;
  return !(plan.skip_holidays && holidays.some((h) => h.org_id === plan.org_id && h.date === date && (h.branch_id == null || h.branch_id === plan.branch_id)));
}
/** When it leaves next after `now`, within two weeks; else null. */
export function nextRun(plan, holidays, now = Date.now()) {
  for (let i = 0, date = dateOf(now); i < 15; i++, date = shift(date, 1)) {
    const at = startOf(date, plan.departure);
    if (at > now && fits(plan, date, holidays)) return at;
  }
  return null;
}

// ---------- how long ----------
const lengths = new Map(); // route and direction -> { at, ms }
/** How long a trip of this route usually takes, in ms. 0 for a route without two stops: it cannot drive. */
export function lengthOf(orgId, routeId, direction) {
  const key = `${routeId} ${direction}`, now = Date.now();
  let l = lengths.get(key);
  if (!l || now - l.at > MIN) {
    if (lengths.size > 2000) lengths.clear();
    lengths.set(key, (l = { at: now, ms: (makePlan(routeId, direction, baseOf(orgId)).seconds || 0) * 1000 }));
  }
  return l.ms;
}
/** The time that the customer wants between two trips of a bus or driver, in ms; null when trips may overlap. */
export const gapOf = (orgId) => { const { level, value } = rulesOf(orgId).overlap; return level === 'off' ? null : value * MIN; };

// ---------- two schedules ----------
/** A plan with the driver it will have: a vendor's vehicle comes with the one that the vendor chose. */
const PLANS = 'SELECT p.*, b.name AS bus_name, b.vendor_id, b.default_driver_id, u.name AS by_name FROM trip_plans p LEFT JOIN buses b ON b.id = p.bus_id LEFT JOIN users u ON u.id = p.created_by WHERE p.org_id = ?';
export const driverOf = (p) => p.driver_id ?? (p.vendor_id ? p.default_driver_id : null) ?? null;
const minutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const latest = (...dates) => dates.filter(Boolean).sort().at(-1), earliest = (...dates) => dates.filter(Boolean).sort()[0];
/**
 * The first day on which two plans need the same bus or driver at the same time: { what: ['bus', 'driver'], date } of `a`, else null.
 * Also across midnight and from Saturday to Sunday. `a` and `b`: rows with `driver` and `length`.
 */
export function clash(a, b, gap, today = dateOf(Date.now())) {
  const what = [a.bus_id != null && a.bus_id === b.bus_id && 'bus', a.driver != null && a.driver === b.driver && 'driver'].filter(Boolean);
  if (!what.length) return null;
  let first = null;
  for (let later = -2; later <= 2; later++) { // b leaves this many days after a
    const apart = later * DAY + (minutes(b.departure) - minutes(a.departure)) * MIN;
    if (apart >= a.length + gap || -apart >= b.length + gap) continue;
    const from = latest(today, a.from_date, b.from_date && shift(b.from_date, -later)), until = earliest(a.until_date, b.until_date && shift(b.until_date, -later));
    for (let i = 0; i < 7; i++) {
      const date = shift(from, i), day = weekday(date);
      if (until && date > until) break;
      if (a.days.includes(String(day)) && b.days.includes(String((day + later + 7) % 7))) { first = earliest(first, date); break; }
    }
  }
  return first && { what, date: first };
}
const timed = (p) => ({ ...p, driver: driverOf(p), length: lengthOf(p.org_id, p.route_id, p.direction) });
/** What stands against this plan among the others of its customer: a sentence, or null. `p`: a row, with `vendor_id` and `default_driver_id` of its bus. */
export async function planClash(p) {
  const gap = gapOf(p.org_id);
  if (gap == null || p.status !== 'active') return null;
  const mine = timed(p), others = (await all(`${PLANS} AND p.status = 'active' AND p.id <> ? ORDER BY p.id`, p.org_id, p.id ?? 0)).map(timed);
  for (const o of others) {
    const c = clash(mine, o, gap);
    if (!c) continue;
    const [bus, driver] = await Promise.all([c.what.includes('bus') && all('SELECT name FROM buses WHERE id = ?', o.bus_id), c.what.includes('driver') && all('SELECT name FROM users WHERE id = ?', o.driver)]);
    const who = [bus?.[0]?.name, driver?.[0]?.name].filter(Boolean).join(' and '), at = startOf(c.date, o.departure);
    return `${who || 'It'} already ${c.what.length > 1 ? 'have' : 'has'} “${o.name}” then: ${clock(at)} to about ${clock(at + o.length)}, first on ${dayName(c.date)}. Choose another time, bus or driver.`;
  }
  return null;
}
/** Plans that were made before anybody looked, or got another driver since: id -> name of the other one. */
export function clashes(plans) {
  const out = new Map(), groups = new Map(), gap = plans.length ? gapOf(plans[0].org_id) : null;
  if (gap == null) return out;
  for (const p of plans.filter((x) => x.status === 'active').map(timed)) for (const key of [p.bus_id != null && `b${p.bus_id}`, p.driver != null && `d${p.driver}`]) if (key) groups.set(key, [...(groups.get(key) ?? []), p]);
  for (const g of groups.values()) g.forEach((a, i) => g.slice(i + 1).forEach((b) => { if (!(out.has(a.id) && out.has(b.id)) && clash(a, b, gap)) { out.has(a.id) || out.set(a.id, b.name); out.has(b.id) || out.set(b.id, a.name); } }));
  return out;
}

// ---------- one stretch of time ----------
/**
 * Every planned departure that is under way between two times and has not become a trip, by time: the runs that wait, and the
 * days of a plan whose run is not made yet (`runId` null). `states`: which runs beside the waiting ones.
 */
export async function planned(orgId, from, to, { states = ['waiting'] } = {}) {
  const first = dateOf(from - DAY), last = dateOf(to);
  const [plans, runs, holidays] = await Promise.all([
    all(PLANS, orgId), all('SELECT * FROM planned_runs WHERE org_id = ? AND date >= ? AND date <= ?', orgId, first, last), all('SELECT * FROM holidays WHERE org_id = ? AND date >= ? AND date <= ?', orgId, first, last),
  ]);
  const byId = new Map(plans.map((p) => [p.id, p])), made = new Set(runs.map((r) => `${r.plan_id} ${r.date}`)), out = [];
  const add = (p, at, rest) => {
    const until = at + lengthOf(orgId, p.route_id, p.direction);
    if (at < to && until > from) out.push({ planId: p.id, name: p.name, branchId: p.branch_id ?? null, routeId: p.route_id, direction: p.direction, from: at, to: until, days: p.days, by: p.by_name ?? null, ...rest });
  };
  for (const r of runs) if (byId.has(r.plan_id) && states.includes(r.state)) add(byId.get(r.plan_id), r.start_at, { runId: r.id, busId: r.bus_id, driverId: r.driver_id, state: r.state, note: r.note, tripId: r.trip_id });
  const now = Date.now();
  for (let date = first; date <= last; date = shift(date, 1)) {
    for (const p of plans) {
      const at = startOf(date, p.departure);
      if (at > now && !made.has(`${p.id} ${date}`) && fits(p, date, holidays)) add(p, at, { runId: null, busId: p.bus_id, driverId: driverOf(p), state: 'planned', note: '', tripId: null });
    }
  }
  return out.sort((a, b) => a.from - b.from || a.planId - b.planId);
}

/** When a trip on the road is over, as far as anybody can say now. */
export const overAt = ({ trip, waiting }, now = Date.now()) => trip.arrival ?? (trip.expectedEnd == null ? now : waiting ? Math.max(trip.startAt, now) + trip.expectedEnd - trip.startAt : Math.max(trip.expectedEnd, now));

/**
 * When planned runs will really leave: each waits for the bus and the driver to come back from what they do before.
 * `runs`: of planned(); `trips`: [{ busId, driverId, until, name }] on the road. Returns the late ones: run -> { leaves, what, behind }.
 */
export function forecast(runs, trips) {
  const free = new Map(), out = new Map(); // bus or driver -> { until, name }
  const busy = (kind, id, until, name) => { if (id != null && until > (free.get(`${kind}${id}`)?.until ?? 0)) free.set(`${kind}${id}`, { until, name }); };
  for (const t of trips) { busy('bus', t.busId, t.until, t.name); busy('driver', t.driverId, t.until, t.name); }
  for (const r of [...runs].sort((a, b) => a.from - b.from)) {
    const [what, last] = [['bus', free.get(`bus${r.busId}`)], ['driver', free.get(`driver${r.driverId}`)]].sort((a, b) => (b[1]?.until ?? 0) - (a[1]?.until ?? 0))[0];
    const leaves = Math.max(r.from, last?.until ?? 0);
    if (leaves - r.from >= WORTH_SAYING) out.set(r, { leaves, what, behind: last.name });
    busy('bus', r.busId, leaves + r.to - r.from, r.name);
    busy('driver', r.driverId, leaves + r.to - r.from, r.name);
  }
  return out;
}
const onTheRoad = (orgId, now) => snapshot(orgId).filter((b) => b.trip).map((b) => ({ view: b, busId: b.busId, driverId: b.driverId, until: overAt(b, now), name: 'the trip before it' }));

/**
 * What keeps each planned run from leaving in time: adds `leaves` (when it will) and `problem` { kind, text } or null.
 * `runs`: of planned(), all of them from now on, so that one late trip shows on everything behind it.
 */
export function withProblems(orgId, runs, now = Date.now()) {
  const trips = onTheRoad(orgId, now), late = forecast(runs.filter((r) => ['waiting', 'planned'].includes(r.state)), trips);
  const broken = new Set(snapshot(orgId).filter((b) => b.status === 'broken').map((b) => b.busId));
  const problemOf = (r) => {
    if (r.state === 'missed') return { kind: 'missed', text: r.note || 'It did not start in time' };
    if (!['waiting', 'planned'].includes(r.state)) return null;
    if (r.state === 'waiting' && r.busId == null) return { kind: 'bus', text: 'It has no bus' }; // for days further on there is still time
    if (r.state === 'waiting' && r.driverId == null) return { kind: 'driver', text: 'It has no driver' };
    if (broken.has(r.busId) && r.from - now < DAY) return { kind: 'broken', text: 'Its bus is broken' };
    const l = late.get(r);
    if (l) return { kind: 'late', text: `Its ${l.what} comes back from ${l.behind} at about ${clock(l.leaves)}` };
    return r.note ? { kind: 'other', text: r.note } : null;
  };
  return runs.map((r) => ({ ...r, leaves: late.get(r)?.leaves ?? r.from, problem: problemOf(r) }));
}

// ---------- when to say it ----------
const quiet = (ms) => { const h = new Date(ms).getHours(); return h >= 22 || h < 7; };
/** From when on the office hears that a run cannot leave as it is: three hours before, or the evening before instead of at night. */
export function tellFrom(start) {
  const at = start - 3 * HOUR, d = new Date(at);
  if (!quiet(at)) return at;
  if (d.getHours() < 7) d.setDate(d.getDate() - 1);
  return d.setHours(21, 0, 0, 0);
}
/** At night only what leaves within the hour. */
export const mayTell = (now, start) => now >= tellFrom(start) && (!quiet(now) || start - now <= HOUR);
