// The office duty of drivers, for organizations that turn it on: check in, check out, overtime. It stands beside the trips and only gives the
// office a summary. The work of the system is the trip, from its first position to its end, and nothing here ever holds one up.
import express from 'express';
import { z } from 'zod';
import { all, get, run } from './db.js';
import { requireAuth } from './auth.js';
import { may, scopeSql, inScope } from './scope.js';
import { orgOf } from './orgs.js';
import { onBegun, onEnded, tripsNow } from './tracking.js';
import { dateOf, startOf } from './schedule.js';
import { parse } from './transport.js';
import { note } from './activity.js';

const HOUR = 3_600_000;
const EARLY = 3 * HOUR;          // a check-in this long before a shift is for that shift
const FORGOT_AFTER = 6 * HOUR;   // so long after the shift, and without a trip, nobody works any more: the check-out was forgotten
const LONGEST = 16 * HOUR;       // the same for a duty without a shift
const MOST = 36 * HOUR;          // that the office can write down for one duty
const LATE_IN = 12 * HOUR;       // a check-in that waited for the internet may say it was this long ago, not more

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Write a time like 08:00');
export const dutySchema = z.object({
  on: z.boolean(),
  shifts: z.array(z.object({ name: z.string().trim().min(1).max(40), from: time, to: time }).refine((s) => s.from !== s.to, 'A shift cannot start and end at the same time')).max(10)
    .refine((l) => new Set(l.map((s) => s.name.toLowerCase())).size === l.length, 'Two shifts have the same name'),
  // Where a driver forgot to check out and no shift says when the day ends: at a time of day, or so many hours after the check-in.
  checkout: z.union([z.object({ kind: z.literal('time'), at: time }), z.object({ kind: z.literal('hours'), hours: z.number().min(1).max(16) })]).nullable().optional(),
});
export const dutyOf = (orgId) => ({ on: false, shifts: [], checkout: null, ...JSON.parse(orgOf(orgId)?.duty || '{}') });
/** The check-out that the office set as the usual one, for a duty that began at `inAt`: the first such time after it, or null. */
export function usualOut(checkout, inAt) {
  if (checkout?.kind === 'hours') return inAt + checkout.hours * HOUR;
  if (checkout?.kind !== 'time') return null;
  const day = dateOf(inAt), at = startOf(day, checkout.at);
  if (at > inAt) return at;
  const next = new Date(inAt); next.setDate(next.getDate() + 1);
  return startOf(dateOf(next.getTime()), checkout.at);
}

/**
 * The shift that somebody who checks in at `at` comes for: { name, from, to, day }, or null without shifts. One that ends before it starts goes
 * on past midnight, and all of it belongs to the day it began. When no shift is on or near, it is extra work after the last one.
 */
export function shiftAt(shifts, at) {
  const times = shifts.flatMap((s) => [-1, 0, 1].map((n) => {
    const day = (k) => { const d = new Date(at); d.setDate(d.getDate() + k); return dateOf(d.getTime()); };
    return { name: s.name, day: day(n), from: startOf(day(n), s.from), to: startOf(day(s.to < s.from ? n + 1 : n), s.to) };
  }));
  // Between the one that is on and the one that comes next: late for the first, or early for the second?
  const far = (s) => (s.from >= at ? s.from - at : Math.min(at - s.from, s.to - at) / 2);
  return times.filter((s) => s.to > at && s.from - at <= EARLY).sort((a, b) => far(a) - far(b))[0]
    ?? times.filter((s) => s.to <= at).sort((a, b) => b.to - a.to)[0] ?? null;
}
/** Work after the end of the shift, in ms; null without a shift. */
export const overtime = (d, now) => (d.plan_to == null ? null : Math.max(0, (d.out_at ?? now) - Math.max(d.in_at, d.plan_to)));

/**
 * On a trip that has begun. After a server restart the last position may not be known yet, but the trip's own line in the log is:
 * a trip that is under way stays under way, also in the seconds before the phone sends again.
 */
