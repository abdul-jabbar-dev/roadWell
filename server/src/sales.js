// Selling a plan: what a customer would pay now, and writing down the money that arrived. The sums are in billing.js.
import { z } from 'zod';
import { all, get, run, isDuplicate } from './db.js';
import { loadOrgs, orgOf } from './orgs.js';
import { inTurn } from './transport.js';
import { billingOf, extraOf, quote, quoteMore, startOfDay, METHODS, PLANS } from './billing.js';

const DAY = 86_400_000;
/** What somebody wants to buy. There is no price in it: that is worked out here. */
export const wish = z.object({
  kind: z.enum(['period', 'add']).default('period'), plan: z.enum(Object.keys(PLANS)).optional(),
  days: z.coerce.number().int().min(1).max(366).optional(), buses: z.coerce.number().int().min(1).max(10_000),
});
export const paid = wish.extend({ after: z.number().int(), have: z.number().int().optional(), method: z.enum(METHODS), reference: z.string().trim().toUpperCase().max(80).optional() });

/** Different vehicles that drove on each whole day since this was last charged, by number plate: a bus that was renamed, deleted or hired still counts. */
async function extraNow(orgId, now) {
  const list = await all('SELECT * FROM payments WHERE org_id = ? AND plan IS NOT NULL ORDER BY from_at', orgId);
  if (!list.length) return null;
  const since = list.reduce((n, p) => Math.max(n, p.counted_until ?? 0), 0) || list[0].from_at;
  const zone = -new Date(now).getTimezoneOffset() * 60_000; // a day of the customer; Bangladesh has no summer time
  const driven = await all(`SELECT CAST(started + ? AS BIGINT) / 86400000 AS day, COUNT(DISTINCT UPPER(REPLACE(REPLACE(plate, ' ', ''), '-', ''))) AS n
    FROM trip_log WHERE org_id = ? AND started >= ? AND started < ? GROUP BY 1`, zone, orgId, since, startOfDay(now));
  return extraOf(list, driven.map((d) => ({ day: Number(d.day) * DAY - zone, n: d.n })));
}

/** { lines, amount, ... } or { error, code }. */
export async function offerFor(orgId, d, now = Date.now()) {
  const org = orgOf(orgId);
  if (d.kind === 'add') return quoteMore(org, d, { now });
  const [extra, { n }] = await Promise.all([extraNow(orgId, now), get("SELECT COUNT(*) AS n FROM branches WHERE org_id = ? AND status = 'active'", orgId)]);
  return quote(org, d, { now, extra, branches: Number(n) });
}

/** Money that arrived, written down by `by`. `after` and `have` are the end date and the buses on the screen where it was typed: pressed twice, they no longer fit. */
export const record = (orgId, d, by) => inTurn(`pay-org${orgId}`, async () => {
  const org = orgOf(orgId), now = Date.now(), b = billingOf(org, now), free = d.method === 'free';
  if (d.after !== b.until || (d.kind === 'add' && d.have !== b.maxBuses)) return { status: 409, error: 'The plan changed meanwhile. Look at the payments again.', code: 'changed' };
  const q = await offerFor(orgId, d, now);
  if (q.error) return { status: 400, ...q };
  try {
    // A free period settles nothing: vehicles above the plan stay on the next bill.
    await run('INSERT INTO payments (org_id,amount,method,reference,months,buses,price_per_bus,from_at,until_at,recorded_by,created_at,plan,days,kind,lines,counted_until) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      orgId, free ? 0 : q.amount, d.method, d.reference || null, q.plan === 'monthly' && q.kind === 'period' ? 1 : 0, q.buses, q.pricePerBus, q.from, q.until, by, now,
      q.plan, q.days, q.kind, free ? null : JSON.stringify(q.lines), q.kind === 'period' && !free ? startOfDay(now) : null);
    await run('UPDATE organizations SET max_buses = ? WHERE id = ?', q.kind === 'add' ? b.maxBuses + q.buses : q.buses, orgId); // what holds when no period runs
  } catch (e) {
    if (isDuplicate(e)) return { status: 409, error: 'This payment is already written down', code: 'twice' };
    throw e;
  }
  await loadOrgs();
  return { status: 201, data: billingOf(orgOf(orgId)) };
});
