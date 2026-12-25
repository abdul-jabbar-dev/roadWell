// Branches (depots) of an organization, and who works in which. An organization without branches works as one whole.
import express from 'express';
import { z } from 'zod';
import { all, get, run, isDuplicate, isPg } from './db.js';
import { requireAuth, forgetSessions } from './auth.js';
import { newJoinCode, orgOf } from './orgs.js';
import { oneBranch, PLANS } from './billing.js';
import { LEVELS, may, inScope, isScoped } from './scope.js';
import { snapshot, reload } from './tracking.js';
import { toOrg, dropUser } from './realtime.js';

export const branchApi = express.Router();
const login = requireAuth(['admin']);
// On each route and not on the router: requests for the other /admin routes pass through here too.
const need = (what) => (req, res, next) => login(req, res, () => (may(req.user, what) ? next() : res.status(403).json({ error: 'Your role does not allow this' })));
const parse = (schema, body, res) => {
  const r = schema.safeParse(body);
  if (r.success) return r.data;
  res.status(400).json({ error: 'Invalid input', details: r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) });
  return null;
};
const name = z.string().trim().min(2).max(80);
const code = z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,12}$/, 'Use 2 to 12 letters, digits or -');
const address = z.string().trim().max(200);

async function changed(orgId) {
  await reload();
  forgetSessions();
  toOrg(orgId, 'config:changed');
}
/** The branch, if this person may work in it. */
async function own(req) {
  const id = Number(req.params.id);
  const b = Number.isSafeInteger(id) && id > 0 ? await get('SELECT * FROM branches WHERE id = ? AND org_id = ?', id, req.user.orgId) : null;
  return b && inScope(req.user, b.id) ? b : null;
}
const missing = (res) => res.status(404).json({ error: 'No such branch' });

branchApi.get('/branches', need('view'), async (req, res) => {
  const [rows, people, routes, admins] = await Promise.all([
    all('SELECT * FROM branches WHERE org_id = ? ORDER BY name', req.user.orgId),
    all("SELECT branch_id, role, COUNT(*) AS n FROM users WHERE org_id = ? AND status = 'active' AND guest = FALSE AND branch_id IS NOT NULL GROUP BY branch_id, role", req.user.orgId),
    all('SELECT branch_id, COUNT(*) AS n FROM routes WHERE org_id = ? AND branch_id IS NOT NULL GROUP BY branch_id', req.user.orgId),
    all("SELECT ub.branch_id, u.name FROM user_branches ub JOIN users u ON u.id = ub.user_id WHERE u.org_id = ? AND u.role = 'admin' AND u.admin_level = 'branch' ORDER BY u.name", req.user.orgId),
  ]);
  const buses = snapshot(req.user.orgId).filter((b) => !b.guest);
  const count = (id, role) => people.find((p) => p.branch_id === id && p.role === role)?.n ?? 0;
  res.json(rows.filter((b) => inScope(req.user, b.id)).map((b) => {
    const mine = buses.filter((x) => x.branchId === b.id);
    return {
      id: b.id, name: b.name, code: b.code, address: b.address, status: b.status, joinCode: may(req.user, 'approve') ? b.join_code : null,
      managers: admins.filter((a) => a.branch_id === b.id).map((a) => a.name),
      buses: mine.length, onRoad: mine.filter((x) => x.trip).length, broken: mine.filter((x) => x.status === 'broken').length,
      routes: routes.find((r) => r.branch_id === b.id)?.n ?? 0, riders: count(b.id, 'rider'), drivers: count(b.id, 'driver'),
    };
  }));
});

