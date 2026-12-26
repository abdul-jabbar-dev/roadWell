import express from 'express';
import bcrypt from 'bcryptjs';
import { carriedBetween } from './carried.js';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { billingOf, paymentView, priceList, trialEnd, TRIAL_DAYS, TRIP_OVERRUN_HOURS } from './billing.js';
import { wish, offerFor } from './sales.js';
import { takePlace, leavePlace, swapPlace, newPlate } from './busplaces.js';
import { all, get, run, bool, isDuplicate, isPg } from './db.js';
import { facesOf } from './media.js';
import { signToken, requireAuth, noEntry, forgetSessions, createAccount, useSupabase, SUPABASE_URL, SUPABASE_KEY } from './auth.js';
import { snapshot, busForDriver, busFor, reload, estimate, activeTrip, resetBus, closeTrip, makePlan, numberStops, ownNumbers, isCustom, parsePlan, setStatus, setPaused, reopen, stopsFor, stopsAhead, stopsBehind, roadOfTrip, wentBy, setReport } from './tracking.js';
import { setWaiting, waitingOf, peopleAt } from './waiting.js';
import * as riders from './riders.js';
import { sync, live, MAX_ITEMS } from './sync.js';
import { news } from './contact.js';
import { roadPath, roadSoon, isCurrent, withVia, waypoints, cachedRoad, walkWay } from './roads.js';
import { haversine, pointsOf, snapToPolyline } from './geo.js';
import { topSpeedOf, speedsDuring } from './track.js';
import { addLog } from './logs.js';
import { baseOf, orgOf, orgByCode, loadOrgs, newJoinCode, bdMobile, tradeLicense, sameCompany } from './orgs.js';
import { toOrg, busUpdate, dropUser } from './realtime.js';
import { may, permissions, isScoped, inScope, canSee, scopeSql, busesFor, ridersFor, riderDetailFor, isRider, forRiders, audienceOf } from './scope.js';
import { seesRoute, seesTrip } from './sight.js';
import { routeByLink, openRoute } from './sight-api.js';
import { TRIP_TYPES, fillTrip, phoneSeats } from './transport.js';
import { shared } from './answers.js';
import { routeRules } from './rules.js';
import { examine } from './checks.js';
import { note, diff } from './activity.js';
import { dutyNow, dutyOf, dutySchema, openDuties } from './duty.js';
import { pickBranch, accessSchema, badAccess, giveAccess } from './branches.js';
import { SITE } from './site.js';
import { planned } from './schedule.js';
import { fixedTaken } from './profile.js';

export const api = express.Router();
// Without more, an admin route is for the company admin. can('…') also lets in the branch roles that may do this (scope.js);
// which branch it is about is checked by ownRow, ownPart and pickBranch.
const can = (what) => {
  const login = requireAuth(['admin']);
  return (req, res, next) => login(req, res, () => (may(req.user, what) ? next() : res.status(403).json({ error: 'Your role does not allow this' })));
};
const admin = can('company');
const anyUser = requireAuth();

const parse = (schema, body, res) => {
  const r = schema.safeParse(body);
  if (!r.success) {
    res.status(400).json({ error: 'Invalid input', details: r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) });
    return null;
  }
  return r.data;
};

/** After an admin change: refresh the server's memory and tell the open screens of that organization. */
async function changed(req) {
  await reload();
  forgetSessions();
  toOrg(req.user.orgId, 'config:changed');
  toOrg(req.user.orgId, 'buses:snapshot', snapshot(req.user.orgId));
}

const insert = async (sql, ...params) => (await get(`${sql} RETURNING id`, ...params)).id;
const coordinates = { lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) };
const name80 = z.string().trim().min(1).max(80);
// '' removes the number.
const phone = z.string().trim().regex(/^(\+?[\d -]{6,20})?$/, 'Enter a valid phone number');
const optionalId = z.number().int().nullable().optional();
const when = z.number().int().min(0).max(4_102_444_800_000).nullable().optional();

// ---------- whose data ----------
// Ids are easy to guess, so an id from a request is used only together with the organization of the person who sent it.
const TABLES = new Set(['routes', 'buses', 'notices', 'users', 'dispatches']);
/** The row, if it belongs to this person's organization, and to a branch where they work. */
const ownRow = async (table, id, req) => {
  if (!TABLES.has(table)) throw new Error(`no org_id in ${table}`);
  const n = Number(id);
  const row = Number.isSafeInteger(n) && n > 0 ? await get(`SELECT * FROM ${table} WHERE id = ? AND org_id = ?`, n, req.user.orgId) : undefined;
  return row && !row.guest && inScope(req.user, row.branch_id) ? row : undefined; // a guest is nobody's to change, see instant.js
};
/** Stops and timetable slots belong to a route, and through it to an organization and a branch. */
const ownPart = async (table, id, req) => {
  const n = Number(id);
  const row = Number.isSafeInteger(n) && n > 0 ? await get(`SELECT x.*, r.branch_id FROM ${table} x JOIN routes r ON r.id = x.route_id WHERE x.id = ? AND r.org_id = ?`, n, req.user.orgId) : undefined;
  return row && inScope(req.user, row.branch_id) ? row : undefined;
};
const base = (req) => baseOf(req.user.orgId);
/** Are the route and driver named in this request ours? Answers the request when not. */
async function foreign(d, req, res) {
  for (const [table, id, what] of [['routes', d.route_id, 'route'], ['routes', d.default_route_id, 'route'], ['users', d.driver_id, 'driver'], ['users', d.default_driver_id, 'driver']]) {
    if (id != null && !(await ownRow(table, id, req))) { res.status(400).json({ error: `No such ${what}` }); return true; }
  }
  return false;
}

api.param('id', (req, res, next, id) => (/^\d+$/.test(id) ? next() : res.status(400).json({ error: 'Invalid id' })));

// ---------- config and auth ----------
const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email().max(120),
  password: z.string().min(8).max(100),
});

// The web app asks which sign-in to use. The publishable key is meant to be public.
api.get('/config', (_req, res) => res.json({ ...priceList(), ...(SITE && { site: SITE }), ...(useSupabase ? { auth: 'supabase', url: SUPABASE_URL, key: SUPABASE_KEY } : { auth: 'local' }) }));

const localOnly = (_req, res, next) => (useSupabase ? res.status(400).json({ error: 'Accounts are managed by Supabase' }) : next());

// Self-registration creates RIDERS only. An admin grants other roles.
async function createUser(d, role, orgId = null, branchId = null, level = 'company') {
  if (await get('SELECT 1 AS x FROM users WHERE email = ?', d.email)) return null;
  return insert('INSERT INTO users (name,email,password_hash,role,org_id,branch_id,admin_level) VALUES (?,?,?,?,?,?,?)', d.name, d.email, await bcrypt.hash(d.password, 10), role, orgId, branchId, level);
}

api.post('/auth/register', localOnly, async (req, res) => {
  const d = parse(registerSchema, req.body, res);
  if (!d) return;
  const id = await createUser(d, 'rider');
  if (id == null) return res.status(409).json({ error: 'Email already registered' });
  res.status(201).json({ token: signToken({ id }), user: { id, name: d.name, role: 'rider' } }); // in no organization yet: see /join
});

api.post('/auth/login', localOnly, async (req, res) => {
  const d = parse(z.object({ email: z.string().trim().toLowerCase(), password: z.string() }), req.body, res);
  if (!d) return;
  const row = await get('SELECT * FROM users WHERE email = ?', d.email);
  if (!row?.password_hash || !(await bcrypt.compare(d.password, row.password_hash))) return res.status(401).json({ error: 'Wrong email or password' });
  const user = { id: row.id, name: row.name, role: row.role, developer: !!row.developer };
  res.json({ token: signToken(user), user });
});

// The code on the poster or from the admin. It only asks: an admin still has to let the person in.
// The code of a route's link does the same, and shows that route: at once to who is in already.
api.post('/join', requireAuth(['rider'], { outside: true }), rateLimit({ windowMs: 15 * 60_000, limit: 10, keyGenerator: (r) => String(r.user.id) }), async (req, res) => {
  const d = parse(z.object({ code: z.string().trim().toUpperCase().min(4).max(20) }), req.body, res);
  if (!d) return;
  const route = await routeByLink(d.code), inside = req.user.orgId != null && req.user.status === 'active';
  if (inside && route?.org_id === req.user.orgId) {
    if (noEntry(req.user) || !(await openRoute(route, req.user.id))) return res.status(403).json({ error: 'The office does not show you this route. Ask them.' });
    return res.json({ ok: true, route: { id: route.id, name: route.name } });
  }
  if (inside) return res.status(409).json({ error: 'You already belong to an organization' });
  const branch = orgByCode(d.code) ? null : route ? { id: route.branch_id, org_id: route.org_id } : await get('SELECT id, org_id FROM branches WHERE join_code = ?', d.code);
  const org = branch ? orgOf(branch.org_id) : orgByCode(d.code);
  if (!org || org.status !== 'active') return res.status(404).json({ error: 'No organization has this code. Check it with your admin.' });
  await run("UPDATE users SET org_id = ?, branch_id = ?, status = 'pending', member_id = NULL WHERE id = ?", org.id, branch?.id ?? null, req.user.id);
  if (route) await openRoute(route, req.user.id); // theirs as soon as they are let in
  forgetSessions();
  toOrg(org.id, 'config:changed');
  res.json({ ok: true, org: { name: org.name }, ...(route && { route: { id: route.id, name: route.name } }) });
});

