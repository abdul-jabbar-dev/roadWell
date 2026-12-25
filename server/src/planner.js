// Schedules: trips that repeat. A plan says on which days and when; a run is one day of it.
// A run is made 12 hours ahead, so that the office sees early which one has no driver, and becomes a trip shortly before it leaves.
import express from 'express';
import { z } from 'zod';
import { all, get, run } from './db.js';
import { requireAuth, forgetSessions } from './auth.js';
import { may, inScope, scopeSql } from './scope.js';
import { pickBranch } from './branches.js';
import { orgOf } from './orgs.js';
import { billingOf } from './billing.js';
import { activeTrip, tripOfDriver, onClosed, closeTrip, silentTrips, snapshot } from './tracking.js';
import { overWhy } from './stale.js';
import { rulesOf } from './rules.js';
import { toOrg, dropUser, busUpdate } from './realtime.js';
import { startTrip } from './api.js';
import { inTurn } from './transport.js';
import { note, diff } from './activity.js';
import { dateOf, startOf, fits, nextRun, planned, planClash, clashes, withProblems, gapOf, lengthOf, driverOf, overAt, clock, LATE_MS } from './schedule.js';

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const AHEAD_MS = 12 * HOUR;
const OPEN_MS = 30 * MIN;     // the trip starts this long before it leaves, so the driver finds it in time
const BEHIND_MS = 3 * HOUR;   // a run whose bus or driver is still on the road may start this late: better than not at all

export const plannerApi = express.Router();
const login = requireAuth(['admin']);
const need = (what) => (req, res, next) => login(req, res, () => (may(req.user, what) ? next() : res.status(403).json({ error: 'Your role does not allow this' })));
const parse = (schema, body, res) => {
  const r = schema.safeParse(body ?? {});
  if (r.success) return r.data;
  res.status(400).json({ error: 'Invalid input', details: r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) });
  return null;
};
const idOf = (v) => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : 0; };
const missing = (res) => res.status(404).json({ error: 'Not found' });

// ---------- the clock ----------
const officeOf = (orgId) => ({ user: { id: null, name: 'Schedule', orgId, role: 'admin', level: 'company' } });
const inService = (orgId) => { const o = orgOf(orgId); return !!o && o.status === 'active' && billingOf(o).state !== 'expired'; };

// While the server sleeps or starts anew no clock runs: what should have left meanwhile is made late, not forgotten.
let lookedAt = Date.now() - LATE_MS;
async function makeRuns(now, told) {
  const since = Math.max(lookedAt, now - LATE_MS);
  const [plans, holidays, waiting] = await Promise.all([
    all(`${PLANS_OF} WHERE p.status = 'active'`),
    all('SELECT * FROM holidays WHERE date >= ?', dateOf(now - 24 * HOUR)),
    all("SELECT id, plan_id, date, start_at FROM planned_runs WHERE state = 'waiting'"),
  ]);
  // A day that became a holiday, or a plan that was paused: its run goes away again.
  for (const r of waiting) {
    const plan = plans.find((p) => p.id === r.plan_id);
    if (plan && fits(plan, r.date, holidays)) continue;
    const gone = await get("DELETE FROM planned_runs WHERE id = ? AND state = 'waiting' RETURNING org_id", r.id);
    if (gone) told.add(gone.org_id);
  }
  for (const p of plans) {
    if (!inService(p.org_id)) continue;
    for (const date of new Set([dateOf(since), dateOf(now), dateOf(now + AHEAD_MS)])) {
      const at = startOf(date, p.departure);
      if (at <= since || at < p.created_at || at > now + AHEAD_MS || !fits(p, date, holidays)) continue;
      // A vendor's vehicle comes with the driver that the vendor chose.
      const made = await get('INSERT INTO planned_runs (org_id,plan_id,date,start_at,bus_id,driver_id) VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING id',
        p.org_id, p.id, date, at, p.bus_id, driverOf(p));
      if (made) told.add(p.org_id);
    }
  }
  lookedAt = now;
}

