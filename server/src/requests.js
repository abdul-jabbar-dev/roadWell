// A rider asks for a trip: where to, from when, what kind of vehicle. The office says yes or no. Yes makes a run of that
// day on a route (the rider's choice, or one the office gives), so it starts, is followed and is kept like any trip.
// Who asked, how often, and how often it was yes, stays with the requests.
import express from 'express';
import { z } from 'zod';
import { all, get, run } from './db.js';
import { requireAuth } from './auth.js';
import { may, inScope, scopeSql } from './scope.js';
import { parse, idOf, inTurn } from './transport.js';
import { planOnce } from './planner.js';
import { toOrg } from './realtime.js';

const DAY = 86_400_000, OPEN_MOST = 5;
export const requestsApi = express.Router();
const rider = requireAuth(['rider']);
const admin = requireAuth(['admin']);
const office = (req, res, next) => admin(req, res, () => (may(req.user, 'trips') ? next() : res.status(403).json({ error: 'Your role does not allow this' })));
const view = (r) => ({
  id: r.id, places: r.places, startAt: Number(r.start_at), vehicle: r.vehicle, note: r.note, routeId: r.route_id ?? null, route: r.route_name ?? null, state: r.state, reason: r.reason, at: Number(r.created_at),
});
const ROWS = 'SELECT q.*, t.name AS route_name FROM trip_requests q LEFT JOIN routes t ON t.id = q.route_id';

// ---------- the rider ----------
requestsApi.get('/requests', rider, async (req, res) => {
  const mine = await all(`${ROWS} WHERE q.org_id = ? AND q.rider_id = ? ORDER BY q.id DESC LIMIT 30`, req.user.orgId, req.user.id);
  const types = await all("SELECT name FROM transport_types WHERE org_id = ? AND status = 'active' ORDER BY name", req.user.orgId);
  res.json({ requests: mine.map(view), vehicles: types.map((x) => x.name) });
});

requestsApi.post('/requests', rider, async (req, res) => {
  const d = parse(z.object({
    places: z.string().trim().min(2).max(300), start_at: z.number().int(), vehicle: z.string().trim().max(60).default(''),
    note: z.string().trim().max(300).default(''), route_id: z.number().int().positive().nullable().default(null),
  }), req.body, res);
  if (!d) return;
  if (d.start_at < Date.now() || d.start_at > Date.now() + 60 * DAY) return res.status(400).json({ error: 'Choose a time within the next 60 days', code: 'bad_time' });
  const route = d.route_id && (await get('SELECT branch_id FROM routes WHERE id = ? AND org_id = ?', d.route_id, req.user.orgId));
  if (d.route_id && !route) return res.status(400).json({ error: 'No such route' });
  const me = await get('SELECT name FROM users WHERE id = ?', req.user.id);
  const made = await inTurn(`request${req.user.id}`, async () => {
    const { n } = await get("SELECT COUNT(*) AS n FROM trip_requests WHERE rider_id = ? AND state = 'waiting'", req.user.id);
    return Number(n) >= OPEN_MOST ? null : get('INSERT INTO trip_requests (org_id,branch_id,rider_id,rider_name,places,start_at,vehicle,note,route_id,created_at) VALUES (?,?,?,?,?,?,?,?,?,?) RETURNING id',
      req.user.orgId, route?.branch_id ?? null, req.user.id, me.name, d.places, d.start_at, d.vehicle, d.note, d.route_id, Date.now());
  });
  if (!made) return res.status(409).json({ error: 'You have enough requests that wait for an answer', code: 'too_many' });
  toOrg(req.user.orgId, 'config:changed');
  res.status(201).json({ id: made.id });
});

requestsApi.delete('/requests/:id', rider, async (req, res) => {
  const gone = await get("UPDATE trip_requests SET state = 'cancelled' WHERE id = ? AND org_id = ? AND rider_id = ? AND state = 'waiting' RETURNING id", idOf(req.params.id), req.user.orgId, req.user.id);
  if (!gone) return res.status(404).json({ error: 'No such waiting request', code: 'no_request' });
  toOrg(req.user.orgId, 'config:changed');
  res.json({ ok: true });
});

