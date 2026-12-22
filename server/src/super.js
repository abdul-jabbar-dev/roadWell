// For us, the people who run Routewell: customers and their plans. A superadmin sees counts, never a customer's
// passengers or positions.
import express from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { all, get, run, isDuplicate } from './db.js';
import { requireAuth, forgetSessions, createAccount, useSupabase } from './auth.js';
import { loadOrgs, orgOf, newJoinCode } from './orgs.js';
import { reload } from './tracking.js';
import { toOrg, dropOrg } from './realtime.js';
import { getLogs, clearLogs } from './logs.js';

export const superApi = express.Router();
superApi.use(requireAuth(['superadmin'], { outside: true }));

const parse = (schema, body, res) => {
  const r = schema.safeParse(body);
  if (r.success) return r.data;
  res.status(400).json({ error: 'Invalid input', details: r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) });
  return null;
};
const campus = z.object({ name: z.string().trim().min(1).max(80), lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
const name = z.string().trim().min(2).max(120);
const buses = z.number().int().min(1).max(1000);

superApi.get('/orgs', async (_req, res) => {
  const rows = await all(`SELECT o.*,
      (SELECT COUNT(*) FROM buses b WHERE b.org_id = o.id) AS buses,
      (SELECT COUNT(*) FROM users u WHERE u.org_id = o.id AND u.status = 'active') AS users,
      (SELECT COUNT(*) FROM dispatches d WHERE d.org_id = o.id AND d.created_at > ?) AS trips,
      (SELECT MAX(d.created_at) FROM dispatches d WHERE d.org_id = o.id) AS last_trip
    FROM organizations o ORDER BY o.name`, Date.now() - 30 * 86_400_000);
  res.json(rows.map((o) => ({
    id: o.id, name: o.name, joinCode: o.join_code, status: o.status, maxBuses: o.max_buses, createdAt: o.created_at,
    campus: { name: o.campus_name, lat: o.campus_lat, lng: o.campus_lng }, buses: o.buses, users: o.users, trips30: o.trips, lastTrip: o.last_trip,
  })));
});

// A new customer, with the first admin, who does the rest in the app.
superApi.post('/orgs', async (req, res) => {
  const d = parse(z.object({
    name, campus, max_buses: buses.default(5),
    admin: z.object({ name: name.max(80), email: z.string().trim().toLowerCase().email().max(120), password: z.string().min(8).max(100) }),
  }), req.body, res);
  if (!d) return;
  const taken = () => res.status(409).json({ error: 'The admin’s email already has an account' });
  if (await get('SELECT 1 AS x FROM users WHERE email = ?', d.admin.email)) return taken();
  const authId = useSupabase ? await createAccount(d.admin.name, d.admin.email, d.admin.password) : null;
  if (useSupabase && !authId) return taken();
  const org = await get('INSERT INTO organizations (name,join_code,campus_name,campus_lat,campus_lng,max_buses,created_at) VALUES (?,?,?,?,?,?,?) RETURNING id, join_code',
    d.name, newJoinCode(), d.campus.name, d.campus.lat, d.campus.lng, d.max_buses, Date.now());
  try {
    await run("INSERT INTO users (org_id,name,email,password_hash,role,auth_id) VALUES (?,?,?,?,'admin',?)",
      org.id, d.admin.name, d.admin.email, useSupabase ? '' : await bcrypt.hash(d.admin.password, 10), authId);
  } catch (e) {
    await run('DELETE FROM organizations WHERE id = ?', org.id); // never leave a customer nobody can log in to
    if (isDuplicate(e)) return taken();
    throw e;
  }
  await loadOrgs();
  res.status(201).json({ id: org.id, joinCode: org.join_code });
});

superApi.patch('/orgs/:id', async (req, res) => {
  const d = parse(z.object({ name: name.optional(), campus: campus.optional(), max_buses: buses.optional(), status: z.enum(['active', 'suspended']).optional(), new_code: z.literal(true).optional() }), req.body, res);
  if (!d) return;
  const o = orgOf(Number(req.params.id));
  if (!o) return res.status(404).json({ error: 'No such organization' });
  const moved = d.campus && (d.campus.lat !== o.campus_lat || d.campus.lng !== o.campus_lng);
  // Every saved route ends at the old campus.
  if (moved && (await get('SELECT 1 AS x FROM routes WHERE org_id = ?', o.id))) return res.status(409).json({ error: 'The campus cannot move once there are routes' });
  await run('UPDATE organizations SET name = ?, campus_name = ?, campus_lat = ?, campus_lng = ?, max_buses = ?, status = ?, join_code = ? WHERE id = ?',
    d.name ?? o.name, d.campus?.name ?? o.campus_name, d.campus?.lat ?? o.campus_lat, d.campus?.lng ?? o.campus_lng, d.max_buses ?? o.max_buses, d.status ?? o.status, d.new_code ? newJoinCode() : o.join_code, o.id);
  await loadOrgs();
  await reload();
  forgetSessions();
  if (d.status === 'suspended') dropOrg(o.id); else toOrg(o.id, 'config:changed');
  res.json({ ok: true, joinCode: orgOf(o.id).join_code });
});

superApi.get('/logs', (req, res) => res.json({ logs: getLogs({ source: typeof req.query.source === 'string' ? req.query.source : 'all' }) }));
superApi.delete('/logs', (_req, res) => { clearLogs(); res.status(204).end(); });