const NO_DRIVER = 'Choose a driver', NO_BUS = 'Choose a bus', NOT_BACK = { bus: 'Its bus is still on another trip', driver: 'Its driver is still on another trip' };
/** The trip on the road that is this run, begun early by the driver or by hand. One trip is only one run: a shuttle leaves again and again. */
async function itself(r) {
  for (const t of [r.bus_id && activeTrip(r.bus_id), r.driver_id && tripOfDriver(r.driver_id)]) {
    if (t && t.route_id === r.route_id && t.direction === r.direction && Math.abs(t.start_at - r.start_at) < LATE_MS && !(await get('SELECT 1 AS x FROM planned_runs WHERE trip_id = ?', t.id))) return t;
  }
  return null;
}
async function startRuns(now, told) {
  const due = await all("SELECT r.*, p.route_id, p.direction FROM planned_runs r JOIN trip_plans p ON p.id = r.plan_id WHERE r.state = 'waiting' AND r.start_at <= ? ORDER BY r.start_at", now + LATE_MS);
  for (const r of due) {
    const set = async (state, trip, note) => {
      if (state === r.state && note === r.note) return;
      await run('UPDATE planned_runs SET state = ?, trip_id = ?, note = ? WHERE id = ?', state, trip, note, r.id);
      told.add(r.org_id);
    };
    const begun = await itself(r);
    if (begun) { await set('started', begun.id, ''); continue; }
    if (r.start_at > now + OPEN_MS) continue;
    const away = (r.bus_id && activeTrip(r.bus_id) && 'bus') || (r.driver_id && tripOfDriver(r.driver_id) && 'driver');
    if (now > r.start_at + (away ? BEHIND_MS : LATE_MS)) { await set('missed', null, r.note || 'It did not start in time'); continue; }
    if (!inService(r.org_id)) continue;
    if (!r.bus_id || !r.driver_id) { await set('waiting', null, r.bus_id ? NO_DRIVER : NO_BUS); continue; }
    if (away) { await set('waiting', null, now > r.start_at ? NOT_BACK[away] : ''); continue; } // before its time that is how it should be: one trip after the other
    const out = await startTrip(officeOf(r.org_id), { run: r.id, route_id: r.route_id, bus_id: r.bus_id, driver_id: r.driver_id, direction: r.direction, start_at: r.start_at, audience: 'all', note: '' });
    if (out.error) await set('waiting', null, out.error); else await set('started', out.id, '');
  }
}

/**
 * A trip that nobody ended, or never began, keeps its bus and driver busy, and nothing planned for them can start. So it ends by
 * itself once checks show that it is over: soon when the next run waits for it, else after one or two hours past its time.
 */
async function endSilent(now) {
  const late = silentTrips(now).filter((t) => overWhy(t, true));
  if (!late.length) return;
  const next = await all("SELECT bus_id, driver_id FROM planned_runs WHERE state = 'waiting' AND start_at <= ?", now + 5 * MIN);
  for (const t of late) {
    const why = overWhy(t, next.some((r) => r.bus_id === t.busId || r.driver_id === t.driverId));
    if (!why) continue;
    const at = now - (why === 'parked' ? t.stood : t.silent);
    busUpdate(closeTrip(t.busId, why, at));
    toOrg(t.orgId, 'config:changed');
    const text = { idle: `Ended a trip of ${t.name} that never began`, silent: `Ended the trip of ${t.name} that nobody ended: nothing heard since ${clock(at)}`, parked: `Ended the trip of ${t.name} that nobody ended: it was past its time and has stood in one place since ${clock(at)}` }[why];
    await note(officeOf(t.orgId).user, t.branchId, text, ['trip', t.id, `Trip ${t.id}`], ['bus', t.busId, t.name], ['person', t.driverId, t.driver]);
  }
}

let lastTick = Date.now();
/** Accounts whose time is over: close what they still have open. New requests are refused by noEntry. */
async function endAccess(now) {
  const over = await all('SELECT id FROM users WHERE access_until > ? AND access_until <= ?', lastTick, now);
  lastTick = now;
  if (over.length) forgetSessions();
  for (const u of over) dropUser(u.id);
}
let turn = Promise.resolve();
/** One at a time: a run must never start twice. */
export function tick() {
  turn = turn.then(async () => {
    const now = Date.now(), told = new Set();
    try { await endSilent(now); await makeRuns(now, told); await startRuns(now, told); await endAccess(now); } catch (e) { console.error('[planner]', e.message); }
    for (const org of told) toOrg(org, 'config:changed');
  });
  return turn;
}
export function startPlanner() {
  tick();
  // The next run may wait for this bus or driver: not up to a minute longer.
  let soon;
  onClosed(() => { soon ??= setTimeout(() => { soon = undefined; tick(); }, 1000).unref(); });
  setInterval(tick, Number(process.env.PLAN_TICK_MS) || 60_000).unref();
}

