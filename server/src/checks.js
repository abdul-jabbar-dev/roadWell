// What stands against a trip: one place decides it, for the form, for the start of a trip, for schedules and for a change on the road.
import { all, get } from './db.js';
import { inScope } from './scope.js';
import { activeTrip, tripOfDriver, typeOfBus } from './tracking.js';
import { kindOf } from './transport.js';
import { rulesOf, routeRules, papers } from './rules.js';
import { planned, lengthOf, gapOf, clock, LATE_MS } from './schedule.js';

const DAY = 86_400_000, HOUR = 3_600_000, MIN = 60_000;
const day = (ms) => new Date(ms - 1).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/** What the rules need to know, read once for however many vehicles and drivers are judged. */
async function factsOf(orgId, d, { byPlan, running } = {}) {
  const startAt = d.start_at ?? d.stops?.[0].at ?? Date.now(), gap = byPlan ? null : gapOf(orgId); // what a schedule starts has its time already
  const end = d.stops?.at(-1).at ?? d.expected_end ?? startAt + (d.route_id == null ? HOUR : lengthOf(orgId, d.route_id, d.direction ?? 'incoming'));
  const [vehiclePapers, driverPapers, work, plans] = await Promise.all([
    papers('bus_paper', 'bus_id', orgId), papers('person_paper', 'user_id', orgId),
    all('SELECT driver_id, start_at, ended_at FROM dispatches WHERE org_id = ? AND start_at > ? AND (ended_at IS NULL OR ended_at > ?)', orgId, startAt - 2 * DAY, startAt - DAY),
    gap == null ? [] : planned(orgId, startAt - gap, end + gap),
  ]);
  const rules = rulesOf(orgId);
  if (running && rules.overlap.level === 'stop') rules.overlap.level = 'warn'; // a bus broke down: who waits at the road comes first
  return { startAt, rules, vehiclePapers, driverPapers, work, plans };
}
const stop = (status, text) => ({ rule: null, level: 'stop', status, text });
/** The answer of a rule that the customer can set. */
const rule = (facts, key, text) => (facts.rules[key].level === 'off' ? [] : [{ rule: key, level: facts.rules[key].level, status: 409, text }]);
const ended = (list, id, at) => list.filter((p) => p.owner === id && p.until_at <= at);

/** Is this bus or driver (`key`: busId or driverId) planned for something else at that time? A trip begun by hand can be the planned one itself. */
function elsewhere(facts, at, key, { id, name }) {
  const mine = facts.plans.filter((r) => r[key] === id), away = (r) => Math.abs(r.from - facts.startAt);
  const itself = mine.filter((r) => r.routeId === at.route?.id && r.direction === at.direction && away(r) < LATE_MS).sort((a, b) => away(a) - away(b))[0];
  const other = mine.find((r) => r !== itself);
  return other ? rule(facts, 'overlap', `${name} is planned for ${other.name}, ${clock(other.from)} to about ${clock(other.to)}`) : [];
}