// ---------- the office ----------
requestsApi.get('/admin/requests', office, async (req, res) => {
  const [scope, ...args] = scopeSql(req.user, 'q.branch_id');
  const rows = await all(`${ROWS} WHERE q.org_id = ?${scope} ORDER BY CASE WHEN q.state = 'waiting' THEN 0 ELSE 1 END, q.id DESC LIMIT 200`, req.user.orgId, ...args);
  const counts = await all("SELECT rider_id, COUNT(*) AS asked, SUM(CASE WHEN state = 'yes' THEN 1 ELSE 0 END) AS granted FROM trip_requests WHERE org_id = ? GROUP BY rider_id", req.user.orgId);
  const of = new Map(counts.map((c) => [c.rider_id, c]));
  res.json(rows.map((r) => ({ ...view(r), rider: r.rider_name, asked: Number(of.get(r.rider_id)?.asked ?? 1), granted: Number(of.get(r.rider_id)?.granted ?? 0) })));
});

/** The waiting request with this id that this person may answer, or null. */
async function waiting(req) {
  const r = await get("SELECT * FROM trip_requests WHERE id = ? AND org_id = ? AND state = 'waiting'", idOf(req.params.id), req.user.orgId);
  return r && inScope(req.user, r.branch_id) ? r : null;
}
const gone = (res) => res.status(404).json({ error: 'No such waiting request', code: 'no_request' });
const decide = async (req, id, state, more) => {
  await run('UPDATE trip_requests SET state = ?, reason = ?, plan_id = ?, route_id = COALESCE(?, route_id), decided_by = ?, decided_at = ? WHERE id = ?', state, more.reason ?? '', more.plan ?? null, more.route ?? null, req.user.id, Date.now(), id);
  toOrg(req.user.orgId, 'config:changed');
};

requestsApi.post('/admin/requests/:id/no', office, async (req, res) => {
  const d = parse(z.object({ reason: z.string().trim().max(200).default('') }), req.body ?? {}, res);
  if (!d) return;
  await inTurn(`answer${idOf(req.params.id)}`, async () => {
    const r = await waiting(req);
    if (!r) return gone(res);
    await decide(req, r.id, 'no', { reason: d.reason });
    return res.json({ ok: true });
  });
});

/** Yes: the vehicle and driver, and the route when the rider chose none or the office wants another. No route, no trip. */
requestsApi.post('/admin/requests/:id/yes', office, async (req, res) => {
  const d = parse(z.object({ bus_id: z.number().int().positive(), driver_id: z.number().int().positive(), route_id: z.number().int().positive().optional(), direction: z.enum(['incoming', 'outgoing']).default('incoming'), start_at: z.number().int().optional() }), req.body, res);
  if (!d) return;
  await inTurn(`answer${idOf(req.params.id)}`, async () => {
    const r = await waiting(req);
    if (!r) return gone(res);
    const route = d.route_id ?? r.route_id, at = d.start_at ?? Number(r.start_at);
    if (!route) return res.status(400).json({ error: 'Choose a route for this trip', code: 'no_route' });
    if (at < Date.now() - DAY / 24) return res.status(400).json({ error: 'That time has passed. Choose a new one.', code: 'bad_time' });
    const t = new Date(at), two = (n) => String(n).padStart(2, '0'); // the server's clock is that of the schedules
    const plan = await planOnce(req, res, { name: `Request: ${r.rider_name}`.slice(0, 80), route_id: route, direction: d.direction, bus_id: d.bus_id, driver_id: d.driver_id, date: `${t.getFullYear()}-${two(t.getMonth() + 1)}-${two(t.getDate())}`, departure: `${two(t.getHours())}:${two(t.getMinutes())}` });
    if (!plan) return undefined; // answered already
    await decide(req, r.id, 'yes', { plan: plan.id, route });
    return res.json({ ok: true, warning: plan.warning ?? null });
  });
});
