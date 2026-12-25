// What the vehicles cost and how well they run: vendors, fuel, other costs, papers that end, and the reports about them.
import express from 'express';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { all, get, run, isDuplicate } from './db.js';
import { papers } from './rules.js';
import { requireAuth } from './auth.js';
import { dropFiles } from './media.js';
import { may, inScope, scopeSql } from './scope.js';
import { haversine } from './geo.js';
import { planRoute } from './eta.js';
import { cachedRoad, waypoints } from './roads.js';
import { parsePlan, busForDriver, reload, snapshot } from './tracking.js';
import { toOrg } from './realtime.js';
import { addAccount, EMAIL_TAKEN } from './api.js';
import { orgOf } from './orgs.js';
import { dateOf } from './schedule.js';
import { keepTrack } from './track.js';

export const fleetApi = express.Router();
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
const DAY = 86_400_000, ON_TIME_SEC = 120; // the same limit as in api.js and on the web
const money = z.number().int().min(0).max(100_000_000);
const sum = (list, of) => list.reduce((n, x) => n + Number(of(x) ?? 0), 0);
const changed = async (orgId) => { await reload(); toOrg(orgId, 'config:changed'); };

// ---------- trips that were driven ----------
/**
 * Kilometres of trips that are over: from the phone's own track, else the length of the way when the bus arrived.
 * Stored, because a track is deleted after 30 days. 0: not known. A phone that was offline gets an hour to send the rest.
 * The way itself is kept for good two days later: by then the slowest phone has sent everything.
 */
export async function fillKm(orgId = null) {
  const now = Date.now();
  const rows = await all(`SELECT d.id, d.plan, d.end_reason, d.km, d.ended_at, k.trip_id AS kept FROM dispatches d LEFT JOIN trip_track k ON k.trip_id = d.id
    WHERE d.ended_at > ? AND ((d.km IS NULL AND d.ended_at < ?) OR (k.trip_id IS NULL AND d.ended_at < ?))${orgId ? ' AND d.org_id = ?' : ''} ORDER BY d.id LIMIT 500`, now - 29 * DAY, now - 3_600_000, now - 2 * DAY, ...(orgId ? [orgId] : []));
  for (const d of rows) {
    const points = await all('SELECT lat, lng, ts FROM trip_path WHERE trip_id = ? ORDER BY ts', d.id);
    if (d.kept == null && d.ended_at < now - 2 * DAY) await keepTrack(d.id, points);
    if (d.km != null) continue;
    let meters = 0;
    for (let i = 1; i < points.length; i++) meters += haversine(points[i - 1], points[i]);
    if (points.length < 2 && d.end_reason === 'arrived') {
      const stops = parsePlan(d.plan)?.stops ?? [];
      if (stops.length > 1) meters = planRoute(stops, undefined, cachedRoad(waypoints(stops))).meters;
    }
    await run('UPDATE dispatches SET km = ? WHERE id = ?', Math.round(meters / 100) / 10, d.id);
  }
}

/** Finished trips that left in this time and really drove. `delay`: seconds late at the last stop, or null. */
async function driven(orgId, from, to, [scope = '', ...args] = []) {
  const rows = await all(`SELECT x.*, (SELECT s.delay_sec FROM stop_log s WHERE s.org_id = x.org_id AND s.bus_id = x.bus_id AND s.started = x.log ORDER BY s.seq DESC LIMIT 1) AS delay
    FROM (SELECT d.id, d.org_id, d.branch_id, d.bus_id, d.driver_id, d.route_id, d.start_at, d.ended_at, d.end_reason, d.km, d.walk_on, d.got_off, d.trip_type,
        b.name AS bus_name, b.vendor_id, r.name AS route_name, r.bill, u.name AS driver_name,
        (SELECT MAX(t.started) FROM trip_log t WHERE t.org_id = d.org_id AND t.bus_id = d.bus_id AND t.started >= d.created_at AND t.started <= d.ended_at) AS log,
        (SELECT COUNT(*) FROM trip_seats s WHERE s.trip_id = d.id AND s.state = 'boarded') AS boarded
      FROM dispatches d JOIN buses b ON b.id = d.bus_id LEFT JOIN routes r ON r.id = d.route_id LEFT JOIN users u ON u.id = d.driver_id
      WHERE d.org_id = ? AND d.start_at >= ? AND d.start_at < ? AND d.ended_at IS NOT NULL${scope}) x WHERE x.log IS NOT NULL ORDER BY x.start_at DESC`, orgId, from, to, ...args);
  return rows.map((t) => ({ ...t, riders: Number(t.boarded) + t.walk_on + t.got_off }));
}
const asMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Choose a month').default(() => dateOf(Date.now()).slice(0, 7));
const monthRange = (m) => { const [y, n] = m.split('-').map(Number); return [new Date(y, n - 1, 1).getTime(), new Date(y, n, 1).getTime()]; };
/** The branch from the question, or all that this person works in, as SQL. Answers the request when it is not theirs. */
async function scopeOf(req, res, branch, column) {
  if (!branch) return scopeSql(req.user, column);
  if (inScope(req.user, branch) && (await get('SELECT 1 AS x FROM branches WHERE id = ? AND org_id = ?', branch, req.user.orgId))) return [` AND ${column} = ?`, branch];
  res.status(404).json({ error: 'No such branch' });
  return null;
}
const branchId = z.coerce.number().int().positive().optional();