// Someone with an account and no organization starts their own, with the free trial, and becomes its first admin.
// The account is made first (here or with Supabase), so this works the same with both sign-ins.
api.post('/orgs', requireAuth(['rider'], { outside: true }), rateLimit({ windowMs: 15 * 60_000, limit: 20, keyGenerator: (r) => String(r.user.id) }), async (req, res) => {
  const d = parse(z.object({ name: z.string().trim().min(2).max(120), phone: bdMobile, trade_license: tradeLicense.nullish(), base: z.object({ name: name80, ...coordinates }) }), req.body, res);
  if (!d) return;
  const already = () => res.status(409).json({ error: 'You already belong to an organization' });
  if (req.user.orgId != null && req.user.status === 'active') return already();
  let org;
  try {
    org = await get('INSERT INTO organizations (name,join_code,base_name,base_lat,base_lng,trade_license,trial_until,trial_phone,created_at) VALUES (?,?,?,?,?,?,?,?,?) RETURNING id, join_code',
      d.name, newJoinCode(), d.base.name, d.base.lat, d.base.lng, d.trade_license ?? null, trialEnd(TRIAL_DAYS), d.phone, Date.now());
  } catch (e) {
    // The database decides, not a check before it: two requests at the same time cannot both pass.
    if (isDuplicate(e) && sameCompany(e)) return res.status(409).json(sameCompany(e));
    throw e;
  }
  let mine;
  try {
    // Only while they are still nobody's member: a second click must not move them again.
    mine = await get("UPDATE users SET org_id = ?, role = 'admin', admin_level = 'company', branch_id = NULL, status = 'active', member_id = NULL, priority = FALSE WHERE id = ? AND role = 'rider' AND (org_id IS NULL OR status = 'pending') RETURNING id", org.id, req.user.id);
  } finally {
    if (!mine) await run('DELETE FROM organizations WHERE id = ?', org.id); // never leave a customer without an admin
  }
  if (!mine) return already();
  await loadOrgs();
  forgetSessions();
  if (req.user.orgId != null) toOrg(req.user.orgId, 'config:changed'); // they were waiting there: that request is gone
  res.status(201).json({ id: org.id, joinCode: org.join_code });
});

const RESUME_MS = 3 * 3_600_000;
/** The trip this driver ended before its last stop, while it can still go on; else null. */
async function lastEnded(driverId) {
  const d = await get(`SELECT d.*, r.name AS route_name, b.name AS bus_name FROM dispatches d LEFT JOIN routes r ON r.id = d.route_id JOIN buses b ON b.id = d.bus_id
    WHERE d.driver_id = ? ORDER BY d.id DESC LIMIT 1`, driverId);
  return d?.ended_at && d.end_reason === 'driver' && Date.now() - d.ended_at < RESUME_MS ? d : null;
}

api.get('/me', requireAuth(undefined, { outside: true }), async (req, res) => {
  const org = orgOf(req.user.orgId);
  const out = { ...req.user, developer: !!req.user.developer, org: org && { id: org.id, name: org.name, base: baseOf(org.id), costs: !!org.costs, secureParcels: !!org.secure_parcels, duty: dutyOf(org.id).on }, blocked: noEntry(req.user) };
  // The type (rider or priority) is set by an admin, so it is read fresh and never trusted from the phone.
  const drives = req.user.role === 'driver' && !out.blocked;
  const [row, faces, last, duty] = await Promise.all([get('SELECT * FROM users WHERE id = ?', req.user.id), facesOf(req.user), drives ? lastEnded(req.user.id) : null, drives ? dutyNow(req.user) : undefined]);
  Object.assign(out, faces);
  if (req.user.role === 'admin') out.can = permissions(req.user);
  if (org && may(req.user, 'company') && req.user.role === 'admin') out.billing = billingOf(org);
  // For whoever makes trips: a day plan is running, so say what happens to a trip when it ends.
  if (org && req.user.role === 'admin' && billingOf(org).plan === 'daily' && billingOf(org).state === 'paid') out.dayPlan = { hours: TRIP_OVERRUN_HOURS };
  out.priority = !!row?.priority;
  out.email = row?.email ?? null;
  out.phone = row?.phone ?? null;
  out.memberId = row?.member_id ?? null;
  out.avatarUrl = row?.avatar_url ?? null;
  if (drives) {
    out.bus = busForDriver(req.user.id) || null;
    out.duty = duty;
    const usual = snapshot(req.user.orgId).find((b) => b.defaultDriverId === req.user.id);
    out.usual = usual ? { busId: usual.busId, routeId: usual.defaultRouteId } : null;
    out.resume = last ? { id: last.id, routeName: last.route_name ?? parsePlan(last.plan)?.title, busName: last.bus_name, endedAt: last.ended_at } : null;
  }
  res.json(out);
});

// What a person says about themselves. A rider must have an ID, a priority rider must have a phone number; a picture address (https) is optional.
// The ID is shown to everyone on the bus and at the stop, so one ID belongs to one account.
const ID = /^[A-Z0-9-]{4,20}$/;
api.patch('/me', requireAuth(['rider']), async (req, res) => {
  const d = parse(z.object({
    memberId: z.string().trim().toUpperCase().regex(ID, 'Enter your ID number').optional(),
    phone: z.string().trim().regex(/^\+?[\d -]{6,20}$/, 'Enter a valid phone number').optional(),
    avatarUrl: z.union([z.literal(''), z.string().trim().max(300).regex(/^https:\/\/\S{3,}$/, 'The picture address must start with https://')]).optional(),
  }), req.body, res);
  if (!d) return;
  const row = await get('SELECT * FROM users WHERE id = ?', req.user.id);
  const memberId = d.memberId ?? row.member_id, phone = d.phone ?? row.phone;
  if (!row.priority && !memberId) return res.status(400).json({ error: 'Enter your ID number' });
  if (row.priority && !phone) return res.status(400).json({ error: 'Enter your phone number' });
  if (d.memberId && (await get('SELECT id FROM users WHERE org_id = ? AND member_id = ? AND id <> ?', req.user.orgId, d.memberId, req.user.id))) return res.status(409).json({ error: 'This ID is already used by another account' });
  await run('UPDATE users SET member_id = ?, phone = ?, avatar_url = ? WHERE id = ?', memberId ?? null, phone ?? null, d.avatarUrl === undefined ? row.avatar_url : d.avatarUrl || null, req.user.id);
  res.json({ ok: true });
});

async function roadSoonAndNotify(pts, req) {
  const path = await roadSoon(pts);
  // Sent nothing, or an older path: when the right one arrives, every screen loads it, so that all show the same.
  if (pts.length >= 2 && !isCurrent(pts)) {
    roadPath(pts).then(() => {
      if (isCurrent(pts)) toOrg(req.user.orgId, 'config:changed');
    }).catch(() => {});
  }
  return path;
}

// ---------- read (any logged-in user) ----------
api.get('/routes', anyUser, (req, res) => shared(res, `routes ${req.user.orgId} ${audienceOf(req.user)}`, async () => {
  const [routes, stops, schedules] = await Promise.all([
    all('SELECT * FROM routes WHERE org_id = ? ORDER BY name', req.user.orgId),
    all('SELECT s.* FROM stops s JOIN routes r ON r.id = s.route_id WHERE r.org_id = ? ORDER BY s.route_id, s.seq', req.user.orgId),
    all('SELECT s.* FROM schedules s JOIN routes r ON r.id = s.route_id WHERE r.org_id = ? ORDER BY s.route_id, s.departure', req.user.orgId),
  ]);
  return Promise.all(routes.filter((r) => canSee(req.user, r.branch_id) && (!isRider(req.user) || seesRoute(req.user, r.id))).map(async (r) => {
    const own = stops.filter((s) => s.route_id === r.id).map(withVia);
    const { rules, bill, ...open } = r; // what a trip costs and who may drive it is not for riders
    return {
      ...open,
      ...(may(req.user, 'view') && { bill, rules: routeRules(r) }),
      estimate: estimate(r.id),
      stops: own,
      path: await roadSoonAndNotify(waypoints(own), req), // null => fallback until background fetch finishes
      back: await roadSoonAndNotify(waypoints(stopsFor(r.id, 'outgoing')), req), // the same path, from the base
      schedules: schedules.filter((s) => s.route_id === r.id),
    };
  }));
}));

// Road path for a route that is still being drawn.
api.post('/admin/road', can('routes'), async (req, res) => {
  const d = parse(z.object({ points: z.array(z.object({ ...coordinates, through: z.boolean().optional(), own: z.boolean().optional() })).min(2).max(200) }), req.body, res);
  if (d) res.json({ path: await roadPath(d.points) });
});

// The real way of a rider to their stop: only when they press for it. Further away than this nobody walks.
const WALKED_M = 5000;
api.post('/walk', requireAuth(['rider']), rateLimit({ windowMs: 60_000, limit: 6, keyGenerator: (r) => String(r.user.id) }), async (req, res) => {
  const d = parse(z.object({ from: z.object(coordinates), to: z.object(coordinates) }), req.body, res);
  if (!d) return;
  if (haversine(d.from, d.to) > WALKED_M) return res.status(400).json({ error: 'That is too far to walk', code: 'too_far' });
  const way = await walkWay(d.from, d.to);
  if (!way) return res.status(503).json({ error: 'The way cannot be found now', code: 'no_way' });
  res.json(way);
});

api.get('/base', anyUser, async (req, res) => res.json(base(req)));
// A route has one depot: its first stop.
api.get('/depots', anyUser, async (req, res) => {
  const rows = await all(`SELECT s.id, s.name, s.lat, s.lng, s.route_id, r.branch_id FROM stops s JOIN routes r ON r.id = s.route_id
    WHERE r.org_id = ? AND r.direction = 'incoming' AND s.seq = (SELECT MIN(seq) FROM stops WHERE route_id = r.id) ORDER BY s.name`, req.user.orgId);
  res.json([...new Map(rows.filter((d) => inScope(req.user, d.branch_id) && (!isRider(req.user) || seesRoute(req.user, d.route_id))).map(({ route_id, ...d }) => [`${d.name}|${d.lat}|${d.lng}`, d])).values()]);
});
api.get('/buses', anyUser, (req, res) => res.json(busesFor(req.user)));

