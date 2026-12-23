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
import { activeTrip } from './tracking.js';
import { toOrg, dropUser } from './realtime.js';
import { startTrip } from './api.js';
import { note, diff } from './activity.js';

const HOUR = 3_600_000;
export const AHEAD_MS = 12 * HOUR;
const OPEN_MS = 30 * 60_000;  // the trip starts this long before it leaves, so the driver finds it in time
const LATE_MS = HOUR;         // after that a run that never started is missed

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

// ---------- days ----------
/** 'YYYY-MM-DD' in the server's time zone, which is that of the customers (TZ in .env). */
export const dateOf = (ms) => { const d = new Date(ms), two = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
const startOf = (date, time) => new Date(`${date}T${time}:00`).getTime();
/** Does this plan drive on this day? */
export function fits(plan, date, holidays) {
  if (plan.status !== 'active' || !plan.days.includes(String(new Date(`${date}T12:00:00`).getDay()))) return false;
  if ((plan.from_date && date < plan.from_date) || (plan.until_date && date > plan.until_date)) return false;
  return !(plan.skip_holidays && holidays.some((h) => h.org_id === plan.org_id && h.date === date && (h.branch_id == null || h.branch_id === plan.branch_id)));
}
/** When it leaves next after `now`, within two weeks; else null. */
export function nextRun(plan, holidays, now = Date.now()) {
  const day = new Date(now);
  for (let i = 0; i < 15; i++, day.setDate(day.getDate() + 1)) {
    const date = dateOf(day), at = startOf(date, plan.departure);
    if (at > now && fits(plan, date, holidays)) return at;
  }
  return null;
}

// ---------- the clock ----------
const officeOf = (orgId) => ({ user: { id: null, name: 'Schedule', orgId, role: 'admin', level: 'company' } });
const inService = (orgId) => { const o = orgOf(orgId); return !!o && o.status === 'active' && billingOf(o).state !== 'expired'; };

async function makeRuns(now, told) {
  const [plans, holidays, waiting] = await Promise.all([
    all("SELECT p.*, b.vendor_id, b.default_driver_id FROM trip_plans p LEFT JOIN buses b ON b.id = p.bus_id WHERE p.status = 'active'"),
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
    for (const date of new Set([dateOf(now), dateOf(now + AHEAD_MS)])) {
      const at = startOf(date, p.departure);
      if (at <= now || at > now + AHEAD_MS || !fits(p, date, holidays)) continue;
      // A vendor's vehicle comes with the driver that the vendor chose.
      const made = await get('INSERT INTO planned_runs (org_id,plan_id,date,start_at,bus_id,driver_id) VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING id',
        p.org_id, p.id, date, at, p.bus_id, p.driver_id ?? (p.vendor_id ? p.default_driver_id : null));
      if (made) told.add(p.org_id);
    }
  }
}

const NO_DRIVER = 'Choose a driver', NO_BUS = 'Choose a bus';
async function startRuns(now, told) {
  const due = await all("SELECT r.*, p.route_id, p.direction FROM planned_runs r JOIN trip_plans p ON p.id = r.plan_id WHERE r.state = 'waiting' AND r.start_at <= ? ORDER BY r.start_at", now + OPEN_MS);
  for (const r of due) {
    const set = async (state, trip, note) => {
      if (state === r.state && note === r.note) return;
      await run('UPDATE planned_runs SET state = ?, trip_id = ?, note = ? WHERE id = ?', state, trip, note, r.id);
      told.add(r.org_id);
    };
    // The driver may have begun without waiting. Then this run is on the road already.
    const now_ = r.bus_id && activeTrip(r.bus_id);
    if (now_ && now_.route_id === r.route_id && now_.direction === r.direction && Math.abs(now_.start_at - r.start_at) < LATE_MS) { await set('started', now_.id, ''); continue; }
    if (now > r.start_at + LATE_MS) { await set('missed', null, r.note || 'It did not start in time'); continue; }
    if (!inService(r.org_id)) continue;
    if (!r.bus_id || !r.driver_id) { await set('waiting', null, r.bus_id ? NO_DRIVER : NO_BUS); continue; }
    const out = await startTrip(officeOf(r.org_id), { route_id: r.route_id, bus_id: r.bus_id, driver_id: r.driver_id, direction: r.direction, start_at: r.start_at, audience: 'all', note: '' });
    if (out.error) await set('waiting', null, out.error); else await set('started', out.id, '');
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
    try { await makeRuns(now, told); await startRuns(now, told); await endAccess(now); } catch (e) { console.error('[planner]', e.message); }
    for (const org of told) toOrg(org, 'config:changed');
  });
  return turn;
}
export function startPlanner() {
  tick();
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
  for (const [value, sql, why] of [[bus, 'SELECT branch_id FROM buses WHERE id = ? AND org_id = ? AND guest = FALSE', 'No such bus'], [driver, "SELECT branch_id FROM users WHERE id = ? AND org_id = ? AND role = 'driver' AND guest = FALSE", 'No such driver']]) {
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
const KEEP_DAYS = 2;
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
  res.json({
    plans: plans.map((p) => ({ id: p.id, branchId: p.branch_id ?? null, name: p.name, routeId: p.route_id, direction: p.direction, busId: p.bus_id, driverId: p.driver_id, days: p.days, departure: p.departure, from: p.from_date, until: p.until_date, skipHolidays: !!p.skip_holidays, status: p.status, next: nextRun(p, holidays, now) })),
    runs: runs.map((r) => ({ id: r.id, planId: r.plan_id, name: r.name, branchId: r.branch_id ?? null, routeId: r.route_id, direction: r.direction, date: r.date, startAt: r.start_at, busId: r.bus_id, driverId: r.driver_id, state: r.state, tripId: r.trip_id, note: r.note })),
    holidays: holidays.filter(near).map((h) => ({ id: h.id, branchId: h.branch_id ?? null, date: h.date, name: h.name })),
    shifts: shifts.filter(near).map((s) => ({ id: s.id, branchId: s.branch_id ?? null, name: s.name, starts: s.starts })),
  });
});
const done = async (req, res, status = 200, data = { ok: true }) => { await tick(); toOrg(req.user.orgId, 'config:changed'); res.status(status).json(data); };

plannerApi.post('/admin/plans', need('trips'), async (req, res) => {
  const f = planFields;
  const d = parse(z.object({ ...f, direction: f.direction.default('incoming'), bus_id: f.bus_id.default(null), driver_id: f.driver_id.default(null), from_date: f.from_date.default(null), until_date: f.until_date.default(null), skip_holidays: f.skip_holidays.default(true), status: f.status.default('active') }), req.body, res);
  const p = d && (await checkPlan(req, res, d));
  if (!p) return;
  const made = await get(`INSERT INTO trip_plans (org_id,branch_id,created_at,${COLUMNS.join(',')}) VALUES (?,?,?,${COLUMNS.map(() => '?').join(',')}) RETURNING id`, req.user.orgId, p.branch_id, Date.now(), ...COLUMNS.map((c) => p[c]));
  await note(req.user, p.branch_id, `Added the schedule ${p.name}, ${p.departure}`, ['plan', made.id, p.name], ...(await parts(p)));
  await done(req, res, 201, { id: made.id });
});
plannerApi.patch('/admin/plans/:id', need('trips'), async (req, res) => {
  const d = parse(z.object(planFields).partial(), req.body, res);
  if (!d) return;
  const cur = await ownPlan(req);
  if (!cur) return missing(res);
  const p = await checkPlan(req, res, { ...cur, ...d });
  if (!p) return;
  await run(`UPDATE trip_plans SET branch_id = ?, ${COLUMNS.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, p.branch_id, ...COLUMNS.map((c) => p[c]), cur.id);
  await run("DELETE FROM planned_runs WHERE plan_id = ? AND state = 'waiting'", cur.id); // made again below, as the plan is now
  const what = await diff(cur, p, { name: 'Name', departure: 'Leaves at', days: ['Days', 'hidden'], route_id: ['Route', 'routes'], bus_id: ['Vehicle', 'buses'], driver_id: ['Driver', 'users'], direction: 'Direction', from_date: 'First day', until_date: 'Last day', skip_holidays: ['Not on holidays', 'yes'], status: 'Status' });
  if (what) await note(req.user, p.branch_id, `Changed the schedule ${p.name}. ${what}`, ['plan', cur.id, p.name], ...(await parts(p)));
  await done(req, res);
});
plannerApi.delete('/admin/plans/:id', need('trips'), async (req, res) => {
  const p = await ownPlan(req);
  if (!p) return missing(res);
  await run('DELETE FROM trip_plans WHERE id = ?', p.id);
  await note(req.user, p.branch_id, `Deleted the schedule ${p.name}`, ...(await parts(p)));
  await done(req, res);
});
/** One day only: another bus or driver, or not at all. */
plannerApi.patch('/admin/runs/:id', need('trips'), async (req, res) => {
  const d = parse(z.object({ bus_id: id.nullable(), driver_id: id.nullable(), state: z.enum(['waiting', 'skipped']) }).partial(), req.body, res);
  if (!d) return;
  const r = await get('SELECT r.*, p.branch_id FROM planned_runs r JOIN trip_plans p ON p.id = r.plan_id WHERE r.id = ? AND r.org_id = ?', idOf(req.params.id), req.user.orgId);
  if (!r || !inScope(req.user, r.branch_id)) return missing(res);
  const why = await badChoice(req, d);
  if (why) return res.status(400).json({ error: why });
  const changed = await get("UPDATE planned_runs SET bus_id = ?, driver_id = ?, state = ?, note = '' WHERE id = ? AND state IN ('waiting','skipped') RETURNING id", d.bus_id === undefined ? r.bus_id : d.bus_id, d.driver_id === undefined ? r.driver_id : d.driver_id, d.state ?? r.state, r.id);
  if (!changed) return res.status(409).json({ error: 'This run has already started or was missed' });
  const p = await get('SELECT * FROM trip_plans WHERE id = ?', r.plan_id), what = await diff(r, d, { bus_id: ['Vehicle', 'buses'], driver_id: ['Driver', 'users'], state: 'Status' });
  if (what) await note(req.user, r.branch_id, `Changed ${p.name} on ${r.date} only. ${what}`, ['plan', p.id, p.name], ...(await parts({ ...p, bus_id: d.bus_id ?? r.bus_id, driver_id: d.driver_id ?? r.driver_id })));
  await done(req, res);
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
