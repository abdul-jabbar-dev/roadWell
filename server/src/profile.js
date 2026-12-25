// The page of a person about themselves: what the office knows of them, and for a driver the work of this month.
import express from 'express';
import { z } from 'zod';
import { get, all, run } from './db.js';
import { requireAuth } from './auth.js';
import { parse } from './transport.js';
import { note } from './activity.js';
import { reload } from './tracking.js';
import { toOrg } from './realtime.js';

/** Trips show the new number at once. */
const phoneChanged = async (orgId) => { await reload(); toOrg(orgId, 'config:changed'); };

export const profileApi = express.Router();
const own = requireAuth();
profileApi.get('/me/profile', own, async (req, res) => {
  const { id, orgId, role } = req.user, now = new Date(), month = new Date(now.getFullYear(), now.getMonth(), 1).getTime(), drives = role === 'driver';
  const [u, usual, papers, work] = await Promise.all([
    get('SELECT u.email, u.phone, u.trip_phone, u.member_id, u.driver_type, u.access_until, b.name AS branch, v.name AS vendor FROM users u LEFT JOIN branches b ON b.id = u.branch_id LEFT JOIN vendors v ON v.id = u.vendor_id WHERE u.id = ?', id),
    drives ? get('SELECT name, plate FROM buses WHERE org_id = ? AND off_at IS NULL AND (driver_id = ? OR default_driver_id = ?) ORDER BY CASE WHEN driver_id = ? THEN 0 ELSE 1 END, id LIMIT 1', orgId, id, id, id) : null,
    drives ? all("SELECT title, until_at FROM files WHERE org_id = ? AND kind = 'person_paper' AND user_id = ? AND until_at IS NOT NULL ORDER BY until_at", orgId, id) : [],
    // A trip that never began is no work
    drives ? get("SELECT COUNT(*) AS trips, SUM(ended_at - start_at) AS ms, SUM(km) AS km FROM dispatches WHERE org_id = ? AND driver_id = ? AND start_at >= ? AND ended_at > start_at AND COALESCE(end_reason, '') <> 'idle'", orgId, id, month) : null,
  ]);
  res.json({
    email: u.email, phone: u.phone ?? null, memberId: u.member_id ?? null, branch: u.branch ?? null, vendor: u.vendor ?? null,
    ...(drives && {
      // `phone`: the fixed number, for the office and messages later; `tripPhone`: the one riders and the office call on a trip.
      tripPhone: u.trip_phone ?? null, phoneFixed: !!u.phone,
      driverType: u.driver_type, until: u.access_until ?? null, vehicle: usual ? { name: usual.name, plate: usual.plate, usual: true } : null, papers: papers.map((p) => ({ title: p.title, until: p.until_at })),
      month: { trips: Number(work.trips), ms: Number(work.ms ?? 0), km: Math.round(Number(work.km ?? 0)) },
    }),
  });
});
/**
 * The number that the office calls. A driver has two: the fixed one, which belongs to the account for good (written once, then
 * nobody changes it, not even the office, and no other driver has it), and the one for trips, which they change whenever they like.
 */
const number = z.string().trim().regex(/^\+?[\d -]{6,20}$/, 'Enter a valid phone number');
const digitsOf = (p) => p.replace(/\D/g, '').slice(-10);
/** Another driver with this fixed number, or null. The last ten digits count: +880 and 0 in front are the same number. */
export async function fixedTaken(phone, but) {
  const rows = await all("SELECT id, phone FROM users WHERE role = 'driver' AND phone IS NOT NULL AND id <> ?", but ?? 0);
  return rows.find((r) => digitsOf(r.phone) === digitsOf(phone)) ?? null;
}
profileApi.patch('/me/profile', own, async (req, res) => {
  const d = parse(z.object({ phone: number.optional(), tripPhone: z.union([z.literal(''), number]).optional() }).refine((x) => x.phone !== undefined || x.tripPhone !== undefined, 'Enter a valid phone number'), req.body, res);
  if (!d) return;
  const u = await get('SELECT phone, trip_phone, branch_id FROM users WHERE id = ?', req.user.id), drives = req.user.role === 'driver';
  if (d.phone !== undefined && u.phone !== d.phone) {
    if (drives && u.phone) return res.status(409).json({ error: 'Your fixed number cannot be changed. Change the number for trips instead.', code: 'phone_fixed' });
    if (drives && (await fixedTaken(d.phone, req.user.id))) return res.status(409).json({ error: 'Another driver has this number', code: 'phone_taken' });
    await run('UPDATE users SET phone = ? WHERE id = ?', d.phone, req.user.id);
    if (drives) await note(req.user, u.branch_id, `${req.user.name} wrote down their phone number`, ['person', req.user.id, req.user.name]);
  }
  if (d.tripPhone !== undefined && drives && (u.trip_phone ?? '') !== d.tripPhone) {
    await run('UPDATE users SET trip_phone = ? WHERE id = ?', d.tripPhone || null, req.user.id);
    await note(req.user, u.branch_id, `${req.user.name} changed their number for trips`, ['person', req.user.id, req.user.name]);
    await phoneChanged(req.user.orgId);
  }
  res.json({ ok: true });
});