// ---------- dashboard ----------
// Trips since midnight, and any planned ahead or still running, with the stops and times each really has.
const NO_ROUTE_COLOR = '#5666b0';
api.get('/board', anyUser, async (req, res) => {
  const q = parse(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }), req.query, res);
  if (!q) return;
  const day = q.date ? new Date(`${q.date}T00:00:00`) : new Date(new Date().setHours(0, 0, 0, 0));
  if (Number.isNaN(day.getTime())) return res.status(400).json({ error: 'Invalid date' });
  const driver = req.user.role === 'driver' ? req.user.id : null; // each driver's own trips are marked
  await shared(res, `board ${req.user.orgId} ${audienceOf(req.user)} ${driver} ${q.date ?? ''}`, () => boardOf(req, q, day, driver));
});
async function boardOf(req, q, day, driver) {
  const from = day.getTime(), to = new Date(day).setDate(day.getDate() + 1);
  const [tripScope, ...tripArgs] = scopeSql(req.user, 'd.branch_id');
  const [rows, notices] = await Promise.all([
    all(`SELECT d.*, u.name AS driver_name, COALESCE(u.trip_phone, u.phone) AS driver_phone, b.name AS bus_name, b.plate, r.name AS route_name, r.color
      FROM dispatches d JOIN users u ON u.id = d.driver_id JOIN buses b ON b.id = d.bus_id LEFT JOIN routes r ON r.id = d.route_id
      WHERE d.org_id = ? AND (${q.date ? 'd.start_at >= ? AND d.start_at < ?' : 'd.start_at >= ? OR d.ended_at IS NULL'})${tripScope} ORDER BY d.start_at`, req.user.orgId, ...(q.date ? [from, to] : [from]), ...tripArgs),
    all('SELECT n.id, n.text, n.route_id, n.branch_id, n.created_at, r.name AS route_name FROM notices n LEFT JOIN routes r ON r.id = n.route_id WHERE n.org_id = ? ORDER BY n.created_at DESC LIMIT 200', req.user.orgId),
  ]);
  const trips = await Promise.all(rows.filter((d) => !isRider(req.user) || seesTrip(req.user, { id: d.id, busId: d.bus_id, routeId: d.route_id, type: d.trip_type })).map(async (d) => {
    const plan = parsePlan(d.plan) ?? makePlan(d.route_id, d.direction, base(req)); // trips from before plans existed
    const path = await roadSoonAndNotify(waypoints(plan.stops), req);
    // Most trips follow their route, and the page has that road already: the same hundreds of points for each trip made this
    // answer ten times as big. Without a path the page takes the route's own.
    const usual = !plan.custom && d.route_id != null && path === cachedRoad(waypoints(stopsFor(d.route_id, d.direction)));
    return {
      id: d.id, branchId: d.branch_id ?? null, busId: d.bus_id, routeId: d.route_id, direction: d.direction,
      type: d.trip_type, routeName: d.route_name ?? plan.title, color: d.color ?? NO_ROUTE_COLOR, busName: d.bus_name, plate: d.plate,
      mine: d.driver_id === driver,
      driverName: d.driver_name, driverPhone: d.driver_phone,
      startAt: d.start_at, expectedEnd: plan.open ? null : d.expected_end, endedAt: d.ended_at, endReason: d.end_reason,
      active: activeTrip(d.bus_id)?.id === d.id, passed: stopsBehind(d.id), // an early bus has been there, whatever the timetable says
      audience: plan.audience ?? 'all', custom: !!plan.custom, self: !!plan.self, instant: !!plan.instant, note: plan.note ?? '',
      stops: plan.stops.map((s) => ({ id: s.id, name: s.name, lat: s.lat, lng: s.lng, via: s.via, at: s.at ?? d.start_at + (s.offset ?? 0) * 1000 })),
      path: usual ? null : path,
    };
  }));
  // What the schedules still have for this day and has not become a trip yet: for a day ahead, and for the rest of today.
  const ahead = Math.max(from, Date.now()), routeRows = ahead < to ? await all('SELECT id, name, color, branch_id FROM routes WHERE org_id = ?', req.user.orgId) : [], routeOf = new Map(routeRows.map((r) => [r.id, r]));
  const busRows = ahead < to ? await all('SELECT id, name FROM buses WHERE org_id = ?', req.user.orgId) : [], busName = new Map(busRows.map((b) => [b.id, b.name]));
  const later = ahead < to ? (await planned(req.user.orgId, ahead, to)).filter((r) => r.from >= ahead && routeOf.has(r.routeId) && (isRider(req.user) ? seesRoute(req.user, r.routeId) : canSee(req.user, r.branchId ?? routeOf.get(r.routeId).branch_id))) : [];
  const plannedTrips = later.map((r) => ({ key: `${r.planId}-${r.from}`, routeId: r.routeId, direction: r.direction, routeName: routeOf.get(r.routeId).name, color: routeOf.get(r.routeId).color ?? NO_ROUTE_COLOR, busName: busName.get(r.busId) ?? null, name: r.name, startAt: r.from, expectedEnd: r.to, days: r.days, by: r.by }));
  return { trips, planned: plannedTrips, notices: notices.filter((n) => !isRider(req.user) || n.route_id == null || seesRoute(req.user, n.route_id)).filter((n) => (n.branch_id == null && req.user.level !== 'vendor') || inScope(req.user, n.branch_id)).slice(0, 20) };
}

api.post('/admin/notices', can('trips'), async (req, res) => {
  const d = parse(z.object({ text: z.string().trim().min(1).max(1500), route_id: optionalId, branch_id: optionalId }), req.body, res);
  if (!d) return;
  if (await foreign(d, req, res)) return;
  const branch = await pickBranch(d.branch_id, req, res);
  if (branch === undefined) return;
  const id = await insert('INSERT INTO notices (org_id,branch_id,text,route_id,created_at) VALUES (?,?,?,?,?)', req.user.orgId, branch, d.text, d.route_id ?? null, Date.now());
  await changed(req);
  res.status(201).json({ id });
});

// ---------- trip history ----------
// Admins see every trip, a driver only their own.
api.get('/history', requireAuth(['admin', 'driver']), async (req, res) => {
  const d = parse(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }), req.query, res);
  if (!d) return;
  const from = new Date(`${d.date}T00:00:00`);
  if (Number.isNaN(from.getTime())) return res.status(400).json({ error: 'Invalid date' });
  const to = new Date(from);
  to.setDate(to.getDate() + 1);
  const range = [from.getTime(), to.getTime()];
  const own = req.user.role === 'driver';
  const [scope, ...scopeArgs] = scopeSql(req.user, 'branch_id');
  const [trips, stops] = await Promise.all([
    all(`SELECT * FROM trip_log WHERE org_id = ? AND started >= ? AND started < ?${own ? ' AND driver_id = ?' : ''}${scope} ORDER BY started DESC`, req.user.orgId, ...range, ...(own ? [req.user.id] : []), ...scopeArgs),
    all('SELECT * FROM stop_log WHERE org_id = ? AND started >= ? AND started < ? ORDER BY ts', req.user.orgId, ...range),
  ]);
  const kinds = await all("SELECT id, driver_type FROM users WHERE org_id = ? AND role = 'driver'", req.user.orgId);
  // Speed and positions from the phone's own record, and what happened on the way.
  const events = await all('SELECT bus_id, ts, type, value FROM trip_events WHERE org_id = ? AND ts >= ? AND ts < ? ORDER BY ts', req.user.orgId, range[0], range[1] + 86_400_000);
  const { of, unseen } = await carriedBetween(req.user.orgId, ...range, trips, !!orgOf(req.user.orgId).costs && (own || may(req.user, 'buses')));
  // A trip whose phone never sent a position is a trip too.
  const silent = unseen.filter((t) => (own ? t.driver_id === req.user.id : inScope(req.user, t.branch_id)));
  const shown = [...trips, ...silent];
  const speedsOf = await speedsDuring(shown.filter((t) => !t.no_gps));
  res.json(shown.map((t) => {
    if (t.no_gps) return { ...t, driver_type: kinds.find((u) => u.id === t.driver_id)?.driver_type ?? null, stops: [], events: [], topSpeed: null };
    const until = (t.ended ?? t.last_seen) + 60_000;
    return {
      ...t,
      ...of(t),
      driver_type: kinds.find((u) => u.id === t.driver_id)?.driver_type ?? null,
      stops: stops.filter((s) => s.bus_id === t.bus_id && s.started === t.started),
      events: events.filter((e) => e.bus_id === t.bus_id && e.ts >= t.started - 60_000 && e.ts <= until),
      topSpeed: topSpeedOf(speedsOf(t)),
    };
  }).sort((a, b) => b.started - a.started));
});

// ---------- error reports from the apps (read by the superadmin, see super.js) ----------
const logSchema = z.object({
  source: z.enum(['web', 'driver-app', 'rider-app', 'admin-app', 'api', 'server']).default('web'),
  level: z.enum(['error', 'warn']).default('error'),
  message: z.string().trim().min(1).max(500),
  detail: z.string().max(2000).optional(),
  route: z.string().max(200).optional(),
  user: z.string().max(120).optional(),
});

// Open to everyone, because an app may fail before anybody has logged in; so it is limited.
api.post('/logs', rateLimit({ windowMs: 60_000, limit: 30 }), (req, res) => {
  const d = parse(logSchema, req.body, res);
  if (!d) return;
  addLog(d);
  res.status(201).json({ ok: true });
});

// ---------- admin: users ----------
const roleSchema = z.enum(['driver', 'admin', 'rider']);

// Someone of a branch sees its riders and drivers. The team itself is the company admin's business.
api.get('/admin/users', can('view'), async (req, res) => {
  const [scope, ...args] = scopeSql(req.user, 'branch_id');
  const rows = await all(`SELECT * FROM users WHERE org_id = ? AND guest = FALSE${scope}${isScoped(req.user) ? " AND role <> 'admin'" : ''} ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, id`, req.user.orgId, ...args);
  res.json(rows.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, status: u.status, phone: u.phone, tripPhone: u.trip_phone ?? null, priority: !!u.priority, memberId: u.member_id ?? null, branchId: u.branch_id ?? null, driverType: u.driver_type, accessUntil: u.access_until ?? null, vendorId: u.vendor_id ?? null })));
});