/** A plan of a few days has one branch. Answers the request when there may not be another. */
async function noMore(req, res) {
  if (!oneBranch(orgOf(req.user.orgId)) || !(await get("SELECT 1 AS x FROM branches WHERE org_id = ? AND status = 'active'", req.user.orgId))) return false;
  res.status(402).json({ error: `A plan of less than ${PLANS.daily.oneBranchUnder} days has one branch. Take ${PLANS.daily.oneBranchUnder} days or more for others.`, code: 'branch_limit' });
  return true;
}
branchApi.post('/branches', need('company'), async (req, res) => {
  const d = parse(z.object({ name, code, address: address.default(''), copy_routes_from: z.number().int().positive().nullable().optional() }), req.body, res);
  if (!d) return;
  if (d.copy_routes_from != null && !(await get('SELECT 1 AS x FROM branches WHERE id = ? AND org_id = ?', d.copy_routes_from, req.user.orgId))) return res.status(400).json({ error: 'No such branch to copy from' });
  if (await noMore(req, res)) return;
  let id;
  try {
    id = (await get('INSERT INTO branches (org_id,name,code,address,join_code,created_at) VALUES (?,?,?,?,?,?) RETURNING id', req.user.orgId, d.name, d.code, d.address, newJoinCode(), Date.now())).id;
  } catch (e) {
    if (isDuplicate(e)) return res.status(409).json({ error: 'Another branch has this code' });
    throw e;
  }
  if (d.copy_routes_from != null) {
    for (const r of await all('SELECT * FROM routes WHERE org_id = ? AND branch_id = ? ORDER BY id', req.user.orgId, d.copy_routes_from)) {
      const copy = (await get('INSERT INTO routes (org_id,branch_id,name,color,direction) VALUES (?,?,?,?,?) RETURNING id', req.user.orgId, id, r.name, r.color, r.direction)).id;
      await run('INSERT INTO stops (route_id,name,lat,lng,seq,via,back) SELECT c.id, s.name, s.lat, s.lng, s.seq, s.via, s.back FROM stops s JOIN routes c ON c.id = ? WHERE s.route_id = ? ORDER BY s.seq', copy, r.id);
    }
  }
  await changed(req.user.orgId);
  res.status(201).json({ id });
});

branchApi.patch('/branches/:id', need('branch'), async (req, res) => {
  const d = parse(z.object({ name: name.optional(), code: code.optional(), address: address.optional(), status: z.enum(['active', 'paused']).optional(), new_code: z.literal(true).optional() }), req.body, res);
  if (!d) return;
  const b = await own(req);
  if (!b) return missing(res);
  if (d.status === 'active' && b.status !== 'active' && (await noMore(req, res))) return;
  try {
    await run('UPDATE branches SET name = ?, code = ?, address = ?, status = ?, join_code = ? WHERE id = ?', d.name ?? b.name, d.code ?? b.code, d.address ?? b.address, d.status ?? b.status, d.new_code ? newJoinCode() : b.join_code, b.id);
  } catch (e) {
    if (isDuplicate(e)) return res.status(409).json({ error: 'Another branch has this code' });
    throw e;
  }
  await changed(req.user.orgId);
  res.json({ ok: true });
});

// Only an empty branch: deleting must never take buses, people or routes with it. History stays, without the branch.
branchApi.delete('/branches/:id', need('company'), async (req, res) => {
  const b = await own(req);
  if (!b) return missing(res);
  const { n } = await get('SELECT (SELECT COUNT(*) FROM buses WHERE branch_id = ? AND guest = FALSE AND off_at IS NULL) + (SELECT COUNT(*) FROM routes WHERE branch_id = ?) + (SELECT COUNT(*) FROM users WHERE branch_id = ? AND guest = FALSE) AS n', b.id, b.id, b.id);
  if (n > 0) return res.status(409).json({ error: 'Move or delete the buses, routes and people of this branch first' });
  const staff = await all('SELECT user_id FROM user_branches WHERE branch_id = ?', b.id);
  await run('DELETE FROM branches WHERE id = ?', b.id);
  await changed(req.user.orgId);
  for (const s of staff) dropUser(s.user_id); // their open connections still have the old branch
  res.status(204).end();
});