// ---------- vendors ----------
const vendorFields = { name: z.string().trim().min(2).max(80), phone: z.string().trim().regex(/^(\+?[\d -]{6,20})?$/, 'Enter a valid phone number'), target: z.number().int().min(1).max(100), penalty: money, rate: money };
const vendorView = (v) => ({ id: v.id, name: v.name, phone: v.phone, target: v.target, penalty: v.penalty, rate: v.rate });
const sameName = (e, res) => { if (!isDuplicate(e)) throw e; res.status(409).json({ error: 'Another vendor has this name' }); };

/** How a vendor did in one month. The penalty is an estimate: so much for each whole point below the target. */
export function score(v, trips, broken, missed) {
  const measured = trips.filter((t) => t.delay != null), onTime = measured.filter((t) => t.delay <= ON_TIME_SEC).length;
  const percent = measured.length ? Math.round((1000 * onTime) / measured.length) / 10 : null;
  const penalty = percent == null ? 0 : Math.max(0, Math.ceil(v.target - percent)) * v.penalty;
  return {
    trips: trips.length, measured: measured.length, percent, broken, missed, penalty, bill: Math.max(0, trips.length * v.rate - penalty),
    delaySec: measured.length ? Math.round(sum(measured, (t) => Math.max(0, t.delay)) / measured.length) : null,
  };
}
const tripView = (t) => ({ id: t.id, startAt: t.start_at, route: t.route_name, bus: t.bus_name, driver: t.driver_name, delay: t.delay, km: t.km });
async function scorecards(orgId, vendors, month, scope, busScope, only = null) {
  const [from, to] = monthRange(month);
  const [trips, broken, missed, buses] = await Promise.all([
    driven(orgId, from, to, only ? [' AND b.vendor_id = ?', only] : scope),
    all("SELECT DISTINCT e.trip_id, e.bus_id FROM trip_events e WHERE e.org_id = ? AND e.ts >= ? AND e.ts < ? AND e.type = 'status' AND e.value = 'broken'", orgId, from, to),
    all("SELECT bus_id FROM planned_runs WHERE org_id = ? AND start_at >= ? AND start_at < ? AND state = 'missed'", orgId, from, to),
    all(`SELECT b.id, b.vendor_id FROM buses b WHERE b.org_id = ? AND b.vendor_id IS NOT NULL${busScope[0]}`, orgId, ...busScope.slice(1)),
  ]);
  return vendors.map((v) => {
    const mine = new Set(buses.filter((b) => b.vendor_id === v.id).map((b) => b.id)), own = trips.filter((t) => t.vendor_id === v.id), count = (list) => list.filter((x) => mine.has(x.bus_id)).length;
    return { ...vendorView(v), penaltyPer: v.penalty, buses: mine.size, ...score(v, own, count(broken), count(missed)), list: own.slice(0, 300).map(tripView) };
  });
}