// ---------- plans ----------
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Write the time as HH:MM');
const date = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, 'Choose a date');
const id = z.number().int().positive();
const planFields = {
  name: z.string().trim().min(1).max(80), route_id: id, direction: z.enum(['incoming', 'outgoing']), bus_id: id.nullable(), driver_id: id.nullable(),
  days: z.string().regex(/^[0-6]{1,7}$/, 'Choose at least one day').transform((d) => [...new Set(d)].sort().join('')), departure: time,
  from_date: date.nullable(), until_date: date.nullable(), skip_holidays: z.boolean(), status: z.enum(['active', 'paused']),
};
const COLUMNS = Object.keys(planFields);
const ownPlan = async (req) => { const p = await get('SELECT * FROM trip_plans WHERE id = ? AND org_id = ?', idOf(req.params.id), req.user.orgId); return p && inScope(req.user, p.branch_id) ? p : null; };
/** Why this bus or driver cannot be used by this person, or null. */
async function badChoice(req, { bus_id: bus, driver_id: driver }) {
  for (const [value, sql, why] of [[bus, 'SELECT branch_id FROM buses WHERE id = ? AND org_id = ? AND guest = FALSE AND off_at IS NULL', 'No such bus'], [driver, "SELECT branch_id FROM users WHERE id = ? AND org_id = ? AND role = 'driver' AND guest = FALSE", 'No such driver']]) {
    if (value == null) continue;
    const row = await get(sql, value, req.user.orgId);
    if (!row || !inScope(req.user, row.branch_id)) return why;
  }
  return null;
}
/** Answers with an error, or returns the plan as it is stored. */
async function checkPlan(req, res, p) {
  const route = await get('SELECT branch_id FROM routes WHERE id = ? AND org_id = ?', p.route_id, req.user.orgId);
  const why = !route || !inScope(req.user, route.branch_id) ? 'No such route' : (p.from_date && p.until_date && p.until_date < p.from_date) ? 'The last day is before the first' : await badChoice(req, p);
  if (why) { res.status(400).json({ error: why }); return null; }
  return { ...p, skip_holidays: Number(p.skip_holidays), branch_id: route.branch_id ?? null }; // a plan belongs where its route belongs
}

