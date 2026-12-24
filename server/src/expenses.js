// What a driver pays on the way: fuel, tolls, traffic cases, repairs. Each with a picture if they like.
// For a driver with an account (/driver/costs) and for one with a link (/guest/costs, instant.js). The office sees them in the reports of fleet.js.
import express from 'express';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { all, get, run } from './db.js';
import { requireAuth } from './auth.js';
import { orgOf } from './orgs.js';
import { parse, no, answer, inTurn } from './transport.js';
import { busForDriver, activeTrip, parsePlan } from './tracking.js';
import { may, inScope } from './scope.js';
import { rawPicture, addFile, dropFiles } from './media.js';
import { note } from './activity.js';
import { toOffice } from './realtime.js';
import { snapshot } from './tracking.js';

const DAY = 86_400_000;
const LATER = 7 * DAY;     // a trip of the last week can still get what was forgotten, and one's own entry can still be changed
const TWICE_MS = 120_000; // the same amount for the same thing again this soon is the same one, sent twice on a bad connection
const NAMES = { fuel: 'fuel', toll: 'a toll', case: 'a traffic case', maintenance: 'a repair', other: 'another cost' };
const taka = z.number().int().max(10_000_000);
// `trip`: which one it was for, when it is written down later; null: none, only the vehicle. `once`: a name for this entry, the same when it is sent again.
const where = { trip: z.number().int().positive().nullish(), once: z.string().regex(/^[\w-]{8,64}$/).optional() };
const entry = z.discriminatedUnion('kind', [
  z.object({ ...where, kind: z.literal('fuel'), amount: taka.min(0), litres: z.number().positive().max(2000), odometer: z.number().int().min(0).max(10_000_000).nullable().default(null) }),
  z.object({ ...where, kind: z.enum(['toll', 'case', 'maintenance', 'other']), amount: taka.min(1), note: z.string().trim().max(200).default('') }),
]);
// Fuel has a table of its own, because it is checked against the distance.
const TABLE = { fuel: 'fuel_logs', cost: 'trip_costs' };

/** The trips that this driver can write for: the one now, and those that ended in the last day. The latest first. */
function tripsOf(req, id = req.instant?.trip_id) {
  const since = Date.now() - LATER, late = !req.instant && ['d.start_at > ? AND (d.ended_at IS NULL OR d.ended_at > ?)', since - DAY, since]; // a driver with a link writes until the link ends
  const which = [['d.org_id = ? AND d.driver_id = ?', req.user.orgId, req.user.id], late, id && ['d.id = ?', id]].filter(Boolean);
  return all(`SELECT d.id, d.bus_id, d.start_at, d.ended_at, d.plan, r.name AS route_name, b.name AS bus_name FROM dispatches d JOIN buses b ON b.id = d.bus_id LEFT JOIN routes r ON r.id = d.route_id
    WHERE ${which.map(([sql]) => sql).join(' AND ')} ORDER BY d.start_at DESC, d.id DESC LIMIT ${id ? 1 : 8}`, ...which.flatMap(([, ...args]) => args));
}
/** The vehicle and trip that this driver pays for, or null. `trip`: the one they chose; undefined: the one now. */
async function paysFor(req, trip) {
  if (req.instant) return { busId: req.instant.bus_id, tripId: req.instant.trip_id };
  if (trip) { const [d] = await tripsOf(req, trip); return d ? { busId: d.bus_id, tripId: d.id, at: d.ended_at } : null; }
  const bus = busForDriver(req.user.id), now = bus && trip !== null && activeTrip(bus.id);
  return bus?.org_id === req.user.orgId ? { busId: bus.id, tripId: now?.driver_id === req.user.id ? now.id : null } : null;
}
/** Their own entry with this key, while it is new enough to be changed. */
async function mine(req) {
  const [, kind, id] = /^(fuel|cost)-(\d{1,15})$/.exec(req.params.key) ?? [];
  const row = kind && (await get(`SELECT * FROM ${TABLE[kind]} WHERE id = ? AND org_id = ? AND created_by = ? AND created_at > ?`, Number(id), req.user.orgId, req.user.id, Date.now() - LATER));
  return row && { ...row, table: TABLE[kind], kind: kind === 'fuel' ? 'fuel' : row.kind };
}
const missing = no(404, 'No such entry');
const told = (req, x, what) => get('SELECT name, branch_id FROM buses WHERE id = ?', x.bus_id).then((b) => note(req.user, b.branch_id, `${what} ${NAMES[x.kind]} for ${b.name}`, ['bus', x.bus_id, b.name], x.trip_id && ['trip', x.trip_id, `Trip ${x.trip_id}`]));