/** `at`: { route, direction, branch, type, seats } of the trip. */
function judgeBus(bus, facts, at) {
  const kind = kindOf(bus, at), t = typeOfBus(bus), own = routeRules(at.route), out = [];
  if (kind.error) out.push(stop(400, kind.error));
  if (bus.blocked) out.push(stop(409, 'Trips of this bus are blocked. The admin can change that under Reports, Compliance.'));
  if (bus.status === 'broken') out.push(stop(409, 'This bus is marked as broken. The admin can change that on the Buses page.'));
  if (activeTrip(bus.id)) out.push(stop(409, 'This bus is already on a trip'));
  if (!kind.error && own.kinds && !own.kinds.includes(kind.type)) out.push(...rule(facts, 'route', `${at.route.name} does not take this kind of trip`));
  if (own.types && !own.types.includes(bus.type_id)) out.push(...rule(facts, 'route', `${at.route.name} does not take ${t ? `the type ${t.name}` : 'a vehicle without a type'}`));
  if (bus.branch_id != null && at.branch != null && bus.branch_id !== at.branch) out.push(...rule(facts, 'branch', `${bus.name} belongs to another branch`));
  for (const p of ended(facts.vehiclePapers, bus.id, facts.startAt)) out.push(...rule(facts, 'vehicle_paper', `${p.title} of ${bus.name} ended on ${day(p.until_at)}`));
  out.push(...elsewhere(facts, at, 'busId', bus));
  if (bus.service_due != null && bus.service_due <= facts.startAt) out.push(...rule(facts, 'service', `The service of ${bus.name} was due on ${day(bus.service_due)}`));
  return out;
}
function judgeDriver(driver, facts, at) {
  const own = routeRules(at.route), out = [], mine = facts.work.filter((w) => w.driver_id === driver.id);
  if (driver.status !== 'active' || (driver.access_until != null && driver.access_until <= Date.now())) out.push(stop(409, 'This driver has no access now'));
  if (tripOfDriver(driver.id)) out.push(stop(409, 'This driver is already on a trip'));
  if (own.drivers && !own.drivers.includes(driver.id)) out.push(...rule(facts, 'route', `${driver.name} is not among the drivers of ${at.route.name}`));
  if (driver.branch_id != null && at.branch != null && driver.branch_id !== at.branch) out.push(...rule(facts, 'branch', `${driver.name} belongs to another branch`));
  for (const p of ended(facts.driverPapers, driver.id, facts.startAt)) out.push(...rule(facts, 'driver_paper', `${p.title} of ${driver.name} ended on ${day(p.until_at)}`));
  out.push(...elsewhere(facts, at, 'driverId', driver));
  const last = Math.max(0, ...mine.map((w) => w.ended_at ?? 0)), rest = facts.rules.rest.value;
  if (last && facts.startAt - last < rest * MIN) out.push(...rule(facts, 'rest', `${driver.name} came back ${Math.max(0, Math.round((facts.startAt - last) / MIN))} min before, the rule is ${rest} min of rest`));
  const drove = mine.reduce((n, w) => n + Math.max(0, (w.ended_at ?? facts.startAt) - Math.max(w.start_at, facts.startAt - DAY)), 0) / HOUR;
  if (drove >= facts.rules.hours.value) out.push(...rule(facts, 'hours', `${driver.name} was on trips for ${Math.round(drove * 10) / 10} of the last 24 hours, the limit is ${facts.rules.hours.value}`));
  return out;
}

const own = async (table, id, user) => { const row = id == null ? null : await get(`SELECT * FROM ${table} WHERE id = ? AND org_id = ?`, id, user.orgId); return row && !row.guest && row.off_at == null && inScope(user, row.branch_id) ? row : null; };
/**
 * Everything about this trip that has been chosen so far. `d`: { route_id, direction, bus_id, driver_id, type, seats, start_at, expected_end or stops }; what is undefined is not judged.
 * `branch`: of a trip that exists already; `running`: it is on the road; `byPlan`: its schedule starts it. Returns the rows, what the vehicle carries, and `checks`: [{ rule, level, status, text }].
 */
export async function examine(user, d, { branch: known, ...how } = {}) {
  const [route, bus, driver] = await Promise.all([own('routes', d.route_id, user), own('buses', d.bus_id, user), own('users', d.driver_id, user)]);
  const checks = [];
  if (d.driver_id !== undefined && driver?.role !== 'driver') checks.push(stop(400, 'Choose a driver'));
  if (d.bus_id !== undefined && !bus) checks.push(stop(400, 'Choose a bus'));
  if (d.route_id != null && !route) checks.push(stop(400, 'Choose a route'));
  if (checks.length) return { checks };
  const branch = known !== undefined ? known : route?.branch_id ?? bus?.branch_id ?? null; // a trip belongs where its route belongs
  const facts = await factsOf(user.orgId, d, how), at = { route, direction: d.direction ?? 'incoming', branch, type: d.type, seats: d.seats };
  if (branch != null && (await get('SELECT status FROM branches WHERE id = ?', branch))?.status === 'paused') checks.push(stop(409, 'This branch is paused, so no trip can start'));
  if (driver) checks.push(...judgeDriver(driver, facts, at));
  if (bus) checks.push(...judgeBus(bus, facts, at));
  return { route, bus, driver, branch, facts, at, kind: bus && kindOf(bus, at), checks };
}
/** Every vehicle and driver this person may choose, each with the reasons for and against. */
export async function choices(user, { facts, at }) {
  const [buses, drivers] = await Promise.all([all('SELECT * FROM buses WHERE org_id = ? AND guest = FALSE AND off_at IS NULL ORDER BY id', user.orgId), all("SELECT * FROM users WHERE org_id = ? AND role = 'driver' AND status = 'active' AND guest = FALSE ORDER BY name", user.orgId)]);
  const show = (judge) => (x) => { const found = judge(x, facts, at); return { id: x.id, level: found.some((c) => c.level === 'stop') ? 'stop' : found.length ? 'warn' : 'ok', why: found.map((c) => c.text) }; };
  const near = (x) => inScope(user, x.branch_id);
  return { buses: buses.filter(near).map(show(judgeBus)), drivers: drivers.filter(near).map(show(judgeDriver)) };
}