// What the admin gives to riders, and what the customer pays for.
// Also when the time is over: this is where the admin sees what to pay.
const payer = [requireAuth(['admin'], { outside: true }), (req, res, next) => (orgOf(req.user.orgId) && req.user.role === 'admin' && may(req.user, 'company') && req.user.status === 'active' ? next() : res.status(403).json({ error: 'Not allowed' }))];
api.get('/admin/billing', payer, async (req, res) => {
  const o = orgOf(req.user.orgId);
  res.json({
    ...billingOf(o), ...priceList(), pricePerBus: billingOf(o).pricePerBus, payTo: process.env.PAY_TO || null,
    payments: (await all('SELECT * FROM payments WHERE org_id = ? ORDER BY from_at DESC', o.id)).map(paymentView),
  });
});

// What a plan, or more buses in this one, would cost now.
api.get('/admin/billing/quote', payer, async (req, res) => {
  const d = parse(wish, req.query, res);
  if (!d) return;
  const q = await offerFor(req.user.orgId, d);
  res.status(q.error ? 400 : 200).json(q);
});

api.get('/admin/org', can('view'), (req, res) => {
  const o = orgOf(req.user.orgId);
  res.json({ name: o.name, joinCode: may(req.user, 'company') ? o.join_code : null, maxBuses: billingOf(o).maxBuses, buses: busesFor(req.user).filter((b) => !b.guest).length, base: base(req), costs: !!o.costs, secureParcels: !!o.secure_parcels, duty: dutyOf(o.id) });
});

api.patch('/admin/org', admin, async (req, res) => {
  const d = parse(z.object({ name: name80.min(2).optional(), new_code: z.literal(true).optional(), costs: z.boolean().optional(), secure_parcels: z.boolean().optional(), duty: dutySchema.optional() }), req.body, res);
  if (!d) return;
  const o = orgOf(req.user.orgId);
  // Off while drivers are on duty would leave their duty open with nobody to end it: the office checks them out first.
  if (d.duty && !d.duty.on && dutyOf(o.id).on) {
    const open = await openDuties(o.id);
    if (open.length) return res.status(409).json({ error: `${open.length === 1 ? `${open[0].name} is` : `${open.length} drivers are`} still on duty. Check them out first.`, code: 'duty_open' });
  }
  await run('UPDATE organizations SET name = ?, join_code = ?, costs = ?, secure_parcels = ?, duty = ? WHERE id = ?', d.name ?? o.name, d.new_code ? newJoinCode() : o.join_code, bool(d.costs ?? o.costs), bool(d.secure_parcels ?? o.secure_parcels), d.duty ? JSON.stringify(d.duty) : o.duty, o.id);
  await loadOrgs();
  await changed(req);
  const what = [await diff(o, { name: d.name ?? o.name, costs: d.costs, secure_parcels: d.secure_parcels }, { name: 'Name', costs: ['Costs and cash on delivery', 'yes'], secure_parcels: ['Code for new parcels', 'yes'] }), d.duty && `Driver duty: ${d.duty.on ? 'on' : 'off'}${d.duty.shifts.map((s) => `, ${s.name} ${s.from} to ${s.to}`).join('')}${d.duty.checkout ? `, usual check-out ${d.duty.checkout.kind === 'time' ? d.duty.checkout.at : `after ${d.duty.checkout.hours} h`}` : ''}`, d.new_code && 'A new join code'].filter(Boolean).join('. ');
  if (what) await note(req.user, null, `Changed the organization. ${what}`);
  res.json({ ok: true });
});

const ON_TIME_SEC = 120; // the web's history page uses the same limit
/** Trips of the last days, and how late each one was at its last stop. A trip without a timetable is not measured. */
api.get('/admin/figures', can('view'), async (req, res) => {
  const d = parse(z.object({ days: z.coerce.number().int().min(1).max(92).default(7), branch: z.coerce.number().int().positive().optional() }), req.query, res);
  if (!d) return;
  if (d.branch && (!inScope(req.user, d.branch) || !(await get('SELECT 1 AS x FROM branches WHERE id = ? AND org_id = ?', d.branch, req.user.orgId)))) return res.status(404).json({ error: 'No such branch' });
  const [scope, ...args] = d.branch ? [' AND t.branch_id = ?', d.branch] : scopeSql(req.user, 't.branch_id');
  const rows = await all(`SELECT s.delay_sec AS delay FROM trip_log t
    LEFT JOIN stop_log s ON s.org_id = t.org_id AND s.bus_id = t.bus_id AND s.started = t.started
      AND s.seq = (SELECT MAX(x.seq) FROM stop_log x WHERE x.org_id = t.org_id AND x.bus_id = t.bus_id AND x.started = t.started)
    WHERE t.org_id = ? AND t.started >= ?${scope}`, req.user.orgId, Date.now() - d.days * 86_400_000, ...args);
  const late = rows.filter((r) => r.delay != null).map((r) => Math.max(0, r.delay));
  res.json({ trips: rows.length, measured: late.length, onTime: late.filter((s) => s <= ON_TIME_SEC).length, delaySec: late.length ? Math.round(late.reduce((a, b) => a + b, 0) / late.length) : null });
});

export const EMAIL_TAKEN = 'This email already has an account. If the person is in your list, change the role there; else ask them to join with your code.';
/** An account for someone else, in this organization. Returns its id, or null when the email is taken. */
export async function addAccount(orgId, d, role, branch, level = 'company') {
  if (!useSupabase) return createUser(d, role, orgId, branch, level);
  if (await get('SELECT 1 AS x FROM users WHERE email = ?', d.email)) return null;
  const authId = await createAccount(d.name, d.email, d.password);
  return authId && insert("INSERT INTO users (name,email,password_hash,role,auth_id,org_id,branch_id,admin_level) VALUES (?,?,'',?,?,?,?,?)", d.name, d.email, role, authId, orgId, branch, level);
}
/** What a driver is to this organization. */
const driverFields = { driver_type: z.enum(['permanent', 'contract', 'temporary']).optional(), access_until: when, vendor_id: optionalId };
async function saveDriver(id, d) {
  for (const k of Object.keys(driverFields)) if (d[k] !== undefined) await run(`UPDATE users SET ${k} = ? WHERE id = ?`, d[k], id);
}
const badVendor = async (id, req, res) => {
  if (id == null || (await get('SELECT 1 AS x FROM vendors WHERE id = ? AND org_id = ?', id, req.user.orgId))) return false;
  res.status(400).json({ error: 'No such vendor' });
  return true;
};

api.post('/admin/users', can('people'), async (req, res) => {
  const d = parse(registerSchema.extend({ role: roleSchema, phone: phone.optional(), branch_id: optionalId, access: accessSchema.optional(), ...driverFields }), req.body, res);
  if (!d || (await badVendor(d.vendor_id, req, res))) return;
  if (d.role === 'admin' && !may(req.user, 'company')) return res.status(403).json({ error: 'Only a company admin can add to the team' });
  const branch = d.role === 'admin' ? null : await pickBranch(d.branch_id, req, res);
  if (branch === undefined) return;
  const why = d.role === 'admin' && d.access && (await badAccess(d.access, req.user.orgId));
  if (why) return res.status(400).json({ error: why });
  if (d.role === 'driver' && d.phone && (await fixedTaken(d.phone))) return res.status(409).json({ error: 'Another driver has this number', code: 'phone_taken' });
  // A new team member starts without any branch, so stopping halfway cannot leave a company admin behind.
  const level = d.role === 'admin' && d.access ? 'dispatcher' : 'company';
  const id = await addAccount(req.user.orgId, d, d.role, branch, level);
  if (id == null) return res.status(409).json({ error: EMAIL_TAKEN });
  if (d.role === 'admin' && d.access) await giveAccess(id, d.access);
  if (d.phone) await run('UPDATE users SET phone = ? WHERE id = ?', d.phone, id);
  if (d.role === 'driver') await saveDriver(id, d);
  await changed(req);
  await note(req.user, branch, `Added ${d.name} as ${d.role === 'admin' ? 'a team member' : `a ${d.role}`}`, ['person', d.role === 'admin' ? null : id, d.name]);
  res.status(201).json({ id });
});

api.patch('/admin/users/:id', can('approve'), async (req, res) => {
  const d = parse(z.object({ role: roleSchema.optional(), phone: phone.optional(), priority: z.boolean().optional(), status: z.literal('active').optional(), branch_id: optionalId, access: accessSchema.optional(), ...driverFields }), req.body, res);
  if (!d || (await badVendor(d.vendor_id, req, res))) return;
  if (d.access && d.role !== 'admin') return res.status(400).json({ error: 'Access is only for someone who joins the team' });
  const person = await ownRow('users', req.params.id, req);
  const id = person?.id;
  if (!person) return res.status(404).json({ error: 'User not found' });
  // A dispatcher only lets people in. Someone of a branch never touches the team.
  if (!may(req.user, 'people') && Object.keys(d).some((k) => k !== 'status')) return res.status(403).json({ error: 'Your role does not allow this' });
  if (isScoped(req.user) && (person.role === 'admin' || d.role === 'admin')) return res.status(403).json({ error: 'Only a company admin can change the team' });
  if (d.role && id === req.user.id) return res.status(400).json({ error: "You can't change your own role" });
  if (person.status === 'pending' && d.role && d.role !== 'rider' && !d.status) return res.status(400).json({ error: 'Let this person in first' });
  const why = d.access && (await badAccess(d.access, req.user.orgId));
  if (why) return res.status(400).json({ error: why });
  const branch = d.branch_id === undefined ? undefined : await pickBranch(d.branch_id, req, res);
  if (d.branch_id !== undefined && branch === undefined) return;
  // A driver's fixed number belongs to the account: once written, the office cannot change it either.
  if ((d.role ?? person.role) === 'driver' && d.phone !== undefined && (d.phone || null) !== person.phone) {
    if (person.phone) return res.status(409).json({ error: 'The fixed number of a driver cannot be changed. The driver changes their number for trips on their phone.', code: 'phone_fixed' });
    if (d.phone && (await fixedTaken(d.phone, id))) return res.status(409).json({ error: 'Another driver has this number', code: 'phone_taken' });
  }
  if (d.status) await run('UPDATE users SET status = ? WHERE id = ?', d.status, id);
  if (branch !== undefined && person.role !== 'admin') await run('UPDATE users SET branch_id = ? WHERE id = ?', branch, id);
  if (d.role && d.role !== person.role) { // rights of an earlier role never come back by themselves
    await run('DELETE FROM user_branches WHERE user_id = ?', id);
    await run("UPDATE users SET admin_level = 'company', track_all = ?, vendor_id = NULL, driver_type = 'permanent', access_until = NULL WHERE id = ?", isPg ? false : 0, id);
  }
  if (d.access) await giveAccess(id, d.access); // before the role: nobody is a company admin for a moment
  if (d.role) await run('UPDATE users SET role = ? WHERE id = ?', d.role, req.params.id);
  if ((d.role ?? person.role) === 'driver') await saveDriver(id, d);
  if (d.phone !== undefined) await run('UPDATE users SET phone = ? WHERE id = ?', d.phone || null, req.params.id);
  if (d.priority !== undefined) await run('UPDATE users SET priority = ? WHERE id = ?', isPg ? d.priority : Number(d.priority), req.params.id);
  await changed(req);
  const now = await get('SELECT * FROM users WHERE id = ?', id);
  const what = await diff(person, now, { role: 'Role', branch_id: ['Branch', 'branches'], phone: ['Phone', 'hidden'], priority: ['Priority', 'yes'], driver_type: 'Contract', access_until: ['Access until', 'day'], vendor_id: ['Vendor', 'vendors'] });
  const team = person.role === 'admin' || now.role === 'admin';
  if (person.status === 'pending' && d.status) await note(req.user, now.branch_id, `Let ${person.name} in`, ['person', team ? null : id, person.name]);
  if (what) await note(req.user, team ? null : now.branch_id, `Changed ${person.name}. ${what}`, ['person', team ? null : id, person.name]);
  if (d.role && d.role !== person.role) dropUser(id); // its open connection still has the old rights
  res.json({ ok: true });
});