/** What a schedule is about, for the list of changes. */
async function parts(p) {
  const name = async (sql, value) => (value == null ? null : (await get(sql, value))?.name);
  return [['route', p.route_id, await name('SELECT name FROM routes WHERE id = ?', p.route_id)], ['bus', p.bus_id, await name('SELECT name FROM buses WHERE id = ?', p.bus_id)], ['person', p.driver_id, await name('SELECT name FROM users WHERE id = ?', p.driver_id)]];
}
const KEEP_DAYS = 2, PLANS_OF = 'SELECT p.*, b.vendor_id, b.default_driver_id FROM trip_plans p LEFT JOIN buses b ON b.id = p.bus_id';
plannerApi.get('/admin/planning', need('view'), async (req, res) => {
  const now = Date.now(), org = req.user.orgId;
  const [planScope, ...args] = scopeSql(req.user, 'p.branch_id');
  const [plans, runs, holidays, shifts] = await Promise.all([
    all(`SELECT p.* FROM trip_plans p WHERE p.org_id = ?${planScope} ORDER BY p.departure, p.id`, org, ...args),
    all(`SELECT r.*, p.name, p.route_id, p.direction, p.branch_id FROM planned_runs r JOIN trip_plans p ON p.id = r.plan_id WHERE r.org_id = ? AND r.start_at > ?${planScope} ORDER BY r.start_at`, org, now - KEEP_DAYS * 24 * HOUR, ...args),
    all('SELECT * FROM holidays WHERE org_id = ? AND date >= ? ORDER BY date', org, dateOf(now)),
    all('SELECT * FROM shifts WHERE org_id = ? ORDER BY starts, id', org),
  ]);
  const near = (x) => x.branch_id == null || inScope(req.user, x.branch_id);
  const at = await planned(org, now - BEHIND_MS, now + AHEAD_MS), judged = new Map(withProblems(org, at, now).map((r) => [r.runId, r])), both = clashes(await all(`${PLANS_OF} WHERE p.org_id = ?`, org));
  res.json({
    plans: plans.map((p) => ({ id: p.id, minutes: Math.round(lengthOf(org, p.route_id, p.direction) / MIN), clash: both.get(p.id) ?? null, branchId: p.branch_id ?? null, name: p.name, routeId: p.route_id, direction: p.direction, busId: p.bus_id, driverId: p.driver_id, days: p.days, departure: p.departure, from: p.from_date, until: p.until_date, skipHolidays: !!p.skip_holidays, status: p.status, next: nextRun(p, holidays, now) })),
    runs: runs.map((r) => ({ id: r.id, planId: r.plan_id, name: r.name, branchId: r.branch_id ?? null, routeId: r.route_id, direction: r.direction, date: r.date, startAt: r.start_at, busId: r.bus_id, driverId: r.driver_id, state: r.state, tripId: r.trip_id, note: r.note, problem: judged.get(r.id)?.problem ?? null, leaves: judged.get(r.id)?.leaves ?? r.start_at })),
    holidays: holidays.filter(near).map((h) => ({ id: h.id, branchId: h.branch_id ?? null, date: h.date, name: h.name })),
    shifts: shifts.filter(near).map((s) => ({ id: s.id, branchId: s.branch_id ?? null, name: s.name, starts: s.starts })),
  });
});

/**
 * One day as it will be: the trips of that day and what is planned, by time. With a line for each of the coming seven days, so that
 * the page shows where something is missing without asking for each of them.
 */
const WEEK = 7;
plannerApi.get('/admin/day', need('view'), async (req, res) => {
  const q = parse(z.object({ date: date.optional(), branch: z.coerce.number().int().optional() }), req.query, res);
  if (!q) return;
  const org = req.user.orgId, now = Date.now(), today = dateOf(now), day = q.date ?? today;
  const nextDay = (d, n = 1) => { const x = new Date(`${d}T00:00:00`); x.setDate(x.getDate() + n); return x.getTime(); };
  const [from, to] = [nextDay(day, 0), nextDay(day)], [scope, ...args] = scopeSql(req.user, 'd.branch_id'), near = (r) => (q.branch == null || r.branchId === q.branch) && (r.branchId == null || inScope(req.user, r.branchId));
  const [week, past, trips, buses, people] = await Promise.all([
    planned(org, now - BEHIND_MS, nextDay(today, WEEK)),
    planned(org, from, to, { states: ['waiting', 'skipped', 'missed'] }),
    all(`SELECT d.id, d.branch_id, d.route_id, d.bus_id, d.driver_id, d.direction, d.start_at, d.expected_end, d.ended_at, d.end_reason, d.plan, r.name AS run_name, r.id AS run_id
      FROM dispatches d LEFT JOIN (SELECT x.id, x.trip_id, p.name FROM planned_runs x JOIN trip_plans p ON p.id = x.plan_id WHERE x.org_id = ?) r ON r.trip_id = d.id
      WHERE d.org_id = ? AND d.start_at >= ? AND d.start_at < ?${scope} ORDER BY d.start_at`, org, org, from, to, ...args),
    all('SELECT id, name FROM buses WHERE org_id = ?', org), all("SELECT id, name FROM users WHERE org_id = ? AND role = 'driver'", org),
  ]);
  const nameIn = (list) => { const m = new Map(list.map((x) => [x.id, x.name])); return (id) => m.get(id) ?? null; }, busName = nameIn(buses), driverName = nameIn(people);
  const judged = withProblems(org, week, now), known = new Map(judged.map((r) => [`${r.planId} ${r.from}`, r])), live = new Map(snapshot(org).filter((b) => b.trip).map((b) => [b.trip.id, b]));
  const named = (x) => ({ ...x, busName: busName(x.busId), driverName: driverName(x.driverId) });
  const items = [
    ...past.filter((r) => r.from >= from).map((r) => {
      const { problem, leaves } = known.get(`${r.planId} ${r.from}`) ?? withProblems(org, [r], now)[0];
      return named({ key: `p${r.planId}`, planId: r.planId, runId: r.runId, tripId: null, name: r.name, branchId: r.branchId, routeId: r.routeId, direction: r.direction, busId: r.busId, driverId: r.driverId, from: r.from, leaves, to: leaves + r.to - r.from, state: r.state, problem });
    }),
    ...trips.map((d) => {
      const b = live.get(d.id), plan = JSON.parse(d.plan ?? '{}');
      return named({ key: `t${d.id}`, planId: null, runId: d.run_id ?? null, tripId: d.id, name: d.run_name ?? plan?.title ?? null, branchId: d.branch_id ?? null, routeId: d.route_id, direction: d.direction, busId: d.bus_id, driverId: d.driver_id,
        from: d.start_at, leaves: d.start_at, to: b ? overAt(b, now) : d.ended_at ?? d.expected_end, due: plan?.open ? null : d.expected_end, state: b ? (b.waiting ? 'ready' : 'running') : d.ended_at ? 'over' : 'running', reason: d.end_reason, problem: null });
    }),
  ].filter(near).sort((a, b) => a.from - b.from);
  const days = Array.from({ length: WEEK }, (_, i) => dateOf(nextDay(today, i))).map((d, i) => { const l = judged.filter((r) => near(r) && dateOf(r.from) === d && (i || r.from > now)); return { date: d, trips: l.length, problems: l.filter((r) => r.problem).length }; });
  res.json({ date: day, now, items, days });
});