async function drivesNow(id) {
  const mine = tripsNow().filter((t) => t.driverId === id);
  if (mine.some((t) => t.begun)) return true;
  for (const t of mine) if (await get('SELECT started FROM trip_log WHERE bus_id = ? AND driver_id = ? AND started >= ? AND ended IS NULL', t.busId, id, t.createdAt)) return true;
  return false;
}
/** Closes what nobody checked out of: at the end of the shift, or of the last trip when that was later. The office sees that it is a guess. */
async function closeForgotten(orgId, driverId = null) {
  const now = Date.now();
  const { checkout } = dutyOf(orgId);
  for (const d of await all(`SELECT * FROM duties WHERE org_id = ? AND out_at IS NULL${driverId ? ' AND driver_id = ?' : ''}`, orgId, ...(driverId ? [driverId] : []))) {
    // Without a shift, the usual check-out that the office set says when the day ends.
    const planned = d.plan_to ?? usualOut(checkout, d.in_at);
    if (now < (planned == null ? d.in_at + LONGEST : Math.max(planned, d.in_at) + FORGOT_AFTER) || (await drivesNow(d.driver_id))) continue;
    const { at } = await get('SELECT MAX(COALESCE(ended, last_seen)) AS at FROM trip_log WHERE org_id = ? AND driver_id = ? AND started >= ?', orgId, d.driver_id, d.in_at);
    const end = Math.max(d.in_at, planned ?? 0, Number(at ?? 0));
    await run('UPDATE duties SET out_at = ?, forgot = 1 WHERE id = ? AND out_at IS NULL', end, d.id);
  }
}
/** `auto`: a trip began, and its driver had not checked in. */
async function checkIn(orgId, driverId, at, auto = false) {
  const s = shiftAt(dutyOf(orgId).shifts, at);
  const u = await get('SELECT branch_id FROM users WHERE id = ? AND org_id = ?', driverId, orgId);
  await run('INSERT INTO duties (org_id, branch_id, driver_id, day, shift, plan_from, plan_to, in_at, auto) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING',
    orgId, u.branch_id, driverId, s?.day ?? dateOf(at), s?.name ?? null, s?.from ?? null, s?.to ?? null, at, Number(auto));
}
// So every trip lies in a duty, without the driver having to think of it.
onBegun(async (orgId, driverId, at) => {
  if (!driverId || !dutyOf(orgId).on) return;
  const u = await get("SELECT id FROM users WHERE id = ? AND role = 'driver' AND NOT guest", driverId);
  if (!u) return;
  await closeForgotten(orgId, driverId);
  if (!(await get('SELECT id FROM duties WHERE driver_id = ? AND (out_at IS NULL OR (in_at <= ? AND out_at > ?))', driverId, at, at))) await checkIn(orgId, driverId, at, true);
});
// Positions that waited for the internet can come after the check-out: the driver was at work as long as the trip went on.
onEnded(async (orgId, driverId, from, to) => {
  if (!driverId || !(to > from) || !dutyOf(orgId).on) return;
  await run('UPDATE duties SET out_at = ? WHERE org_id = ? AND driver_id = ? AND in_at <= ? AND out_at > ? AND out_at < ?', Math.min(to, Date.now()), orgId, driverId, from, from, to);
});

/** For the driver's own page: undefined when the organization does not use it, `since` null when they are not on duty. */
export async function dutyNow(user) {
  if (!dutyOf(user.orgId).on) return undefined;
  await closeForgotten(user.orgId, user.id);
  const d = await get('SELECT * FROM duties WHERE driver_id = ? AND out_at IS NULL', user.id);
  return d ? { since: d.in_at, shift: d.shift, from: d.plan_from, to: d.plan_to } : { since: null };
}

