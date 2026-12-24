// The page of a person about themselves: what the office knows of them, and for a driver the work of this month.
import express from 'express';
import { z } from 'zod';
import { get, all, run } from './db.js';
import { requireAuth } from './auth.js';
import { parse } from './transport.js';
import { note } from './activity.js';

export const profileApi = express.Router();
const own = requireAuth();
profileApi.get('/me/profile', own, async (req, res) => {
  const { id, orgId, role } = req.user, now = new Date(), month = new Date(now.getFullYear(), now.getMonth(), 1).getTime(), drives = role === 'driver';
  const [u, usual, papers, work] = await Promise.all([
    get('SELECT u.email, u.phone, u.member_id, u.driver_type, u.access_until, b.name AS branch, v.name AS vendor FROM users u LEFT JOIN branches b ON b.id = u.branch_id LEFT JOIN vendors v ON v.id = u.vendor_id WHERE u.id = ?', id),
    drives ? get('SELECT name, plate FROM buses WHERE org_id = ? AND (driver_id = ? OR default_driver_id = ?) ORDER BY CASE WHEN driver_id = ? THEN 0 ELSE 1 END, id LIMIT 1', orgId, id, id, id) : null,
    drives ? all("SELECT title, until_at FROM files WHERE org_id = ? AND kind = 'person_paper' AND user_id = ? AND until_at IS NOT NULL ORDER BY until_at", orgId, id) : [],
    // A trip that never began is no work
    drives ? get("SELECT COUNT(*) AS trips, SUM(ended_at - start_at) AS ms, SUM(km) AS km FROM dispatches WHERE org_id = ? AND driver_id = ? AND start_at >= ? AND ended_at > start_at AND COALESCE(end_reason, '') <> 'idle'", orgId, id, month) : null,
  ]);
  res.json({
    email: u.email, phone: u.phone ?? null, memberId: u.member_id ?? null, branch: u.branch ?? null, vendor: u.vendor ?? null,
    ...(drives && {
      driverType: u.driver_type, until: u.access_until ?? null, vehicle: usual ? { name: usual.name, plate: usual.plate } : null, papers: papers.map((p) => ({ title: p.title, until: p.until_at })),
      month: { trips: Number(work.trips), ms: Number(work.ms ?? 0), km: Math.round(Number(work.km ?? 0)) },
    }),
  });
});
/** The number that the office calls. Their name is on trips and bills, so only the office changes that. */
profileApi.patch('/me/profile', own, async (req, res) => {
  const d = parse(z.object({ phone: z.string().trim().regex(/^\+?[\d -]{6,20}$/, 'Enter a valid phone number') }), req.body, res);
  if (!d) return;
  const u = await get('SELECT phone, branch_id FROM users WHERE id = ?', req.user.id);
  if (u.phone !== d.phone) {
    await run('UPDATE users SET phone = ? WHERE id = ?', d.phone, req.user.id);
    if (req.user.role === 'driver') await note(req.user, u.branch_id, `${req.user.name} changed their phone number`, ['person', req.user.id, req.user.name]);
  }
  res.json({ ok: true });
});