api.delete('/admin/users/:id', can('approve'), async (req, res) => {
  if (Number(req.params.id) === req.user.id) return res.status(400).json({ error: "You can't delete yourself" });
  const person = await ownRow('users', req.params.id, req);
  if (!person) return res.status(404).json({ error: 'User not found' });
  if (person.status !== 'pending' && !may(req.user, 'people')) return res.status(403).json({ error: 'Your role does not allow this' });
  if (isScoped(req.user) && person.role === 'admin') return res.status(403).json({ error: 'Only a company admin can change the team' });
  if (await get('SELECT 1 AS x FROM dispatches WHERE driver_id = ? AND ended_at IS NULL', person.id)) return res.status(409).json({ error: 'This driver is on a trip. End the trip first.' });
  // Someone who only asked to join is turned away; the account is theirs.
  await run(person.status === 'pending' ? "UPDATE users SET org_id = NULL, branch_id = NULL, status = 'active' WHERE id = ?" : 'DELETE FROM users WHERE id = ?', person.id);
  setWaiting(person.id, null);
  riders.remove(person.id);
  await changed(req);
  await note(req.user, person.role === 'admin' ? null : person.branch_id, person.status === 'pending' ? `Turned ${person.name} away` : `Deleted ${person.name}, ${person.role}`);
  dropUser(person.id);
  res.status(204).end();
});

// ---------- admin: routes / stops / schedules / depots ----------
const GONE = { routes: 'route', buses: 'vehicle' };
const remove = (table) => async (req, res) => {
  if (!(await (TABLES.has(table) ? ownRow : ownPart)(table, req.params.id, req))) return res.status(404).json({ error: 'Not found' });
  const gone = GONE[table] && (await ownRow(table, req.params.id, req));
  await run(`DELETE FROM ${table} WHERE id = ?`, req.params.id);
  await changed(req);
  if (gone) await note(req.user, gone.branch_id, `Deleted the ${GONE[table]} ${gone.name}`);
  res.status(204).end();
};
// A route cannot change under a bus that is on a trip.
async function busy(req, res) {
  if (!(await get('SELECT 1 AS x FROM dispatches WHERE route_id = ? AND org_id = ? AND ended_at IS NULL', req.params.id, req.user.orgId))) return false;
  res.status(409).json({ error: 'A trip is running on this route. End the trip first.' });
  return true;
}
api.delete('/admin/routes/:id', can('routes'), async (req, res) => {
  if ((await routeExists(req, res)) && !(await busy(req, res))) await remove('routes')(req, res);
});
api.delete('/admin/schedules/:id', can('routes'), remove('schedules'));
api.delete('/admin/buses/:id', can('buses'), async (req, res) => {
  if ((await ownRow('buses', req.params.id, req)) && activeTrip(Number(req.params.id))) return res.status(409).json({ error: 'This bus is on a trip. End the trip first.' });
  await leavePlace(req.user.orgId, () => remove('buses')(req, res));
});

// The company admin of a customer whose plan has ended also gets here: with fewer vehicles the next plan can be smaller.
const keeper = [requireAuth(['admin'], { outside: true }), (req, res, next) => {
  const no = noEntry(req.user);
  if (no && !(no.code === 'expired' && may(req.user, 'company'))) return res.status(403).json(no);
  return may(req.user, 'buses') ? next() : res.status(403).json({ error: 'Your role does not allow this' });
}];
/** Every vehicle of ours, also the deactivated ones, which are in no other list. */
api.get('/admin/vehicles', keeper, async (req, res) => {
  const [scope, ...args] = scopeSql(req.user, 'branch_id');
  res.json((await all(`SELECT id, name, plate, branch_id, off_at FROM buses WHERE org_id = ? AND guest = FALSE${scope} ORDER BY id LIMIT 2000`, req.user.orgId, ...args)).map((b) => ({ id: b.id, name: b.name, plate: b.plate, branchId: b.branch_id ?? null, off: b.off_at != null })));
});
/** Deactivated, a vehicle keeps its history but takes no place in the plan and drives no trips. */
api.put('/admin/buses/:id/active', keeper, async (req, res) => {
  // `instead_of`: an active vehicle that leaves in the same step, when every place of the plan is taken.
  const d = parse(z.object({ active: z.boolean(), instead_of: z.number().int().positive().optional() }), req.body, res);
  if (!d) return;
  const bus = await ownRow('buses', req.params.id, req), org = req.user.orgId;
  if (!bus) return res.status(404).json({ error: 'No such bus' });
  const out = d.instead_of && d.active ? await ownRow('buses', d.instead_of, req) : null;
  if (d.instead_of && (!out || out.off_at != null || bus.off_at == null)) return res.status(404).json({ error: 'No such bus' });
  if (out && activeTrip(out.id)) return res.status(409).json({ error: 'This bus is on a trip. End the trip first.' });
  if ((bus.off_at == null) === d.active) return res.json({ ok: true });
  if (!d.active && activeTrip(bus.id)) return res.status(409).json({ error: 'This bus is on a trip. End the trip first.' });
  const turn = async (b, on) => {
    await run('UPDATE buses SET off_at = ? WHERE id = ?', on ? null : Date.now(), b.id);
    if (on) return;
    // As when it is deleted: its schedules stay and need another vehicle.
    await run('UPDATE trip_plans SET bus_id = NULL WHERE bus_id = ? AND org_id = ?', b.id, org);
    await run("UPDATE planned_runs SET bus_id = NULL WHERE bus_id = ? AND org_id = ? AND state = 'waiting'", b.id, org);
  };
  const wrong = out ? await swapPlace(org, async () => { await turn(out, false); await turn(bus, true); })
    : await (d.active ? takePlace : leavePlace)(org, () => turn(bus, d.active));
  if (wrong) return res.status(wrong.status).json({ error: wrong.error, code: wrong.code });
  await changed(req);
  await note(req.user, bus.branch_id, `${d.active ? 'Activated' : 'Deactivated'} the vehicle ${bus.name}, ${bus.plate}${out ? ` in place of ${out.name}, ${out.plate}` : ''}`, ['bus', bus.id, bus.name]);
  res.json({ ok: true });
});
api.delete('/admin/notices/:id', can('trips'), remove('notices'));

const viaList = z.array(z.tuple([coordinates.lat, coordinates.lng])).max(30);
const place = z.object({ name: name80, ...coordinates });
const routePoint = place.extend({ via: viaList.optional(), back: z.tuple([coordinates.lat, coordinates.lng]).nullish() }); // back: where it is on the way back, across a divided road
const asText = (list) => (list?.length ? JSON.stringify(list) : null);
const clearVia = (routeId, seq) => run('UPDATE stops SET via = NULL WHERE route_id = ? AND seq = ?', routeId, seq);

// Dragged points between this stop and the next one.
api.put('/admin/stops/:id/via', can('routes'), async (req, res) => {
  const d = parse(z.object({ via: viaList }), req.body, res);
  if (!d) return;
  if (!(await ownPart('stops', req.params.id, req))) return res.status(404).json({ error: 'No such stop' });
  await run('UPDATE stops SET via = ? WHERE id = ?', d.via.length ? JSON.stringify(d.via) : null, req.params.id);
  await changed(req);
  res.json({ ok: true });
});

