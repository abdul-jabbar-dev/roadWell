// What a driver pays on the way: fuel, tolls, traffic cases, repairs. Each with a picture if they like.
// For a driver with an account (/driver/costs) and for one with a link (/guest/costs, instant.js). The office sees them in the reports of fleet.js.
import express from 'express';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { all, get, run } from './db.js';
import { requireAuth } from './auth.js';
import { orgOf } from './orgs.js';
import { parse, no, answer, inTurn } from './transport.js';
import { busForDriver, activeTrip } from './tracking.js';
import { rawPicture, addFile, dropFiles } from './media.js';
import { note } from './activity.js';

const DAY = 86_400_000;
const TWICE_MS = 120_000; // the same amount for the same thing again this soon is the same one, sent twice on a bad connection
const NAMES = { fuel: 'fuel', toll: 'a toll', case: 'a traffic case', maintenance: 'a repair', other: 'another cost' };
const taka = z.number().int().max(10_000_000);
const entry = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('fuel'), amount: taka.min(0), litres: z.number().positive().max(2000), odometer: z.number().int().min(0).max(10_000_000).nullable().default(null) }),
  z.object({ kind: z.enum(['toll', 'case', 'maintenance', 'other']), amount: taka.min(1), note: z.string().trim().max(200).default('') }),
]);
// Fuel has a table of its own, because it is checked against the distance.
const TABLE = { fuel: 'fuel_logs', cost: 'trip_costs' };

/** The vehicle and trip that this driver pays for, or null. */
async function paysFor(req) {
  if (req.instant) return { busId: req.instant.bus_id, tripId: req.instant.trip_id };
  const bus = busForDriver(req.user.id), trip = bus && activeTrip(bus.id);
  return bus?.org_id === req.user.orgId ? { busId: bus.id, tripId: trip?.driver_id === req.user.id ? trip.id : null } : null;
}
/** Their own entry with this key, while it is new enough to be changed. */
async function mine(req) {
  const [, kind, id] = /^(fuel|cost)-(\d{1,15})$/.exec(req.params.key) ?? [];
  const row = kind && (await get(`SELECT * FROM ${TABLE[kind]} WHERE id = ? AND org_id = ? AND created_by = ? AND created_at > ?`, Number(id), req.user.orgId, req.user.id, Date.now() - DAY));
  return row && { ...row, table: TABLE[kind], kind: kind === 'fuel' ? 'fuel' : row.kind };
}
const missing = no(404, 'No such entry');
const told = (req, x, what) => get('SELECT name, branch_id FROM buses WHERE id = ?', x.bus_id).then((b) => note(req.user, b.branch_id, `${what} ${NAMES[x.kind]} for ${b.name}`, ['bus', x.bus_id, b.name], x.trip_id && ['trip', x.trip_id, `Trip ${x.trip_id}`]));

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
  add: on(async (req, res) => {
    const d = parse(entry, req.body, res);
    if (d) answer(res, await inTurn(`pays${req.user.id}`, async () => {
      const at = Date.now(), to = await paysFor(req), own = [req.user.orgId, to?.busId, req.user.id, at - TWICE_MS, d.amount];
      if (!to) return no(409, 'Choose your ride first');
      const fuel = d.kind === 'fuel', key = (id) => `${fuel ? 'fuel' : 'cost'}-${id}`, same = 'WHERE org_id = ? AND bus_id = ? AND created_by = ? AND created_at > ?';
      const twice = await (fuel ? get(`SELECT id FROM fuel_logs ${same} AND cost = ? AND litres = ?`, ...own, d.litres) : get(`SELECT id FROM trip_costs ${same} AND amount = ? AND kind = ? AND note = ?`, ...own, d.kind, d.note));
      if (twice) return { data: { key: key(twice.id) } };
      const { id } = await (fuel
        ? get('INSERT INTO fuel_logs (org_id,bus_id,trip_id,litres,cost,odometer,at,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?) RETURNING id', req.user.orgId, to.busId, to.tripId, d.litres, d.amount, d.odometer, at, req.user.id, at)
        : get('INSERT INTO trip_costs (org_id,bus_id,trip_id,kind,amount,note,at,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?) RETURNING id', req.user.orgId, to.busId, to.tripId, d.kind, d.amount, d.note, at, req.user.id, at));
      await told(req, { kind: d.kind, bus_id: to.busId, trip_id: to.tripId }, 'Wrote down');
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
  remove: on(async (req, res) => {
    const x = await mine(req);
    if (!x) return answer(res, missing);
    await run(`DELETE FROM ${x.table} WHERE id = ?`, x.id);
    await dropFiles([x.file_id]);
    await told(req, x, 'Took back');
    answer(res);
  }),
};
export const expensesApi = express.Router();
const driver = [requireAuth(['driver']), rateLimit({ windowMs: 60_000, limit: 30, keyGenerator: (r) => String(r.user.id) })];
expensesApi.get('/driver/costs', driver, driverCosts.list);
expensesApi.post('/driver/costs', driver, driverCosts.add);
expensesApi.post('/driver/costs/:key/photo', driver, driverCosts.photo);
expensesApi.delete('/driver/costs/:key', driver, driverCosts.remove);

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