export const dutyApi = express.Router();
/** `at`: when the driver pressed check in, for one that waited on the phone for the internet. */
dutyApi.post('/driver/duty', requireAuth(['driver']), async (req, res) => {
  const d = parse(z.object({ on: z.boolean(), at: z.number().int().positive().optional() }), req.body, res), { id, orgId } = req.user;
  if (!d) return;
  if (!dutyOf(orgId).on) {
    // Turned off while they were on duty: they can still end it.
    if (!d.on && (await get('SELECT id FROM duties WHERE driver_id = ? AND out_at IS NULL', id))) {
      await run('UPDATE duties SET out_at = ? WHERE driver_id = ? AND out_at IS NULL', Date.now(), id);
      return res.json({ since: null });
    }
    return res.status(409).json({ error: 'Your office does not use this' });
  }
  const now = await dutyNow(req.user), t = Date.now();
  if (d.on) {
    // Not in the future, not too long ago, and not before the last check-out.
    const last = await get('SELECT MAX(out_at) AS at FROM duties WHERE driver_id = ?', id);
    const at = Math.max(Math.min(d.at ?? t, t), t - LATE_IN, Number(last?.at ?? 0) + 1);
    if (now.since == null) await checkIn(orgId, id, at);
    else if (d.at != null && at < now.since) {
      // A trip checked them in by itself while the check-in itself still waited: it began when they pressed it.
      const open = await get('SELECT * FROM duties WHERE driver_id = ? AND out_at IS NULL', id);
      if (open?.auto) {
        const s = shiftAt(dutyOf(orgId).shifts, at);
        await run('UPDATE duties SET in_at = ?, auto = 0, day = ?, shift = ?, plan_from = ?, plan_to = ? WHERE id = ?', at, s?.day ?? dateOf(at), s?.name ?? null, s?.from ?? null, s?.to ?? null, open.id);
      }
    }
  }
  if (!d.on && now.since != null) {
    if (await drivesNow(id)) return res.status(409).json({ error: 'End your trip first', code: 'duty_trip' });
    await run('UPDATE duties SET out_at = ? WHERE driver_id = ? AND out_at IS NULL', t, id);
  }
  res.json(await dutyNow(req.user));
});