// Save an edited route. Stops keep their ids, so riders' chosen stops and learned travel times survive.
api.put('/admin/routes/:id', can('routes'), async (req, res) => {
  const point = routePoint.extend({ id: z.number().int().optional() });
  const d = parse(z.object({
    name: name80,
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    depot: point,
    stops: z.array(point).max(60),
    branch_id: optionalId,
  }), req.body, res);
  if (!d || !(await routeExists(req, res)) || (await busy(req, res))) return;
  const was = await ownRow('routes', req.params.id, req);
  const branch = d.branch_id === undefined ? undefined : await pickBranch(d.branch_id, req, res);
  if (d.branch_id !== undefined && branch === undefined) return;
  if (branch !== undefined) await run('UPDATE routes SET branch_id = ? WHERE id = ?', branch, req.params.id);
  const old = await all('SELECT id, lat, lng FROM stops WHERE route_id = ? ORDER BY seq', req.params.id);
  const points = [d.depot, ...d.stops];
  const last = old.at(-1); // the old base stop, unless the editor kept it as an ordinary stop
  const baseStop = last && haversine(last, base(req)) < 200 && !points.some((p) => p.id === last.id) ? last.id : undefined;
  points.push({ ...base(req), id: baseStop });

  const mine = new Set(old.map((s) => s.id));
  const kept = new Set();
  for (const [i, p] of points.entries()) {
    let id = p.id;
    if (mine.has(id) && !kept.has(id)) await run('UPDATE stops SET name = ?, lat = ?, lng = ?, seq = ? WHERE id = ?', p.name, p.lat, p.lng, i + 1, id);
    else id = await insert('INSERT INTO stops (route_id,name,lat,lng,seq) VALUES (?,?,?,?,?)', req.params.id, p.name, p.lat, p.lng, i + 1);
    kept.add(id);
    await run('UPDATE stops SET via = ?, back = ? WHERE id = ?', asText(p.via), i < points.length - 1 ? asText(p.back) : null, id);
  }
  for (const id of mine) if (!kept.has(id)) await run('DELETE FROM stops WHERE id = ?', id);
  await run("UPDATE routes SET name = ?, color = ?, direction = 'incoming' WHERE id = ?", d.name, d.color, req.params.id);
  await changed(req);
  const what = [await diff(was, { name: d.name, branch_id: branch }, { name: 'Name', branch_id: ['Branch', 'branches'] }), JSON.stringify(old.map((p) => [p.lat, p.lng])) !== JSON.stringify(points.map((p) => [p.lat, p.lng])) && `Stops: ${old.length} → ${points.length}, or moved`].filter(Boolean).join('. ');
  await note(req.user, branch === undefined ? was.branch_id : branch, `Changed the route ${d.name}${what ? `. ${what}` : ''}`, ['route', was.id, d.name]);
  res.json({ ok: true });
});

// With a depot, the whole route is made at once: depot -> stops -> base. Trips choose which way to drive it.
api.post('/admin/routes', can('routes'), async (req, res) => {
  const d = parse(z.object({
    name: name80,
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#2563eb'),
    depot: routePoint.optional(),
    stops: z.array(routePoint).max(60).default([]),
    branch_id: optionalId,
  }), req.body, res);
  if (!d) return;
  const branch = await pickBranch(d.branch_id, req, res);
  if (branch === undefined) return;
  const points = d.depot ? [d.depot, ...d.stops, base(req)] : [];
  const id = await insert('INSERT INTO routes (org_id,branch_id,name,color,direction) VALUES (?,?,?,?,?)', req.user.orgId, branch, d.name, d.color, d.depot ? 'incoming' : null); // 'incoming' marks fixed depot and base ends
  try {
    if (points.length) {
      await run(`INSERT INTO stops (route_id,name,lat,lng,seq) VALUES ${points.map(() => '(?,?,?,?,?)').join(',')}`,
        ...points.flatMap((p, i) => [id, p.name, p.lat, p.lng, i + 1]));
      for (const [i, p] of points.entries()) {
        if (p.via?.length || p.back) await run('UPDATE stops SET via = ?, back = ? WHERE route_id = ? AND seq = ?', asText(p.via), asText(p.back), id, i + 1);
      }
    }
  } catch (e) {
    await run('DELETE FROM routes WHERE id = ?', id); // never leave half a route behind
    throw e;
  }
  await changed(req);
  await note(req.user, branch, `Added the route ${d.name}`, ['route', id, d.name]);
  res.status(201).json({ id });
});

// The depot and the base are the fixed ends of a route with a direction.
api.delete('/admin/stops/:id', can('routes'), async (req, res) => {
  const s = await get(`SELECT s.seq, s.route_id, r.direction, (SELECT MIN(seq) FROM stops WHERE route_id = r.id) AS first, (SELECT MAX(seq) FROM stops WHERE route_id = r.id) AS last
    FROM stops s JOIN routes r ON r.id = s.route_id WHERE s.id = ? AND r.org_id = ?`, req.params.id, req.user.orgId);
  if (s && !(await ownPart('stops', req.params.id, req))) return res.status(404).json({ error: 'Not found' });
  if (s?.direction && (s.seq === s.first || s.seq === s.last)) return res.status(400).json({ error: 'The start and end of a route cannot be removed' });
  if (s) await clearVia(s.route_id, (await get('SELECT MAX(seq) AS n FROM stops WHERE route_id = ? AND seq < ?', s.route_id, s.seq)).n);
  await remove('stops')(req, res);
});

const routeExists = async (req, res) => {
  if (await ownRow('routes', req.params.id, req)) return true;
  res.status(404).json({ error: 'No such route' });
  return false;
};

api.post('/admin/routes/:id/stops', can('routes'), async (req, res) => {
  const d = parse(z.object({ name: name80, ...coordinates }), req.body, res);
  if (!d || !(await routeExists(req, res))) return;
  const { n } = await get('SELECT COALESCE(MAX(seq),0)+1 AS n FROM stops WHERE route_id = ?', req.params.id);
  const { direction } = await get('SELECT direction FROM routes WHERE id = ?', req.params.id);
  // Keep the destination last: a new stop goes just before it.
  const seq = direction && n > 2 ? n - 1 : n;
  await clearVia(req.params.id, seq - 1); // that leg now ends at the new stop
  if (seq !== n) await run('UPDATE stops SET seq = ? WHERE route_id = ? AND seq = ?', n, req.params.id, n - 1);
  const id = await insert('INSERT INTO stops (route_id,name,lat,lng,seq) VALUES (?,?,?,?,?)', req.params.id, d.name, d.lat, d.lng, seq);
  await changed(req);
  res.status(201).json({ id, seq });
});

api.post('/admin/routes/:id/schedules', can('routes'), async (req, res) => {
  const d = parse(z.object({ departure: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), direction: z.string().max(20).default('outbound') }), req.body, res);
  if (!d || !(await routeExists(req, res))) return;
  const id = await insert('INSERT INTO schedules (route_id,departure,direction) VALUES (?,?,?)', req.params.id, d.departure, d.direction);
  await changed(req);
  res.status(201).json({ id });
});

// ---------- admin: buses ----------
const nameOf = async (table, id) => (id == null || !TABLES.has(table) ? null : (await get(`SELECT name FROM ${table} WHERE id = ?`, id))?.name);
const busExtras = { icon: z.enum(['bus', 'coach', 'mini', 'double', 'car', 'vip', 'truck']).optional(), audience: z.enum(['all', 'regular', 'priority']).optional(), default_route_id: optionalId, default_driver_id: optionalId, branch_id: optionalId, type_id: optionalId, vendor_id: optionalId, km_per_l: z.number().min(0.1).max(100).nullable().optional(), service_due: when, blocked: z.boolean().optional() };
/** A draft type is not used yet. Answers the request when this one cannot be given to a bus. */
async function badType(id, req, res) {
  if (id == null || (await get("SELECT 1 AS x FROM transport_types WHERE id = ? AND org_id = ? AND status = 'active'", id, req.user.orgId))) return false;
  res.status(400).json({ error: 'No such transport type' });
  return true;
}
api.post('/admin/buses', can('buses'), async (req, res) => {
  const d = parse(z.object({ name: z.string().trim().min(1).max(60), plate: z.string().trim().min(2).max(30), route_id: optionalId, driver_id: optionalId, ...busExtras }), req.body, res);
  if (!d || (await foreign(d, req, res)) || (await badType(d.type_id, req, res)) || (await badVendor(d.vendor_id, req, res))) return;
  const branch = await pickBranch(d.branch_id, req, res);
  if (branch === undefined) return;
  try {
    let id;
    const wrong = await takePlace(req.user.orgId, async () => { id = await insert('INSERT INTO buses (org_id,branch_id,name,plate,route_id,driver_id,icon,audience,default_route_id,default_driver_id,type_id,vendor_id,km_per_l,service_due,blocked) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', req.user.orgId, branch, d.name, d.plate, d.route_id ?? null, d.driver_id ?? null, d.icon ?? null, d.audience ?? 'all', d.default_route_id ?? null, d.default_driver_id ?? null, d.type_id ?? null, d.vendor_id ?? null, d.km_per_l ?? null, d.service_due ?? null, Number(d.blocked ?? false)); });
    if (wrong) return res.status(wrong.status).json({ error: wrong.error, code: wrong.code });
    await changed(req);
    await note(req.user, branch, `Added the vehicle ${d.name}, ${d.plate}`, ['bus', id, d.name]);
    res.status(201).json({ id });
  } catch (e) {
    const off = isDuplicate(e) && (await get('SELECT 1 AS x FROM buses WHERE org_id = ? AND plate = ? AND off_at IS NOT NULL', req.user.orgId, d.plate));
    res.status(400).json({ error: off ? 'This plate belongs to a deactivated vehicle. Activate that one instead.' : isDuplicate(e) ? 'Plate already exists' : 'Could not create bus' });
  }
});