fleetApi.get('/admin/vendors', need('buses'), async (req, res) => res.json((await all('SELECT * FROM vendors WHERE org_id = ? ORDER BY name', req.user.orgId)).map(vendorView)));
fleetApi.post('/admin/vendors', need('company'), async (req, res) => {
  const f = vendorFields, d = parse(z.object({ ...f, phone: f.phone.default(''), target: f.target.default(95), penalty: f.penalty.default(0), rate: f.rate.default(0) }), req.body, res);
  if (!d) return;
  const made = await get('INSERT INTO vendors (org_id,name,phone,target,penalty,rate,created_at) VALUES (?,?,?,?,?,?,?) RETURNING id', req.user.orgId, d.name, d.phone, d.target, d.penalty, d.rate, Date.now()).catch((e) => sameName(e, res));
  if (made) { toOrg(req.user.orgId, 'config:changed'); res.status(201).json({ id: made.id }); }
});
const ownVendor = (req) => get('SELECT * FROM vendors WHERE id = ? AND org_id = ?', idOf(req.params.id), req.user.orgId);
fleetApi.patch('/admin/vendors/:id', need('company'), async (req, res) => {
  const d = parse(z.object(vendorFields).partial(), req.body, res);
  if (!d) return;
  const cur = await ownVendor(req);
  if (!cur) return missing(res);
  const n = { ...cur, ...d };
  try { await run('UPDATE vendors SET name = ?, phone = ?, target = ?, penalty = ?, rate = ? WHERE id = ?', n.name, n.phone, n.target, n.penalty, n.rate, cur.id); } catch (e) { return sameName(e, res); }
  toOrg(req.user.orgId, 'config:changed');
  res.json({ ok: true });
});
fleetApi.delete('/admin/vendors/:id', need('company'), async (req, res) => {
  const v = await ownVendor(req);
  if (!v) return missing(res);
  const { n } = await get('SELECT (SELECT COUNT(*) FROM buses WHERE vendor_id = ? AND off_at IS NULL) + (SELECT COUNT(*) FROM users WHERE vendor_id = ?) AS n', v.id, v.id);
  if (Number(n) > 0) return res.status(409).json({ error: 'This vendor still has vehicles, drivers or logins here. Move or delete them first.' });
  await run('DELETE FROM vendors WHERE id = ?', v.id);
  toOrg(req.user.orgId, 'config:changed');
  res.status(204).end();
});

/** What only the office knows about its vehicles. Not in the live messages: riders get those. */
fleetApi.get('/admin/fleet', need('view'), async (req, res) => {
  const [scope, ...args] = scopeSql(req.user, 'b.branch_id');
  const rows = await all(`SELECT b.id, b.vendor_id, v.name AS vendor_name, b.km_per_l, b.service_due, b.blocked FROM buses b LEFT JOIN vendors v ON v.id = b.vendor_id WHERE b.org_id = ? AND b.guest = FALSE AND b.off_at IS NULL${scope}`, req.user.orgId, ...args);
  res.json(rows.map((b) => ({ id: b.id, vendorId: b.vendor_id ?? null, vendor: b.vendor_name ?? null, kmPerL: b.km_per_l ?? null, serviceDue: b.service_due ?? null, blocked: !!b.blocked })));
});

// ---------- reports ----------
const monthQuery = z.object({ month: asMonth, branch: branchId });
fleetApi.get('/admin/reports/vendors', need('buses'), async (req, res) => {
  const d = parse(monthQuery, req.query, res), scope = d && (await scopeOf(req, res, d.branch, 'd.branch_id')), buses = scope && (await scopeOf(req, res, d.branch, 'b.branch_id'));
  if (!buses) return;
  const vendors = await all('SELECT * FROM vendors WHERE org_id = ? ORDER BY name', req.user.orgId);
  res.json({ month: d.month, vendors: await scorecards(req.user.orgId, vendors, d.month, scope, buses) });
});