// ---------- the team: people with admin rights ----------
branchApi.get('/team', need('company'), async (req, res) => {
  const [people, access] = await Promise.all([
    all("SELECT id, name, email, phone, admin_level, track_all, vendor_id FROM users WHERE org_id = ? AND role = 'admin' ORDER BY name", req.user.orgId),
    all('SELECT ub.user_id, ub.branch_id FROM user_branches ub JOIN users u ON u.id = ub.user_id WHERE u.org_id = ?', req.user.orgId),
  ]);
  res.json(people.map((p) => ({ id: p.id, name: p.name, email: p.email, phone: p.phone, level: p.admin_level, trackAll: !!p.track_all, vendorId: p.vendor_id ?? null, branchIds: access.filter((a) => a.user_id === p.id).map((a) => a.branch_id), me: p.id === req.user.id })));
});

export const accessSchema = z.object({ level: z.enum(LEVELS), branch_ids: z.array(z.number().int().positive()).max(200).default([]), track_all: z.boolean().default(false), vendor_id: z.number().int().positive().nullable().default(null) });
/** Why this access cannot be given, or null. */
export async function badAccess(d, orgId) {
  if (d.level === 'company') return null;
  if (d.level === 'vendor') return d.vendor_id && (await get('SELECT 1 AS x FROM vendors WHERE id = ? AND org_id = ?', d.vendor_id, orgId)) ? null : 'Choose a vendor';
  const ids = [...new Set(d.branch_ids)];
  if (!ids.length) return 'Choose at least one branch';
  const { n } = await get(`SELECT COUNT(*) AS n FROM branches WHERE org_id = ? AND id IN (${ids.map(() => '?').join(',')})`, orgId, ...ids);
  return Number(n) === ids.length ? null : 'No such branch';
}
export async function giveAccess(userId, d) {
  const vendor = d.level === 'vendor', company = d.level === 'company', trackAll = !company && !vendor && d.track_all;
  // First take away, then give: stopping halfway leaves too few rights, never too many.
  await run('DELETE FROM user_branches WHERE user_id = ?', userId);
  await run('UPDATE users SET admin_level = ?, track_all = ?, branch_id = NULL, vendor_id = ? WHERE id = ?', d.level, isPg ? trackAll : Number(trackAll), vendor ? d.vendor_id : null, userId);
  if (!company && !vendor) for (const b of new Set(d.branch_ids)) await run('INSERT INTO user_branches (user_id, branch_id) VALUES (?, ?)', userId, b);
}

branchApi.put('/users/:id/access', need('company'), async (req, res) => {
  const d = parse(accessSchema, req.body, res);
  if (!d) return;
  const id = Number(req.params.id);
  if (id === req.user.id) return res.status(400).json({ error: "You can't change your own access" });
  const person = Number.isSafeInteger(id) ? await get("SELECT id FROM users WHERE id = ? AND org_id = ? AND role = 'admin'", id, req.user.orgId) : null;
  if (!person) return res.status(404).json({ error: 'No such team member' });
  const why = await badAccess(d, req.user.orgId);
  if (why) return res.status(400).json({ error: why });
  await giveAccess(id, d);
  await changed(req.user.orgId);
  dropUser(id);
  res.json({ ok: true });
});

/**
 * The branch for something new or moved: undefined after answering the request with an error.
 * Someone of one branch need not name it.
 */
export async function pickBranch(asked, req, res) {
  const u = req.user;
  const id = asked ?? (isScoped(u) && u.branchIds.length === 1 ? u.branchIds[0] : null);
  if (id == null && !isScoped(u)) return null;
  if (id == null || !inScope(u, id) || !(await get('SELECT 1 AS x FROM branches WHERE id = ? AND org_id = ?', id, u.orgId))) {
    res.status(400).json({ error: 'Choose a branch' });
    return undefined;
  }
  return id;
}