/** What a driver drives in the coming days, for the page of the driver: the schedule only makes a trip of it half an hour before. A day off can lie between, so one day ahead is not enough. */
plannerApi.get('/driver/next', requireAuth(['driver']), async (req, res) => {
  const d = parse(z.object({ days: z.coerce.number().int().min(1).max(7).default(1) }), req.query, res);
  if (!d) return;
  const now = Date.now(), list = (await planned(req.user.orgId, now, now + d.days * DAY)).filter((r) => r.driverId === req.user.id && r.from > now - LATE_MS).slice(0, 40);
  const names = new Map((await all('SELECT id, name FROM buses WHERE org_id = ?', req.user.orgId)).map((b) => [b.id, b.name]));
  // Every one comes from a schedule: which days it runs and who made it, so that the driver knows it is no one-off.
  res.json(list.map((r) => ({ name: r.name, routeId: r.routeId, direction: r.direction, busName: names.get(r.busId) ?? null, from: r.from, to: r.to, scheduled: true, days: r.days, by: r.by })));
});
const done = async (req, res, status = 200, data = { ok: true }) => { await tick(); toOrg(req.user.orgId, 'config:changed'); res.status(status).json(data); };

/**
 * Two schedules must not want the same bus or driver at once. Looked at and written in one go, or two people who save in the same
 * moment both pass. `made` is undefined when the customer's rule forbids it; `warning` says what stands against it.
 */
const savePlan = (req, p, write) => inTurn(`plans${req.user.orgId}`, async () => {
  const bus = p.bus_id && (await get('SELECT vendor_id, default_driver_id FROM buses WHERE id = ?', p.bus_id));
  const warning = await planClash({ ...p, vendor_id: null, default_driver_id: null, ...bus, org_id: req.user.orgId });
  return { warning, made: warning && rulesOf(req.user.orgId).overlap.level === 'stop' ? undefined : await write() };
});
/** Adds a schedule that was checked (checkPlan), and writes it down. { made, warning }; no `made`: the warning is why not. */
async function addPlan(req, p) {
  const { made, warning } = await savePlan(req, p, () => get(`INSERT INTO trip_plans (org_id,branch_id,created_at,created_by,${COLUMNS.join(',')}) VALUES (?,?,?,?,${COLUMNS.map(() => '?').join(',')}) RETURNING id`, req.user.orgId, p.branch_id, Date.now(), req.user.id, ...COLUMNS.map((c) => p[c])));
  if (made) await note(req.user, p.branch_id, `Added the schedule ${p.name}, ${p.departure}${warning ? `. Warning: ${warning}` : ''}`, ['plan', made.id, p.name], ...(await parts(p)));
  return { made, warning };
}
/** A run of one day, for a granted trip request. Answers itself when it cannot; else { id, warning }, and it starts by itself. */
export async function planOnce(req, res, { name, route_id, direction, bus_id, driver_id, date: day, departure }) {
  const p = await checkPlan(req, res, { name, route_id, direction, bus_id, driver_id, days: '0123456', departure, from_date: day, until_date: day, skip_holidays: false, status: 'active' });
  if (!p) return null;
  const { made, warning } = await addPlan(req, p);
  if (!made) { res.status(409).json({ error: warning }); return null; }
  tick();
  return { id: made.id, warning };
}