const REVIEW = 0.15, WATCH = 0.05; // more than expected
/** Fuel that was filled against the way that was driven. A full tank at the end of the time looks like too much, so it only asks for a look. */
export function fuelCheck({ km, litres, kmPerL }) {
  if (!litres) return { check: 'none', expected: null, over: null };
  if (!kmPerL) return { check: 'unset', expected: null, over: null };
  if (!km) return { check: 'nokm', expected: null, over: null };
  const expected = km / kmPerL, over = litres / expected - 1;
  return { check: over > REVIEW ? 'review' : over > WATCH ? 'watch' : 'ok', expected, over };
}
fleetApi.get('/admin/reports/fuel', need('buses'), async (req, res) => {
  const d = parse(z.object({ days: z.coerce.number().int().min(1).max(92).default(7), branch: branchId }), req.query, res), scope = d && (await scopeOf(req, res, d.branch, 'b.branch_id'));
  if (!scope) return;
  const org = req.user.orgId, from = Date.now() - d.days * DAY, [where, ...args] = scope;
  await fillKm(org);
  const [buses, trips, logs] = await Promise.all([
    all(`SELECT b.id, b.name, b.km_per_l FROM buses b WHERE b.org_id = ? AND b.guest = FALSE AND b.off_at IS NULL${where} ORDER BY b.id`, org, ...args),
    all('SELECT bus_id, SUM(km) AS km FROM dispatches WHERE org_id = ? AND ended_at >= ? GROUP BY bus_id', org, from),
    all(`SELECT f.*, b.name AS bus_name, u.name AS by_name FROM fuel_logs f JOIN buses b ON b.id = f.bus_id LEFT JOIN users u ON u.id = f.created_by WHERE f.org_id = ? AND f.at >= ?${where} ORDER BY f.at DESC, f.id DESC`, org, from, ...args),
  ]);
  res.json({
    buses: buses.map((b) => {
      const own = logs.filter((l) => l.bus_id === b.id), km = Number(trips.find((t) => t.bus_id === b.id)?.km ?? 0), litres = sum(own, (l) => l.litres);
      return { id: b.id, name: b.name, km, litres, cost: sum(own, (l) => l.cost), kmPerL: b.km_per_l ?? null, ...fuelCheck({ km, litres, kmPerL: b.km_per_l }) };
    }),
    logs: logs.map((l) => ({ id: l.id, at: l.at, busId: l.bus_id, bus: l.bus_name, litres: l.litres, cost: l.cost, odometer: l.odometer, by: l.by_name, file: l.file_id ?? null })),
  });
});

/**
 * What each trip cost. A toll that was written for a trip is of that trip; the rest of a vehicle is split over its trips by distance, or equally
 * when a distance is not known. Fuel is always split: one tank lasts for more than the trip on which it was bought. Pure, so it can be tested.
 * `spent`: [{ bus_id, trip_id, kind, amount }]. Returns { cost: Map(trip id -> BDT), kinds, loose: cost of vehicles without a trip }.
 */