api.patch('/admin/buses/:id', can('buses'), async (req, res) => {
  const d = parse(z.object({ name: z.string().trim().min(1).max(60).optional(), route_id: optionalId, driver_id: optionalId, status: statusSchema.optional(), plate: z.string().trim().min(2).max(30).optional(), ...busExtras }), req.body, res);
  if (!d) return;
  const cur = await ownRow('buses', req.params.id, req);
  if (cur && (await foreign(d, req, res))) return;
  if (!cur) return res.status(404).json({ error: 'No such bus' });
  if ((await badType(d.type_id, req, res)) || (await badVendor(d.vendor_id, req, res))) return;
  if (activeTrip(cur.id) && (d.route_id !== undefined || d.driver_id !== undefined)) return res.status(409).json({ error: 'This bus is on a trip. End the trip first.' });
  const branch = d.branch_id === undefined ? cur.branch_id : await pickBranch(d.branch_id, req, res);
  if (branch === undefined) return;
  const n = { ...cur, ...d, branch_id: branch };
  try {
    const wrong = await newPlate(req.user.orgId, cur, n.plate, () => run('UPDATE buses SET name=?, plate=?, route_id=?, driver_id=?, icon=?, audience=?, default_route_id=?, default_driver_id=?, branch_id=?, type_id=?, vendor_id=?, km_per_l=?, service_due=?, blocked=? WHERE id=?', n.name, n.plate, n.route_id, n.driver_id, n.icon, n.audience ?? 'all', n.default_route_id, n.default_driver_id, n.branch_id ?? null, n.type_id ?? null, n.vendor_id ?? null, n.km_per_l ?? null, n.service_due ?? null, Number(n.blocked), cur.id));
    if (wrong) return res.status(wrong.status).json({ error: wrong.error, code: wrong.code });
    if (d.status !== undefined) await setStatus(cur.id, d.status);
  } catch (e) {
    if (isDuplicate(e)) return res.status(409).json({ error: 'Plate already exists' });
    throw e;
  }
  await changed(req);
  const what = await diff(cur, n, { name: 'Name', plate: 'Plate', type_id: ['Type', 'transport_types'], default_route_id: ['Usual route', 'routes'], default_driver_id: ['Usual driver', 'users'], branch_id: ['Branch', 'branches'], vendor_id: ['Owner', 'vendors'], audience: 'For', status: 'Condition', km_per_l: 'Km per litre', service_due: ['Next service', 'day'], blocked: ['Trips blocked', 'yes'] });
  if (what) await note(req.user, n.branch_id, `Changed ${n.name}. ${what}`, ['bus', cur.id, n.name], ['route', n.default_route_id !== cur.default_route_id ? n.default_route_id : null, await nameOf('routes', n.default_route_id)], ['person', n.default_driver_id !== cur.default_driver_id ? n.default_driver_id : null, await nameOf('users', n.default_driver_id)]);
  res.json({ ok: true });
});

// ---------- admin: trips ----------
const statusSchema = z.enum(['empty', 'seats', 'full', 'broken']).nullable();
const directionSchema = z.enum(['incoming', 'outgoing']);
const planPoint = routePoint.extend({ id: z.number().int().optional(), own: z.boolean().optional() });

// What a trip on this route would look like, optionally with changed stops, before it is created.
api.post('/admin/plan', can('trips'), async (req, res) => {
  const d = parse(z.object({ route_id: z.number().int().nullable(), direction: directionSchema.default('incoming'), points: z.array(planPoint).min(1).max(61).optional() })
    .refine((v) => v.route_id != null || v.points?.length > 1, 'Without a route, name at least a start and an end'), req.body, res);
  if (!d || (await foreign(d, req, res))) return;
  const plan = makePlan(d.route_id, d.direction, base(req), d.points);
  const last = d.route_id != null && await get('SELECT bus_id, driver_id, plan FROM dispatches WHERE route_id = ? AND direction = ? AND plan IS NOT NULL ORDER BY start_at DESC LIMIT 1', d.route_id, d.direction);
  const old = last && parsePlan(last.plan);
  res.json({
    ...plan,
    path: await roadPath(waypoints(plan.stops)),
    last: old ? { bus_id: last.bus_id, driver_id: last.driver_id, audience: old.audience, stops: old.stops.map(({ id, at }) => ({ id, at })) } : null,
  });
});

// Instant mode: creating a trip makes it active at once. The driver then shares the bus's position.
// `stops` (travel order, with times) is what this one trip does; the route itself is not changed.
api.post('/admin/trips', can('trips'), async (req, res) => {
  const d = parse(z.object({
    route_id: z.number().int().nullable(), // null: no fixed route, `stops` says where it goes
    type: z.enum(TRIP_TYPES).optional(),   // else what the vehicle is made for
    seats: z.number().int().min(0).max(200).optional(), // offered; else all that work
    bus_id: z.number().int(),
    driver_id: z.number().int(),
    direction: directionSchema.default('incoming'),
    start_at: z.number().int().optional(),
    expected_end: z.number().int().optional(),
    audience: z.enum(['all', 'regular', 'priority']).default('all'),
    note: z.string().trim().max(200).default(''),
    stops: z.array(planPoint.extend({ at: z.number().int() })).min(2).max(62).optional(),
  }), req.body, res);
  if (d) await createTrip(req, res, d);
});

// A driver with no trip picks a free bus and a route, and drives it now.
api.post('/driver/trips', requireAuth(['driver']), async (req, res) => {
  const d = parse(z.object({ route_id: z.number().int(), bus_id: z.number().int(), direction: directionSchema }), req.body, res);
  if (!d) return;
  const now = snapshot(req.user.orgId).find((b) => b.busId === d.bus_id);
  if (req.user.developer) { if (now?.trip && now.driverId !== req.user.id) busUpdate(closeTrip(d.bus_id, 'developer')); } // the debug driver takes any bus
  else if (now?.online && now.driverId !== req.user.id) return res.status(409).json({ error: 'Another driver is using this bus' });
  await createTrip(req, res, { ...d, driver_id: req.user.id, audience: now?.audience ?? 'all', note: '', self: true });
});

// Go on with a trip that was ended before the base or the depot.
api.post('/driver/resume', requireAuth(['driver']), async (req, res) => {
  const d = await lastEnded(req.user.id);
  if (!d) return res.status(404).json({ error: 'There is no unfinished trip to go on with' });
  const bus = snapshot(req.user.orgId).find((b) => b.busId === d.bus_id);
  if (!bus) return res.status(409).json({ error: 'This bus is deactivated' });
  if (bus.status === 'broken') return res.status(409).json({ error: 'This bus is marked as broken' });
  try {
    if (bus?.trip || (bus?.online && bus.driverId !== req.user.id)) throw Object.assign(new Error('busy'), { code: '23505' });
    await reopen(d);
  } catch (e) {
    if (isDuplicate(e)) return res.status(409).json({ error: 'This bus is on another trip now' });
    throw e;
  }
  await changed(req);
  res.json({ id: d.id });
});

api.post('/driver/pause', requireAuth(['driver']), async (req, res) => {
  const d = parse(z.object({ paused: z.boolean() }), req.body, res);
  if (!d) return;
  const bus = busFor(req.user, req.headers['x-bus-id']);
  const v = bus && (await setPaused(bus.id, d.paused));
  if (!v) return res.status(409).json({ error: 'No trip is running' });
  busUpdate(v);
  res.json({ ok: true });
});

// ---------- "I am waiting here" ----------
api.get('/waiting', requireAuth(['rider']), (req, res) => res.json(waitingOf(req.user.id)));
const BESIDE_M = 300; // a point further from the road than this is not beside it, also where the road is only a straight line
const waitSchema = z.object({
  stopId: z.number().int().nullish(), // null without `spot`: not waiting any more
  spot: z.object(coordinates).optional(), // a point of the road of this trip:
  tripId: z.number().int().positive().optional(),
}).refine((d) => d.stopId !== undefined || d.spot);
// Only for a trip that runs and still comes there: where no bus comes, nobody can be picked up.
api.post('/waiting', requireAuth(['rider']), (req, res) => {
  const d = parse(waitSchema, req.body, res), { id, orgId } = req.user;
  if (!d) return;
  if (d.stopId == null && !d.spot) { setWaiting(id, null); return res.json({ ok: true }); }
  const buses = busesFor(req.user).filter((b) => b.trip && forRiders(b.trip.type) && (d.stopId != null || b.trip.id === d.tripId));
  let bus, place;
  if (d.stopId != null) {
    const soon = (b) => (b.trip.id === d.tripId ? -1 : b.etas?.find((e) => e.stopId === d.stopId)?.seconds ?? Infinity);
    for (const b of buses.toSorted((x, y) => soon(x) - soon(y))) { place = stopsAhead(b.trip.id).find((s) => s.id === d.stopId); if (place) { bus = b; break; } }
  } else if (buses.length) {
    const stops = roadOfTrip(d.tripId), off = stops.length < 2 ? Infinity : snapToPolyline(d.spot, pointsOf(cachedRoad(waypoints(stops)) ?? stops.map((s) => [s.lat, s.lng]))).dist;
    if (off > BESIDE_M) return res.status(409).json({ error: 'This bus does not drive there', code: 'off_road' });
    if (wentBy(d.tripId, d.spot, off)) return res.status(409).json({ error: 'This bus has already passed there', code: 'went_by' });
    [bus] = buses; place = d.spot;
  }
  if (!bus) return res.status(404).json({ error: 'No trip comes there now', code: 'no_trip' });
  if (riders.mine(id)?.state === 'onboard') { riders.missed(id, Date.now(), 'off'); tellSeats(req); } // nobody waits and rides at once
  setWaiting(id, { orgId, branchId: bus.branchId ?? null, tripId: bus.trip.id, stopId: d.stopId ?? null, lat: place.lat, lng: place.lng });
  return res.json({ ok: true, tripId: bus.trip.id });
});
// Who stands there: only for those who pick them up.
api.get('/waiting/people', requireAuth(['driver', 'admin']), async (req, res) => {
  const d = parse(z.object({ spot: z.coerce.number().int().positive() }), req.query, res);
  if (!d) return;
  const list = peopleAt(req.user.orgId, d.spot, (branch) => inScope(req.user, branch));
  const users = list.length ? await all(`SELECT id, name, member_id, phone, priority FROM users WHERE org_id = ? AND id IN (${list.map(() => '?').join(',')})`, req.user.orgId, ...list.map((p) => p.userId)) : [];
  res.json(list.flatMap((p) => { const u = users.find((x) => x.id === p.userId); return u ? [{ name: u.name, memberId: u.member_id ?? null, phone: u.phone ?? null, priority: !!u.priority, since: p.since }] : []; }));
});

