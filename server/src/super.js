// For us, the people who run Routewell: customers and their plans. A superadmin sees counts, never a customer's
// passengers or positions.
import express from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { all, get, run, isDuplicate } from './db.js';
import { requireAuth, forgetSessions, createAccount, useSupabase } from './auth.js';
import { loadOrgs, orgOf, newJoinCode, bdMobile, tradeLicense, sameCompany } from './orgs.js';
import { billingOf, trialEnd, paymentView, TRIAL_DAYS } from './billing.js';
import { wish, paid, offerFor, record } from './sales.js';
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
const base = z.object({ name: z.string().trim().min(1).max(80), lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
const name = z.string().trim().min(2).max(120);
const price = z.number().int().min(1).max(1000).nullable(); // of the enterprise plan, BDT for a bus for a day
const trialDays = z.number().int().min(0).max(365);
const buses = z.number().int().min(1).max(1000);

superApi.get('/orgs', async (_req, res) => {
  const rows = await all(`SELECT o.*,
      (SELECT COUNT(*) FROM buses b WHERE b.org_id = o.id AND b.guest = FALSE AND b.off_at IS NULL) AS buses,
      (SELECT COUNT(*) FROM users u WHERE u.org_id = o.id AND u.status = 'active' AND u.guest = FALSE) AS users,
      (SELECT COUNT(*) FROM dispatches d WHERE d.org_id = o.id AND d.created_at > ?) AS trips,
      (SELECT MAX(d.created_at) FROM dispatches d WHERE d.org_id = o.id) AS last_trip
    FROM organizations o ORDER BY o.name`, Date.now() - 30 * 86_400_000);
  res.json(rows.map((o) => ({
    id: o.id, name: o.name, joinCode: o.join_code, status: o.status, maxBuses: billingOf(orgOf(o.id)).maxBuses, createdAt: o.created_at, trialPhone: o.trial_phone, tradeLicense: o.trade_license,
    base: { name: o.base_name, lat: o.base_lat, lng: o.base_lng }, buses: o.buses, users: o.users, trips30: o.trips, lastTrip: o.last_trip, billing: billingOf(orgOf(o.id)),
  })));
});

// A new customer, with the first admin, who does the rest in the app.
superApi.post('/orgs', async (req, res) => {
  const d = parse(z.object({
    name, base, max_buses: buses.default(5), trial_days: trialDays.default(TRIAL_DAYS), phone: bdMobile.nullish(), trade_license: tradeLicense.nullish(),
    admin: z.object({ name: name.max(80), email: z.string().trim().toLowerCase().email().max(120), password: z.string().min(8).max(100) }),
  }), req.body, res);
  if (!d) return;
  const taken = () => res.status(409).json({ error: 'The admin’s email already has an account' });
  if (await get('SELECT 1 AS x FROM users WHERE email = ?', d.admin.email)) return taken();
  // Before the login is made; two at the same moment are still stopped by the database.
  const twin = await get('SELECT trial_phone FROM organizations WHERE trial_phone = ? OR trade_license = ?', d.phone ?? null, d.trade_license ?? null);
  if (twin) return res.status(409).json(sameCompany({ message: d.phone && twin.trial_phone === d.phone ? 'trial_phone' : 'trade_license' }));
  const authId = useSupabase ? await createAccount(d.admin.name, d.admin.email, d.admin.password) : null;
  if (useSupabase && !authId) return taken();
  const org = await get('INSERT INTO organizations (name,join_code,base_name,base_lat,base_lng,max_buses,trial_phone,trade_license,trial_until,created_at) VALUES (?,?,?,?,?,?,?,?,?,?) RETURNING id, join_code',
    d.name, newJoinCode(), d.base.name, d.base.lat, d.base.lng, d.max_buses, d.phone ?? null, d.trade_license ?? null, trialEnd(d.trial_days), Date.now());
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
  const d = parse(z.object({ name: name.optional(), base: base.optional(), max_buses: buses.optional(), price_per_day: price.optional(), phone: bdMobile.nullable().optional(), trade_license: tradeLicense.nullable().optional(), trial_days: trialDays.optional(), status: z.enum(['active', 'suspended']).optional(), new_code: z.literal(true).optional() }), req.body, res);
  if (!d) return;
  const o = orgOf(Number(req.params.id));
  if (!o) return res.status(404).json({ error: 'No such organization' });
  const moved = d.base && (d.base.lat !== o.base_lat || d.base.lng !== o.base_lng);
  // Every saved route ends at the old base.
  if (moved && (await get('SELECT 1 AS x FROM routes WHERE org_id = ?', o.id))) return res.status(409).json({ error: 'The main location cannot move once there are routes' });
  if (d.trial_days !== undefined && o.paid_until != null) return res.status(409).json({ error: 'This customer has paid already, so there is no trial to change. Add free days instead.' });
  if (d.max_buses !== undefined && billingOf(o).plan) return res.status(409).json({ error: 'This customer has a paid plan. Record the added buses as a payment.' });
  try {
    await run('UPDATE organizations SET price_per_day = ?, trial_phone = ?, trade_license = ?, trial_until = ?, name = ?, base_name = ?, base_lat = ?, base_lng = ?, max_buses = ?, status = ?, join_code = ? WHERE id = ?',
      ...['price_per_day', 'trial_phone', 'trade_license'].map((k) => { const v = d[k === 'trial_phone' ? 'phone' : k]; return v === undefined ? o[k] : v; }), d.trial_days === undefined ? o.trial_until : trialEnd(d.trial_days), d.name ?? o.name, d.base?.name ?? o.base_name, d.base?.lat ?? o.base_lat, d.base?.lng ?? o.base_lng, d.max_buses ?? o.max_buses, d.status ?? o.status, d.new_code ? newJoinCode() : o.join_code, o.id);
  } catch (e) {
    if (isDuplicate(e) && sameCompany(e)) return res.status(409).json(sameCompany(e));
    throw e;
  }
  await loadOrgs();
  await reload();
  forgetSessions();
  if (d.status === 'suspended') dropOrg(o.id); else toOrg(o.id, 'config:changed');
  res.json({ ok: true, joinCode: orgOf(o.id).join_code });
});

superApi.get('/orgs/:id/payments', async (req, res) => {
  if (!orgOf(Number(req.params.id))) return res.status(404).json({ error: 'No such organization' });
  res.json((await all('SELECT * FROM payments WHERE org_id = ? ORDER BY from_at DESC', Number(req.params.id))).map(paymentView));
});

superApi.get('/orgs/:id/quote', async (req, res) => {
  const d = parse(wish, req.query, res);
  if (!d) return;
  if (!orgOf(Number(req.params.id))) return res.status(404).json({ error: 'No such organization' });
  const q = await offerFor(Number(req.params.id), d);
  res.status(q.error ? 400 : 200).json(q);
});

// Money that arrived, for a plan or for more buses. It opens the service at once if it had stopped.
superApi.post('/orgs/:id/payments', async (req, res) => {
  const d = parse(paid, req.body, res);
  if (!d) return;
  const id = Number(req.params.id);
  if (!orgOf(id)) return res.status(404).json({ error: 'No such organization' });
  const { status, data, ...wrong } = await record(id, d, req.user.id);
  if (!data) return res.status(status).json(wrong);
  toOrg(id, 'config:changed');
  res.status(status).json(data);
});

// A mistake. Only the latest one: an earlier period has others built on it.
superApi.delete('/orgs/:id/payments/:payment', async (req, res) => {
  const last = await get('SELECT id FROM payments WHERE org_id = ? ORDER BY from_at DESC LIMIT 1', Number(req.params.id));
  if (!last || last.id !== Number(req.params.payment)) return res.status(409).json({ error: 'Only the latest payment can be removed' });
  await run('DELETE FROM payments WHERE id = ?', last.id);
  await loadOrgs();
  res.json(billingOf(orgOf(Number(req.params.id))));
});

superApi.get('/logs', (req, res) => res.json({ logs: getLogs({ source: typeof req.query.source === 'string' ? req.query.source : 'all' }) }));
superApi.delete('/logs', (_req, res) => { clearLogs(); res.status(204).end(); });