export function share(trips, spent, rates = new Map()) {
  const cost = new Map(trips.map((t) => [t.id, 0])), kinds = {};
  let loose = 0;
  const pool = new Map();
  for (const s of spent) {
    kinds[s.kind] = (kinds[s.kind] ?? 0) + s.amount;
    if (s.kind !== 'fuel' && cost.has(s.trip_id)) cost.set(s.trip_id, cost.get(s.trip_id) + s.amount);
    else pool.set(s.bus_id, (pool.get(s.bus_id) ?? 0) + s.amount);
  }
  for (const [bus, amount] of pool) {
    const own = trips.filter((t) => t.bus_id === bus), byKm = own.every((t) => t.km > 0), all_ = byKm ? sum(own, (t) => t.km) : own.length;
    if (!own.length) loose += amount;
    for (const t of own) cost.set(t.id, cost.get(t.id) + (amount * (byKm ? t.km : 1)) / all_);
  }
  for (const t of trips) {
    const rent = rates.get(t.vendor_id) ?? 0;
    if (rent) { kinds.rent = (kinds.rent ?? 0) + rent; cost.set(t.id, cost.get(t.id) + rent); }
  }
  return { cost, kinds, loose };
}
fleetApi.get('/admin/reports/cost', need('buses'), async (req, res) => {
  const d = parse(monthQuery, req.query, res), scope = d && (await scopeOf(req, res, d.branch, 'd.branch_id')), busScope = scope && (await scopeOf(req, res, d.branch, 'b.branch_id'));
  if (!busScope) return;
  const org = req.user.orgId, [from, to] = monthRange(d.month), [where, ...args] = busScope;
  await fillKm(org);
  const [trips, fuel, costs, vendors] = await Promise.all([
    driven(org, from, to, scope),
    all(`SELECT f.bus_id, f.cost AS amount FROM fuel_logs f JOIN buses b ON b.id = f.bus_id WHERE f.org_id = ? AND f.at >= ? AND f.at < ?${where}`, org, from, to, ...args),
    all(`SELECT c.*, b.name AS bus_name, u.name AS by_name FROM trip_costs c JOIN buses b ON b.id = c.bus_id LEFT JOIN users u ON u.id = c.created_by WHERE c.org_id = ? AND c.at >= ? AND c.at < ?${where} ORDER BY c.at DESC, c.id DESC`, org, from, to, ...args),
    all('SELECT id, rate FROM vendors WHERE org_id = ?', org),
  ]);
  const { cost, kinds, loose } = share(trips, [...fuel.map((f) => ({ ...f, kind: 'fuel' })), ...costs], new Map(vendors.map((v) => [v.id, v.rate])));
  const groups = Map.groupBy(trips, (t) => t.route_id ?? 0);
  const total = Math.round(sum(Object.values(kinds), (v) => v)), km = sum(trips, (t) => t.km), riders = sum(trips, (t) => t.riders);
  res.json({
    month: d.month, trips: trips.length, total, km: Math.round(km), riders, kinds, loose: Math.round(loose),
    routes: [...groups].map(([id, list]) => ({ id: id || null, name: list[0].route_name ?? null, trips: list.length, cost: Math.round(sum(list, (t) => cost.get(t.id))), bill: list[0].bill ?? null })).sort((a, b) => b.trips - a.trips),
    costs: costs.map((c) => ({ id: c.id, at: c.at, bus: c.bus_name, kind: c.kind, amount: c.amount, note: c.note, by: c.by_name ?? null, file: c.file_id ?? null })),
  });
});
fleetApi.put('/admin/routes/:id/bill', need('buses'), async (req, res) => {
  const d = parse(z.object({ bill: money.nullable() }), req.body, res);
  if (!d) return;
  const r = await get('SELECT id, branch_id FROM routes WHERE id = ? AND org_id = ?', idOf(req.params.id), req.user.orgId);
  if (!r || !inScope(req.user, r.branch_id)) return missing(res);
  await run('UPDATE routes SET bill = ? WHERE id = ?', d.bill, r.id);
  res.json({ ok: true });
});

// ---------- writing down fuel and costs ----------
const past = z.number().int().min(0).refine((t) => t <= Date.now() + DAY, 'This day is still to come').optional();
const fuelFields = { litres: z.number().positive().max(2000), cost: money, odometer: z.number().int().min(0).max(10_000_000).nullable().default(null), at: past };
// For one trip: it must be a trip of this vehicle, and it counts on the day of the trip.
const tripId = z.number().int().positive().optional();
const ownTrip = (req, d) => (d.trip_id ? get('SELECT id, ended_at FROM dispatches WHERE id = ? AND bus_id = ? AND org_id = ?', d.trip_id, d.bus_id, req.user.orgId) : { id: null });
/** `trip`: it is for a trip, and then the vehicle may also be one from outside. */
const ownBus = async (req, id, trip) => { const b = await get(`SELECT id, branch_id FROM buses WHERE id = ? AND org_id = ?${trip ? '' : ' AND guest = FALSE'}`, id, req.user.orgId); return b && inScope(req.user, b.branch_id) ? b : null; };
const saveFuel = (req, bus, d, trip) => get('INSERT INTO fuel_logs (org_id,bus_id,trip_id,litres,cost,odometer,at,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?) RETURNING id', req.user.orgId, bus, trip?.id ?? null, d.litres, d.cost, d.odometer, d.at ?? trip?.ended_at ?? Date.now(), req.user.id, Date.now());
const busId = z.number().int().positive();
fleetApi.post('/admin/fuel', need('buses'), async (req, res) => {
  const d = parse(z.object({ bus_id: busId, trip_id: tripId, ...fuelFields }), req.body, res);
  if (!d) return;
  if (!(await ownBus(req, d.bus_id, d.trip_id))) return res.status(400).json({ error: 'No such bus' });
  const trip = await ownTrip(req, d);
  if (!trip) return res.status(400).json({ error: 'No such trip of this bus' });
  res.status(201).json(await saveFuel(req, d.bus_id, d, trip));
});
fleetApi.post('/driver/fuel', requireAuth(['driver']), rateLimit({ windowMs: 60_000, limit: 10, keyGenerator: (r) => String(r.user.id) }), async (req, res) => {
  const d = parse(z.object(fuelFields).omit({ at: true }), req.body, res); // a driver writes it down at the pump
  if (!d) return;
  const bus = busForDriver(req.user.id);
  if (!bus || bus.org_id !== req.user.orgId) return res.status(409).json({ error: 'Choose your ride first' });
  res.status(201).json(await saveFuel(req, bus.id, d));
});
fleetApi.post('/admin/costs', need('buses'), async (req, res) => {
  const d = parse(z.object({ bus_id: busId, trip_id: tripId, kind: z.enum(['allowance', 'toll', 'case', 'maintenance', 'other']), amount: money.min(1), note: z.string().trim().max(200).default(''), at: past }), req.body, res);
  if (!d) return;
  if (!(await ownBus(req, d.bus_id, d.trip_id))) return res.status(400).json({ error: 'No such bus' });
  const trip = await ownTrip(req, d);
  if (!trip) return res.status(400).json({ error: 'No such trip of this bus' });
  res.status(201).json(await get('INSERT INTO trip_costs (org_id,bus_id,trip_id,kind,amount,note,at,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?) RETURNING id', req.user.orgId, d.bus_id, trip.id, d.kind, d.amount, d.note, d.at ?? trip.ended_at ?? Date.now(), req.user.id, Date.now()));
});
for (const [path, table] of [['fuel', 'fuel_logs'], ['costs', 'trip_costs']]) {
  fleetApi.delete(`/admin/${path}/:id`, need('buses'), async (req, res) => {
    const x = await get(`SELECT x.id, x.file_id, b.branch_id FROM ${table} x JOIN buses b ON b.id = x.bus_id WHERE x.id = ? AND x.org_id = ?`, idOf(req.params.id), req.user.orgId);
    if (!x || !inScope(req.user, x.branch_id)) return missing(res);
    await run(`DELETE FROM ${table} WHERE id = ?`, x.id);
    await dropFiles([x.file_id]);
    res.status(204).end();
  });
}