/** What was paid, with the words of a bill. `which`: SQL about the table x. */
async function linesOf(which, ...args) {
  const of = (table, own) => all(`SELECT x.id, x.trip_id, ${own}, x.at, x.file_id, x.created_by, x.created_at, x.changed_at, u.name AS by_name FROM ${table} x LEFT JOIN users u ON u.id = x.created_by WHERE ${which}`, ...args);
  const [fuel, costs] = await Promise.all([of('fuel_logs', "'fuel' AS kind, x.cost AS amount, x.litres, '' AS note"), of('trip_costs', 'x.kind, x.amount, NULL AS litres, x.note')]);
  return [...fuel.map((x) => ({ ...x, key: `fuel-${x.id}` })), ...costs.map((x) => ({ ...x, key: `cost-${x.id}` }))].sort((a, b) => a.created_at - b.created_at || a.id - b.id);
}
const total = (lines) => lines.reduce((n, x) => n + x.amount, 0);
/** One line of a driver's bill. `mine`: their own, still new enough to be changed or taken back. */
const shown = (req) => (x) => ({ key: x.key, kind: x.kind, amount: x.amount, litres: x.litres, note: x.note, at: x.created_at, changedAt: x.changed_at ?? null, photo: x.file_id != null, mine: x.created_by === req.user.id && x.created_at > Date.now() - LATER });
/** The office hears it at once, with the amount: a running trip shows what it costs so far. */
async function tellOffice(req, x, what) {
  const b = await get('SELECT name, branch_id FROM buses WHERE id = ?', x.bus_id);
  toOffice(req.user.orgId, 'cost', [{ what, tripId: x.trip_id ?? null, busId: x.bus_id, branchId: b?.branch_id ?? null, bus: b?.name ?? null, driver: req.user.name, kind: x.kind, amount: x.amount, at: Date.now() }]);
}

// Sent twice on a bad connection: the second one gets the answer of the first. Two bridges with the same toll are two entries.
const seen = new Map();
const remember = (name, key) => { seen.set(name, key); if (seen.size > 2000) seen.delete(seen.keys().next().value); };