// ---------- "I am waiting here" with automatic boarding (see riders.js) ----------
async function riderOf(req, profile = {}, wants = false) {
  const row = await get('SELECT * FROM users WHERE id = ?', req.user.id); // the admin decides who is a priority rider, not the phone
  return { id: req.user.id, orgId: req.user.orgId, branchId: req.user.branchId, name: req.user.name, email: row?.email ?? null, profile: { ...profile, memberId: row?.member_id ?? profile.memberId, avatarUrl: row?.avatar_url, phone: row?.phone, priority: !!row?.priority }, wants };
}
/** The driver's list of seats follows. A failure there is not the rider's: their next place tries again. */
const tellSeats = (req) => riders.tellSeats(req.user.id, phoneSeats).catch((e) => console.error('[seats]', e.message));
const hereSchema = z.object({
  ...coordinates,
  accuracy: z.number().min(0).nullish(), // metres
  profile: z.object({ name: z.string().max(60).optional(), memberId: z.string().max(20).optional(), priority: z.boolean().optional() }).optional(),
  waiting: z.boolean().default(true), // false: only watching for the bus, not asking to be counted as waiting
});
api.post('/here', requireAuth(['rider']), async (req, res) => {
  const d = parse(hereSchema, req.body, res);
  if (!d) return;
  const out = riders.update(await riderOf(req, d.profile, d.waiting), d, busesFor(req.user));
  await tellSeats(req);
  res.json({ ...out, ...waitingOf(req.user.id), ...ridersFor(req.user) });
});
// "I am on this bus", by hand
api.post('/here/board', requireAuth(['rider']), async (req, res) => {
  const d = parse(z.object({ busId: z.number().int(), lat: z.number().min(-90).max(90).nullish(), lng: z.number().min(-180).max(180).nullish(), accuracy: z.number().min(0).nullish() }), req.body, res);
  if (!d) return;
  const out = riders.boardByHand(await riderOf(req), d.busId, d.lat != null && d.lng != null ? d : null, busesFor(req.user));
  if (!out) return res.status(409).json({ error: 'You are not near this bus, or its trip is over', code: 'not_there' });
  await tellSeats(req);
  res.json(out);
});
api.delete('/here', requireAuth(['rider']), (req, res) => { riders.remove(req.user.id); res.json({ ok: true }); });
api.post('/here/missed', requireAuth(['rider']), async (req, res) => {
  const ok = riders.missed(req.user.id, Date.now(), ['off', 'wrong'].includes(req.body?.why) ? req.body.why : null);
  await tellSeats(req);
  res.json({ ok, ...ridersFor(req.user) });
});
api.get('/here', requireAuth(['rider']), (req, res) => {
  const r = riders.mine(req.user.id);
  res.json({ active: !!r, wants: !!r?.wants, state: r?.state ?? null, busId: r?.busId ?? null, tripId: r?.tripId ?? null, busName: r?.busId != null ? busesFor(req.user).find((b) => b.busId === r.busId)?.name ?? null : null, sure: !!r?.sure, ...ridersFor(req.user) });
});
// Names and IDs are public; e-mail and positions only for the driver and the admin.
api.get('/riders', anyUser, (req, res) => {
  res.json({ ...ridersFor(req.user), ...(['driver', 'admin'].includes(req.user.role) ? { people: riderDetailFor(req.user) } : {}) });
});

api.post('/driver/sync', requireAuth(['driver']), async (req, res) => {
  const d = parse(z.object({ sentAt: z.number(), items: z.array(z.any()).max(MAX_ITEMS), got: z.array(z.number()).max(50).optional(), seen: z.array(z.number()).max(50).optional() }), req.body, res);
  if (!d) return;
  const { views, trip } = await sync(req.user.id, d.items, d.sentAt);
  views.forEach(busUpdate);
  res.json({ ok: true, trip, messages: news(req.user.id, d.got, d.seen) }); // the app has no socket while its screen is off
});

api.post('/driver/live', requireAuth(['driver']), rateLimit({ windowMs: 1000, limit: 3, keyGenerator: (r) => String(r.user?.id ?? r.ip) }), async (req, res) => {
  const d = parse(z.object({ sentAt: z.number(), fix: z.object({ trip: z.number().int(), lat: z.number(), lng: z.number(), ts: z.number().int(), speed: z.number().nullish(), heading: z.number().nullish(), accuracy: z.number().nullish() }) }), req.body, res);
  if (!d) return;
  const { view, trip } = await live(req.user.id, d.fix, d.sentAt);
  if (view) busUpdate(view);
  res.json({ ok: true, trip });
});

api.post('/driver/report', requireAuth(['driver']), async (req, res) => {
  const d = parse(z.object({ kind: z.enum(['jam', 'late', 'accident']).nullable() }), req.body, res);
  if (!d) return;
  const bus = busFor(req.user, req.headers['x-bus-id']);
  const view = bus && setReport(bus.id, d.kind);
  if (!view) return res.status(409).json({ error: 'There is no trip to report about' });
  busUpdate(view);
  res.json({ ok: true });
});

api.post('/driver/status', requireAuth(['driver']), async (req, res) => {
  const d = parse(z.object({ status: statusSchema }), req.body, res);
  if (!d) return;
  const bus = busFor(req.user, req.headers['x-bus-id']);
  if (!bus) return res.status(409).json({ error: 'Choose your ride first' });
  const trip = activeTrip(bus.id), now = Date.now();
  // For the history and the reports. A phone that saves up its events sends this through /driver/sync.
  if (d.status === 'broken' && trip) await run('INSERT INTO trip_events (org_id,trip_id,bus_id,driver_id,phone_ts,ts,type,value) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING', req.user.orgId, trip.id, bus.id, trip.driver_id, now, now, 'status', d.status);
  busUpdate(await setStatus(bus.id, d.status));
  res.json({ ok: true });
});

async function createTrip(req, res, d) {
  const r = await startTrip(req, d);
  if (r.error) return res.status(r.status).json({ error: r.error, code: r.code });
  res.status(201).json(r);
}
/** Starts a trip for a person of the office, a driver or the planner (`d.run`): only `req.user` is read. Returns {id} or {status, error}. */
export async function startTrip(req, d) {
  const now = Date.now(), org = orgOf(req.user.orgId);
  // Also for who is still finishing a trip after the plan ended.
  if (billingOf(org, now).state === 'expired') return { status: 403, code: 'expired', error: `The service is paused for ${org.name}. Ask its admin.` };
  const x = await examine(req.user, d, { byPlan: !!d.run }), stop = x.checks.find((c) => c.level === 'stop');
  if (!stop && !x.route && !d.stops) return { status: 400, error: 'Without a route, say where the trip starts and ends' };
  if (stop) return { status: stop.status, error: stop.text };
  const { route, bus, driver, kind, branch } = x;
  let stops, startAt, end;
  if (d.stops) {
    stops = numberStops(d.route_id, d.stops, ownNumbers());
    if (stops.some((s, i) => i && s.at < stops[i - 1].at)) return { status: 400, error: 'Each stop must be later than the one before it' };
    startAt = stops[0].at;
    end = stops.at(-1).at;
  } else {
    const usual = makePlan(d.route_id, d.direction, base(req));
    if (!usual.meters) return { status: 400, error: 'This route needs at least a start and an end' };
    startAt = d.start_at ?? now;
    end = d.expected_end ?? startAt + usual.seconds * 1000;
    stops = usual.stops.map(({ offset, ...s }) => ({ ...s, at: Math.round(startAt + (offset / usual.seconds) * (end - startAt)) }));
  }
  if (Math.abs(startAt - now) > 86_400_000) return { status: 400, error: 'The start must be within a day of now' };
  if (end <= startAt || end - startAt > 86_400_000) return { status: 400, error: 'The end must be after the start, within a day' };
  const title = route ? undefined : `${stops[0].name} → ${stops.at(-1).name}`;
  const plan = JSON.stringify({ title, capacity: kind.capacity, needs: kind.needs, custom: !!route && isCustom(d.route_id, d.direction, stops), note: d.note, audience: d.audience, self: d.self, stops });
  let id;
  try {
    id = await insert('INSERT INTO dispatches (org_id,branch_id,route_id,bus_id,driver_id,direction,created_at,start_at,expected_end,plan,trip_type,seats,load_kg) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)', req.user.orgId, branch, d.route_id, d.bus_id, d.driver_id, d.direction, now, startAt, end, plan, kind.type, kind.seats, kind.load);
  } catch (e) {
    if (isDuplicate(e)) return { status: 409, error: 'This bus or driver is already on a trip' };
    throw e;
  }
  const previous = busForDriver(d.driver_id);
  if (previous) resetBus(previous.id);
  resetBus(d.bus_id);
  await run('UPDATE buses SET driver_id = NULL WHERE driver_id = ? AND id <> ?', d.driver_id, d.bus_id);
  await run('UPDATE buses SET route_id = ?, driver_id = ?, status = NULL, status_at = NULL WHERE id = ?', d.route_id, d.driver_id, d.bus_id);
  await changed(req);
  const filled = route ? await fillTrip(id, route) : null, warnings = x.checks.map((c) => c.text);
  const got = filled && [filled.seats && `Regular riders with a seat: ${filled.seats}`, filled.parcels && `Parcels that got on: ${filled.parcels}`, filled.left.length && `Not on it: ${filled.left.join('; ')}`].filter(Boolean);
  await note(req.user, branch, [`Started ${bus.name} on ${route?.name ?? title} with ${driver.name}`, ...(got ?? []), ...warnings.map((w) => `Warning: ${w}`)].join('. '),
    ['trip', id, `Trip ${id}`], ['bus', bus.id, bus.name], ['person', driver.id, driver.name], ['route', route?.id, route?.name]);
  return { id, warnings, filled };
}

api.post('/admin/trips/:id/end', can('trips'), async (req, res) => {
  const d = await ownRow('dispatches', req.params.id, req);
  if (!d || d.ended_at || activeTrip(d.bus_id)?.id !== Number(req.params.id)) return res.status(404).json({ error: 'This trip has already ended' });
  busUpdate(closeTrip(d.bus_id));
  const bus = await get('SELECT name, guest FROM buses WHERE id = ?', d.bus_id);
  await note(req.user, d.branch_id, `Ended the trip of ${bus?.name ?? 'a bus'}`, ['trip', d.id, `Trip ${d.id}`], ['bus', bus?.guest ? null : d.bus_id, bus?.name]);
  res.json({ ok: true });
});