// ---------- what ends: papers, access and services ----------
fleetApi.get('/admin/compliance', need('buses'), async (req, res) => {
  const org = req.user.orgId, [scope, ...args] = scopeSql(req.user, 'branch_id');
  const [buses, people, busPapers, personPapers] = await Promise.all([
    all(`SELECT id, name, branch_id, blocked, service_due FROM buses WHERE org_id = ? AND guest = FALSE AND off_at IS NULL${scope}`, org, ...args),
    all(`SELECT id, name, branch_id, phone, access_until, driver_type FROM users WHERE org_id = ? AND role = 'driver' AND guest = FALSE${scope}`, org, ...args),
    papers('bus_paper', 'bus_id', org), papers('person_paper', 'user_id', org),
  ]);
  const item = (kind, key, title, x, until) => ({ key, kind, title, id: x.id, name: x.name, branchId: x.branch_id ?? null, until, ...(kind === 'person' || kind === 'access' ? { phone: x.phone } : { blocked: !!x.blocked }) });
  const of = (list, rows, kind) => rows.flatMap((f) => { const x = list.find((y) => y.id === f.owner); return x ? [item(kind, `f${f.id}`, f.title, x, f.until_at)] : []; });
  res.json([
    ...of(buses, busPapers, 'bus'), ...of(people, personPapers, 'person'),
    ...buses.filter((b) => b.service_due != null).map((b) => item('service', `s${b.id}`, 'Service', b, b.service_due)),
    ...people.filter((p) => p.access_until != null).map((p) => item('access', `a${p.id}`, 'Driver access', p, p.access_until)),
  ].sort((a, b) => a.until - b.until));
});