const on = (work) => (req, res, next) => (orgOf(req.user.orgId).costs ? work(req, res, next) : answer(res, no(403, 'Your company does not write down costs')));
export const driverCosts = {
  list: on(async (req, res) => {
    const args = [req.user.orgId, req.user.id, Date.now() - DAY], own = 'org_id = ? AND created_by = ? AND created_at > ?';
    const [fuel, costs] = await Promise.all([all(`SELECT * FROM fuel_logs WHERE ${own}`, ...args), all(`SELECT * FROM trip_costs WHERE ${own}`, ...args)]);
    res.json([
      ...fuel.map((f) => ({ key: `fuel-${f.id}`, kind: 'fuel', amount: f.cost, litres: f.litres, at: f.created_at, photo: f.file_id != null })),
      ...costs.map((c) => ({ key: `cost-${c.id}`, kind: c.kind, amount: c.amount, note: c.note, at: c.created_at, photo: c.file_id != null })),
    ].sort((a, b) => b.at - a.at));
  }),
  /** The same money by trip: [{ id, name, bus, startAt, endedAt, total, lines }], and `loose`: what belongs to no trip. */
  bills: on(async (req, res) => {
    const trips = await tripsOf(req), ids = trips.map((t) => t.id), day = Date.now() - DAY;
    const [paid, loose] = await Promise.all([
      ids.length ? linesOf(`x.org_id = ? AND x.trip_id IN (${ids.map(() => '?').join(',')})`, req.user.orgId, ...ids) : [],
      linesOf('x.org_id = ? AND x.created_by = ? AND x.created_at > ? AND x.trip_id IS NULL', req.user.orgId, req.user.id, day),
    ]);
    const show = shown(req);
    res.json({
      trips: trips.map((t) => { const lines = paid.filter((x) => x.trip_id === t.id); return { id: t.id, name: t.route_name ?? parsePlan(t.plan)?.title ?? null, bus: t.bus_name, startAt: t.start_at, endedAt: t.ended_at ?? null, total: total(lines), lines: lines.map(show) }; }),
      loose: loose.map(show), vehicle: !req.instant && busForDriver(req.user.id)?.org_id === req.user.orgId,
    });
  }),
  add: on(async (req, res) => {
    const d = parse(entry, req.body, res);
    if (d) answer(res, await inTurn(`pays${req.user.id}`, async () => {
      const once = d.once && `${req.user.id} ${d.once}`;
      if (seen.has(once)) return { data: { key: seen.get(once) } };
      const now = Date.now(), to = await paysFor(req, d.trip), own = [req.user.orgId, to?.busId, req.user.id, now - TWICE_MS, d.amount];
      if (!to) return d.trip ? no(409, 'This trip ended too long ago. Tell the office.') : no(409, 'Choose your ride first');
      const at = to.at ?? now; // a trip of the last day of a month belongs to that month
      const fuel = d.kind === 'fuel', key = (id) => `${fuel ? 'fuel' : 'cost'}-${id}`, same = 'WHERE org_id = ? AND bus_id = ? AND created_by = ? AND created_at > ?';
      const twice = !once && await (fuel ? get(`SELECT id FROM fuel_logs ${same} AND cost = ? AND litres = ?`, ...own, d.litres) : get(`SELECT id FROM trip_costs ${same} AND amount = ? AND kind = ? AND note = ?`, ...own, d.kind, d.note));
      if (twice) return { data: { key: key(twice.id) } };
      const { id } = await (fuel
        ? get('INSERT INTO fuel_logs (org_id,bus_id,trip_id,litres,cost,odometer,at,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?) RETURNING id', req.user.orgId, to.busId, to.tripId, d.litres, d.amount, d.odometer, at, req.user.id, now)
        : get('INSERT INTO trip_costs (org_id,bus_id,trip_id,kind,amount,note,at,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?) RETURNING id', req.user.orgId, to.busId, to.tripId, d.kind, d.amount, d.note, at, req.user.id, now));
      if (once) remember(once, key(id));
      await told(req, { kind: d.kind, bus_id: to.busId, trip_id: to.tripId }, 'Wrote down');
      await tellOffice(req, { kind: d.kind, bus_id: to.busId, trip_id: to.tripId, amount: d.amount }, 'added');
      return { status: 201, data: { key: key(id) } };
    }));
  }),
  /** The bytes come alone, after the entry: when the picture does not get through, the amount is safe. */
  photo: [on(async (req, res, next) => { req.entry = await mine(req); if (req.entry) next(); else answer(res, missing); }), rawPicture, async (req, res) => {
    const x = req.entry, f = await addFile(req.user, 'cost', { bus: x.bus_id, bytes: req.body, title: NAMES[x.kind] });
    if (f.error) return answer(res, f);
    await run(`UPDATE ${x.table} SET file_id = ? WHERE id = ?`, f.id, x.id);
    await dropFiles([x.file_id]);
    answer(res, { status: 201, data: { ok: true } });
  }],
  /** One's own entry, changed afterwards: the amount, the litres or the note. The time of the change is kept beside the first one. */
  change: on(async (req, res) => {
    const x = await mine(req);
    if (!x) return answer(res, missing);
    const fuel = x.kind === 'fuel', d = parse(z.object({ amount: fuel ? taka.min(0) : taka.min(1), ...(fuel ? { litres: z.number().positive().max(2000).optional() } : { note: z.string().trim().max(200).optional() }) }), req.body, res);
    if (!d) return;
    const now = Date.now();
    if (fuel) await run('UPDATE fuel_logs SET cost = ?, litres = ?, changed_at = ? WHERE id = ?', d.amount, d.litres ?? x.litres, now, x.id);
    else await run('UPDATE trip_costs SET amount = ?, note = ?, changed_at = ? WHERE id = ?', d.amount, d.note ?? x.note, now, x.id);
    await told(req, x, 'Changed');
    await tellOffice(req, { ...x, amount: d.amount }, 'changed');
    answer(res);
  }),
  /** The bill of one of their own trips, also an older one: every line with its time, and whether it can still be changed. */
  trip: on(async (req, res) => {
    const id = Number(req.params.id), d = Number.isSafeInteger(id) && (await get(`SELECT d.id, d.start_at, d.ended_at, d.plan, r.name AS route_name, b.name AS bus_name FROM dispatches d JOIN buses b ON b.id = d.bus_id LEFT JOIN routes r ON r.id = d.route_id
      WHERE d.id = ? AND d.org_id = ? AND d.driver_id = ?`, id, req.user.orgId, req.user.id));
    if (!d) return answer(res, no(404, 'No such trip'));
    const lines = await linesOf('x.org_id = ? AND x.trip_id = ?', req.user.orgId, id);
    res.json({ id, name: d.route_name ?? parsePlan(d.plan)?.title ?? null, bus: d.bus_name, startAt: d.start_at, endedAt: d.ended_at ?? null, total: total(lines), open: !d.ended_at || d.ended_at > Date.now() - LATER, lines: lines.map(shown(req)) });
  }),
  remove: on(async (req, res) => {
    const x = await mine(req);
    if (!x) return answer(res, missing);
    await run(`DELETE FROM ${x.table} WHERE id = ?`, x.id);
    await dropFiles([x.file_id]);
    await told(req, x, 'Took back');
    await tellOffice(req, { ...x, amount: 0 }, 'removed');
    answer(res);
  }),
};
export const expensesApi = express.Router();
const driver = [requireAuth(['driver']), rateLimit({ windowMs: 60_000, limit: 30, keyGenerator: (r) => String(r.user.id) })];
expensesApi.get('/driver/costs', driver, driverCosts.list); // for pages that were opened before there were bills
expensesApi.get('/driver/bills', driver, driverCosts.bills);
expensesApi.post('/driver/costs', driver, driverCosts.add);
expensesApi.post('/driver/costs/:key/photo', driver, driverCosts.photo);
expensesApi.patch('/driver/costs/:key', driver, driverCosts.change);
expensesApi.delete('/driver/costs/:key', driver, driverCosts.remove);
expensesApi.get('/driver/trips/:id/bill', driver, driverCosts.trip);