// ---------- the office ----------
const login = requireAuth(['admin']), office = (req, res, next) => login(req, res, () => (may(req.user, 'people') ? next() : res.status(403).json({ error: 'Your role does not allow this' })));
const query = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Choose a month').default(() => dateOf(Date.now()).slice(0, 7)), branch: z.coerce.number().int().positive().optional() });
const total = (list, of) => list.reduce((n, x) => n + (of(x) ?? 0), 0);
dutyApi.get('/admin/duty', office, async (req, res) => {
  const q = parse(query, req.query, res), org = req.user.orgId;
  if (!q) return;
  if (q.branch && !inScope(req.user, q.branch)) return res.status(404).json({ error: 'No such branch' });
  const [scope, ...args] = q.branch ? [' AND d.branch_id = ?', q.branch] : scopeSql(req.user, 'd.branch_id');
  await closeForgotten(org);
  const rows = await all(`SELECT d.*, u.name FROM duties d JOIN users u ON u.id = d.driver_id WHERE d.org_id = ? AND d.day >= ? AND d.day <= ?${scope} ORDER BY d.in_at DESC`, org, `${q.month}-01`, `${q.month}-31`, ...args);
  const now = Date.now(), until = (d) => d.out_at ?? now;
  // The time on the road, from the first position of each trip to its end.
  const trips = rows.length ? await all('SELECT driver_id, started, ended, last_seen FROM trip_log WHERE org_id = ? AND started >= ? AND started < ? AND driver_id IS NOT NULL', org, rows.at(-1).in_at - 24 * HOUR, Math.max(...rows.map(until))) : [];
  const road = Map.groupBy(trips, (t) => t.driver_id);
  const list = rows.map((d) => ({
    id: d.id, driverId: d.driver_id, name: d.name, day: d.day, shift: d.shift, from: d.plan_from, to: d.plan_to, in: d.in_at, out: d.out_at, auto: !!d.auto, forgot: !!d.forgot,
    ms: until(d) - d.in_at, over: overtime(d, now), drove: total(road.get(d.driver_id) ?? [], (t) => Math.max(0, Math.min(until(d), t.ended ?? t.last_seen) - Math.max(d.in_at, t.started))),
  }));
  res.json({ shifts: dutyOf(org).shifts, drivers: [...Map.groupBy(list, (d) => d.driverId)].map(([id, l]) => ({
    id, name: l[0].name, days: new Set(l.map((d) => d.day)).size, ms: total(l, (d) => d.ms), drove: total(l, (d) => d.drove), over: l.some((d) => d.over != null) ? total(l, (d) => d.over) : null,
    since: l.find((d) => d.out == null)?.in ?? null, forgot: l.filter((d) => d.forgot).length, list: l,
  })).sort((a, b) => a.name.localeCompare(b.name)) });
});
/** Who is on duty now, for the office that wants to turn duty off: it checks them out first. */
export async function openDuties(orgId) {
  await closeForgotten(orgId);
  return Promise.all((await all('SELECT d.id, d.driver_id, d.branch_id, d.shift, d.in_at, u.name FROM duties d JOIN users u ON u.id = d.driver_id WHERE d.org_id = ? AND d.out_at IS NULL ORDER BY d.in_at', orgId))
    .map(async (d) => ({ id: d.id, driverId: d.driver_id, branchId: d.branch_id, name: d.name, shift: d.shift, in: d.in_at, driving: await drivesNow(d.driver_id) })));
}
dutyApi.get('/admin/duty/open', office, async (req, res) => {
  res.json({ list: (await openDuties(req.user.orgId)).map((d) => ({ ...d, mine: inScope(req.user, d.branchId) })) });
});
/** The office checks a driver out, now. Also during a trip: the office decides, and the trip goes on as before. */
dutyApi.post('/admin/duty/:id/out', office, async (req, res) => {
  const d = await get('SELECT d.*, u.name FROM duties d JOIN users u ON u.id = d.driver_id WHERE d.id = ? AND d.org_id = ?', Number(req.params.id) || 0, req.user.orgId);
  if (!d || !inScope(req.user, d.branch_id)) return res.status(404).json({ error: 'Not found' });
  if (d.out_at == null) {
    await run('UPDATE duties SET out_at = ? WHERE id = ? AND out_at IS NULL', Math.max(Date.now(), d.in_at + 1), d.id);
    await note(req.user, d.branch_id, `Checked out ${d.name}`, ['person', d.driver_id, d.name]);
  }
  res.json({ ok: true });
});
/** The office puts a time right. `out_at` null: still on duty. `shift`: another of its shifts, null for none; left out, it stays. */
dutyApi.patch('/admin/duty/:id', office, async (req, res) => {
  const d = parse(z.object({ in_at: z.number().int(), out_at: z.number().int().nullable(), shift: z.string().nullable().optional() }), req.body, res), org = req.user.orgId;
  if (!d) return;
  const old = await get('SELECT d.*, u.name FROM duties d JOIN users u ON u.id = d.driver_id WHERE d.id = ? AND d.org_id = ?', Number(req.params.id) || 0, org), now = Date.now();
  if (!old || !inScope(req.user, old.branch_id)) return res.status(404).json({ error: 'Not found' });
  const wrong = d.in_at > now || (d.out_at ?? 0) > now ? 'This time has not come yet' : d.out_at == null ? old.out_at != null && 'Write when they checked out'
    : d.out_at <= d.in_at ? 'The check-out must be after the check-in' : d.out_at - d.in_at > MOST && 'That is longer than a day and a half';
  if (wrong) return res.status(400).json({ error: wrong });
  if (await get('SELECT id FROM duties WHERE driver_id = ? AND id <> ? AND in_at < ? AND COALESCE(out_at, ?) > ?', old.driver_id, old.id, d.out_at ?? now, now + 1, d.in_at)) return res.status(409).json({ error: `${old.name} has another duty at that time` });
  let plan = { name: old.shift, day: old.day, from: old.plan_from, to: old.plan_to };
  if (d.shift !== undefined && d.shift !== old.shift) {
    const chosen = dutyOf(org).shifts.filter((s) => s.name === d.shift);
    if (d.shift != null && !chosen.length) return res.status(400).json({ error: 'There is no such shift' });
    plan = shiftAt(chosen, d.in_at) ?? { name: null, day: dateOf(d.in_at), from: null, to: null };
  }
  await run('UPDATE duties SET in_at = ?, out_at = ?, shift = ?, day = ?, plan_from = ?, plan_to = ?, forgot = 0 WHERE id = ?', d.in_at, d.out_at, plan.name, plan.day, plan.from, plan.to, old.id);
  await note(req.user, old.branch_id, `Changed the duty of ${old.name} on ${old.day}`, ['person', old.driver_id, old.name]);
  res.json({ ok: true });
});