// ---------- the vendor's own page ----------
const asVendor = (req, res, next) => login(req, res, () => (req.user.level === 'vendor' && req.user.vendorId ? next() : res.status(403).json({ error: 'Only for vendors' })));
fleetApi.get('/vendor', asVendor, async (req, res) => {
  const { orgId: org, vendorId: me } = req.user, now = Date.now();
  const v = await get('SELECT * FROM vendors WHERE id = ? AND org_id = ?', me, org);
  if (!v) return missing(res);
  const [buses, drivers, licences, [card]] = await Promise.all([
    all('SELECT b.id, b.name, b.plate, b.status, b.service_due, b.blocked, b.default_driver_id, r.name AS usual_route FROM buses b LEFT JOIN routes r ON r.id = b.default_route_id WHERE b.org_id = ? AND b.vendor_id = ? AND b.off_at IS NULL ORDER BY b.id', org, me),
    all("SELECT id, name, phone, status, access_until FROM users WHERE org_id = ? AND vendor_id = ? AND role = 'driver' ORDER BY name", org, me),
    papers('person_paper', 'user_id', org),
    scorecards(org, [v], dateOf(now).slice(0, 7), [''], [''], me),
  ]);
  const live = new Map(snapshot(org).map((b) => [b.busId, b]));
  const plans = await all("SELECT p.name, p.bus_id, p.departure FROM trip_plans p JOIN buses b ON b.id = p.bus_id WHERE p.org_id = ? AND b.vendor_id = ? AND p.status = 'active' ORDER BY p.departure", org, me);
  const { list, ...figures } = card;
  res.json({
    org: orgOf(org).name, vendor: figures, trips: list,
    buses: buses.map((b) => { const x = live.get(b.id); return { id: b.id, name: b.name, plate: b.plate, broken: b.status === 'broken', blocked: !!b.blocked, serviceDue: b.service_due ?? null, driverId: b.default_driver_id ?? null, route: b.usual_route ?? null, plans: plans.filter((p) => p.bus_id === b.id).map((p) => `${p.name} ${p.departure}`), trip: x?.trip ? { driver: x.trip.driverName, online: x.online, waiting: x.waiting, delaySec: x.delaySec } : null }; }),
    drivers: drivers.map((d) => ({ id: d.id, name: d.name, phone: d.phone, status: d.status, until: d.access_until ?? null, licence: licences.filter((f) => f.owner === d.id && /licen[cs]e/i.test(f.title)).map((f) => f.until_at)[0] ?? null })),
  });
});
// The vendor writes the driver down; the office still lets them in, like everybody else.
fleetApi.post('/vendor/drivers', asVendor, rateLimit({ windowMs: 15 * 60_000, limit: 20, keyGenerator: (r) => String(r.user.id) }), async (req, res) => {
  const d = parse(z.object({ name: z.string().trim().min(2).max(80), phone: z.string().trim().regex(/^\+?[\d -]{6,20}$/, 'Enter a valid phone number'), email: z.string().trim().toLowerCase().email().max(120), password: z.string().min(8).max(100) }), req.body, res);
  if (!d) return;
  const { orgId: org, vendorId: me } = req.user;
  const home = await get('SELECT branch_id FROM buses WHERE org_id = ? AND vendor_id = ? GROUP BY branch_id ORDER BY COUNT(*) DESC LIMIT 1', org, me);
  const id = await addAccount(org, d, 'driver', home?.branch_id ?? null);
  if (id == null) return res.status(409).json({ error: EMAIL_TAKEN });
  await run("UPDATE users SET status = 'pending', phone = ?, vendor_id = ?, driver_type = 'contract' WHERE id = ?", d.phone, me, id);
  await changed(org);
  res.status(201).json({ id });
});
fleetApi.put('/vendor/buses/:id/driver', asVendor, async (req, res) => {
  const d = parse(z.object({ driver_id: z.number().int().positive().nullable() }), req.body, res);
  if (!d) return;
  const { orgId: org, vendorId: me } = req.user;
  const bus = await get('SELECT id FROM buses WHERE id = ? AND org_id = ? AND vendor_id = ? AND off_at IS NULL', idOf(req.params.id), org, me);
  if (!bus) return missing(res);
  if (d.driver_id && !(await get("SELECT 1 AS x FROM users WHERE id = ? AND org_id = ? AND vendor_id = ? AND role = 'driver' AND status = 'active'", d.driver_id, org, me))) return res.status(400).json({ error: 'No such driver' });
  await run('UPDATE buses SET default_driver_id = ? WHERE id = ?', d.driver_id, bus.id);
  // Runs that are already planned and still open follow, unless the plan names a driver itself.
  await run("UPDATE planned_runs SET driver_id = ? WHERE bus_id = ? AND state = 'waiting' AND plan_id IN (SELECT id FROM trip_plans WHERE driver_id IS NULL AND org_id = ?)", d.driver_id, bus.id, org);
  await changed(org);
  res.json({ ok: true });
});