/** What each trip on the road has cost so far: { trip id: total }. For the list of running trips of the office. */
expensesApi.get('/admin/costs/running', requireAuth(['admin']), on(async (req, res) => {
  if (!may(req.user, 'buses')) return answer(res, no(403, 'Your role does not allow this'));
  const ids = snapshot(req.user.orgId).filter((b) => b.trip && inScope(req.user, b.branchId)).map((b) => b.trip.id);
  const spent = ids.length ? await spentOn(`(${ids.map(() => '?').join(',')})`, ...ids) : new Map();
  res.json(Object.fromEntries(ids.map((id) => [id, spent.get(id)?.total ?? 0])));
}));

/** The small bill of one trip, for the office. */
expensesApi.get('/admin/trips/:id/bill', requireAuth(['admin']), on(async (req, res) => {
  const id = Number(req.params.id), d = Number.isSafeInteger(id) && may(req.user, 'buses') && (await get(`SELECT d.id, d.bus_id, d.branch_id, d.start_at, d.ended_at, d.plan, r.name AS route_name, b.name AS bus_name, u.name AS driver_name
    FROM dispatches d JOIN buses b ON b.id = d.bus_id LEFT JOIN routes r ON r.id = d.route_id LEFT JOIN users u ON u.id = d.driver_id WHERE d.id = ? AND d.org_id = ?`, id, req.user.orgId));
  if (!d || !inScope(req.user, d.branch_id)) return answer(res, no(404, 'No such trip'));
  const lines = await linesOf('x.org_id = ? AND x.trip_id = ?', req.user.orgId, id);
  res.json({
    id, busId: d.bus_id, bus: d.bus_name, driver: d.driver_name, name: d.route_name ?? parsePlan(d.plan)?.title ?? null, startAt: d.start_at, endedAt: d.ended_at ?? null, total: total(lines),
    lines: lines.map((x) => ({ key: x.key, kind: x.kind, amount: x.amount, litres: x.litres, note: x.note, at: x.created_at, by: x.by_name ?? null, file: x.file_id ?? null })),
  });
}));

/** What was paid on these trips: Map(trip id -> { total, fuel, toll, … }). `trips`: SQL for their ids. */
export async function spentOn(trips, ...args) {
  const [fuel, costs] = await Promise.all([
    all(`SELECT trip_id, 'fuel' AS kind, SUM(cost) AS amount FROM fuel_logs WHERE trip_id IN ${trips} GROUP BY trip_id`, ...args),
    all(`SELECT trip_id, kind, SUM(amount) AS amount FROM trip_costs WHERE trip_id IN ${trips} GROUP BY trip_id, kind`, ...args),
  ]);
  const out = new Map();
  for (const x of [...fuel, ...costs]) {
    const t = out.get(x.trip_id) ?? { total: 0 };
    out.set(x.trip_id, { ...t, total: t.total + Number(x.amount), [x.kind]: Number(x.amount) });
  }
  return out;
}