plannerApi.post('/admin/plans', need('trips'), async (req, res) => {
  const f = planFields;
  const d = parse(z.object({ ...f, direction: f.direction.default('incoming'), bus_id: f.bus_id.default(null), driver_id: f.driver_id.default(null), from_date: f.from_date.default(null), until_date: f.until_date.default(null), skip_holidays: f.skip_holidays.default(true), status: f.status.default('active') }), req.body, res);
  const p = d && (await checkPlan(req, res, d));
  if (!p) return;
  const { made, warning } = await addPlan(req, p);
  if (!made) return res.status(409).json({ error: warning });
  await done(req, res, 201, { id: made.id, warning });
});
plannerApi.patch('/admin/plans/:id', need('trips'), async (req, res) => {
  const d = parse(z.object(planFields).partial(), req.body, res);
  if (!d) return;
  const cur = await ownPlan(req);
  if (!cur) return missing(res);
  const p = await checkPlan(req, res, { ...cur, ...d });
  if (!p) return;
  const write = async () => { await run(`UPDATE trip_plans SET branch_id = ?, ${COLUMNS.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, p.branch_id, ...COLUMNS.map((c) => p[c]), cur.id); return true; };
  // Another name or fewer days are never a reason to refuse one that did overlap before.
  const moves = p.status === 'active' && ['status', 'route_id', 'direction', 'bus_id', 'driver_id', 'departure', 'from_date', 'until_date'].some((k) => p[k] !== cur[k]) || [...p.days].some((x) => !cur.days.includes(x));
  const { made, warning } = moves ? await savePlan(req, p, write) : { made: await write(), warning: null };
  if (!made) return res.status(409).json({ error: warning });
  await run("DELETE FROM planned_runs WHERE plan_id = ? AND state = 'waiting'", cur.id); // made again below, as the plan is now
  const what = await diff(cur, p, { name: 'Name', departure: 'Leaves at', days: ['Days', 'hidden'], route_id: ['Route', 'routes'], bus_id: ['Vehicle', 'buses'], driver_id: ['Driver', 'users'], direction: 'Direction', from_date: 'First day', until_date: 'Last day', skip_holidays: ['Not on holidays', 'yes'], status: 'Status' });
  if (what) await note(req.user, p.branch_id, `Changed the schedule ${p.name}. ${what}${warning ? `. Warning: ${warning}` : ''}`, ['plan', cur.id, p.name], ...(await parts(p)));
  await done(req, res, 200, { ok: true, warning });
});
plannerApi.delete('/admin/plans/:id', need('trips'), async (req, res) => {
  const p = await ownPlan(req);
  if (!p) return missing(res);
  await run('DELETE FROM trip_plans WHERE id = ?', p.id);
  await note(req.user, p.branch_id, `Deleted the schedule ${p.name}`, ...(await parts(p)));
  await done(req, res);
});
/** What else the bus or driver of this one run does then: a sentence, or null. `look`: which of the two is new on it. */
async function runClash(r, look) {
  const gap = gapOf(r.org_id), now = Date.now();
  if (gap == null) return null;
  const plan = await get('SELECT route_id, direction FROM trip_plans WHERE id = ?', r.plan_id), end = r.start_at + lengthOf(r.org_id, plan.route_id, plan.direction);
  const others = (await planned(r.org_id, r.start_at - gap, end + gap)).filter((x) => x.runId !== r.id && !(x.planId === r.plan_id && x.from === r.start_at));
  const road = snapshot(r.org_id).filter((b) => b.trip && b.trip.startAt < end + gap && overAt(b, now) > r.start_at).map((b) => ({ busId: b.busId, driverId: b.driverId, from: b.trip.startAt, to: overAt(b, now), name: 'another trip' }));
  for (const [on, key, id, table] of [[look.bus, 'busId', r.bus_id, 'buses'], [look.driver, 'driverId', r.driver_id, 'users']]) {
    const x = on && id != null && [...road, ...others].find((o) => o[key] === id);
    if (x) return `${(await get(`SELECT name FROM ${table} WHERE id = ?`, id))?.name} has ${x.name === 'another trip' ? x.name : `“${x.name}”`} then, ${clock(x.from)} to about ${clock(x.to)}. Choose another one.`;
  }
  return null;
}
/** One day only: another bus or driver, or not at all. */
plannerApi.patch('/admin/runs/:id', need('trips'), async (req, res) => {
  const d = parse(z.object({ bus_id: id.nullable(), driver_id: id.nullable(), state: z.enum(['waiting', 'skipped']) }).partial(), req.body, res);
  if (!d) return;
  const r = await get('SELECT r.*, p.branch_id FROM planned_runs r JOIN trip_plans p ON p.id = r.plan_id WHERE r.id = ? AND r.org_id = ?', idOf(req.params.id), req.user.orgId);
  if (!r || !inScope(req.user, r.branch_id)) return missing(res);
  const why = await badChoice(req, d);
  if (why) return res.status(400).json({ error: why });
  const next = { ...r, ...d };
  const { changed, warning } = await inTurn(`plans${req.user.orgId}`, async () => {
    const warning = next.state === 'waiting' ? await runClash(next, { bus: next.bus_id !== r.bus_id || next.state !== r.state, driver: next.driver_id !== r.driver_id || next.state !== r.state }) : null;
    if (warning && rulesOf(req.user.orgId).overlap.level === 'stop') return { warning };
    return { warning, changed: await get("UPDATE planned_runs SET bus_id = ?, driver_id = ?, state = ?, note = '' WHERE id = ? AND state IN ('waiting','skipped') RETURNING id", next.bus_id, next.driver_id, next.state, r.id) };
  });
  if (!changed && warning) return res.status(409).json({ error: warning });
  if (!changed) return res.status(409).json({ error: 'This run has already started or was missed' });
  const p = await get('SELECT * FROM trip_plans WHERE id = ?', r.plan_id), what = await diff(r, d, { bus_id: ['Vehicle', 'buses'], driver_id: ['Driver', 'users'], state: 'Status' });
  if (what) await note(req.user, r.branch_id, `Changed ${p.name} on ${r.date} only. ${what}`, ['plan', p.id, p.name], ...(await parts({ ...p, bus_id: d.bus_id ?? r.bus_id, driver_id: d.driver_id ?? r.driver_id })));
  await done(req, res, 200, { ok: true, warning });
});

// ---------- holidays and shifts ----------
const few = { holidays: { date, name: z.string().trim().min(1).max(80) }, shifts: { starts: time, name: z.string().trim().min(1).max(60) } };
for (const [table, fields] of Object.entries(few)) {
  const [first] = Object.keys(fields);
  plannerApi.post(`/admin/${table}`, need('branch'), async (req, res) => {
    const d = parse(z.object({ ...fields, branch_id: id.nullable().optional() }), req.body, res);
    if (!d) return;
    const branch = await pickBranch(d.branch_id, req, res);
    if (branch === undefined) return;
    const made = await get(`INSERT INTO ${table} (org_id,branch_id,${first},name) VALUES (?,?,?,?) RETURNING id`, req.user.orgId, branch, d[first], d.name);
    await done(req, res, 201, { id: made.id });
  });
  plannerApi.delete(`/admin/${table}/:id`, need('branch'), async (req, res) => {
    const x = await get(`SELECT * FROM ${table} WHERE id = ? AND org_id = ?`, idOf(req.params.id), req.user.orgId);
    if (!x || !inScope(req.user, x.branch_id)) return missing(res);
    await run(`DELETE FROM ${table} WHERE id = ?`, x.id);
    await done(req, res);
  });
}
