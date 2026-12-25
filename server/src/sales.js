// Selling a plan: what a customer would pay now, and writing down the money that arrived. The sums are in billing.js.
import { z } from 'zod';
import { get, run, isDuplicate } from './db.js';
import { loadOrgs, orgOf } from './orgs.js';
import { inTurn } from './transport.js';
import { activeBuses } from './busplaces.js';
import { billingOf, quote, quoteMore, METHODS, PLANS } from './billing.js';

/** What somebody wants to buy. There is no price in it: that is worked out here. */
export const wish = z.object({
  kind: z.enum(['period', 'add']).default('period'), plan: z.enum(Object.keys(PLANS)).optional(),
  days: z.coerce.number().int().min(1).max(366).optional(), buses: z.coerce.number().int().min(1).max(10_000),
});
export const paid = wish.extend({ after: z.number().int(), have: z.number().int().optional(), method: z.enum(METHODS), reference: z.string().trim().toUpperCase().max(80).optional() });

/** { lines, amount, ... } or { error, code }. */
export async function offerFor(orgId, d, now = Date.now()) {
  const org = orgOf(orgId);
  if (d.kind === 'add') return quoteMore(org, d, { now });
  const [vehicles, { n }] = await Promise.all([activeBuses(orgId), get("SELECT COUNT(*) AS n FROM branches WHERE org_id = ? AND status = 'active'", orgId)]);
  return quote(org, d, { now, branches: Number(n), vehicles });
}

/** Money that arrived, written down by `by`. `after` and `have` are the end date and the buses on the screen where it was typed: pressed twice, they no longer fit. */
export const record = (orgId, d, by) => inTurn(`pay-org${orgId}`, async () => {
  const org = orgOf(orgId), now = Date.now(), b = billingOf(org, now), free = d.method === 'free';
  if (d.after !== b.until || (d.kind === 'add' && d.have !== b.maxBuses)) return { status: 409, error: 'The plan changed meanwhile. Look at the payments again.', code: 'changed' };
  const q = await offerFor(orgId, d, now);
  if (q.error) return { status: 400, ...q };
  try {
    await run('INSERT INTO payments (org_id,amount,method,reference,months,buses,price_per_bus,from_at,until_at,recorded_by,created_at,plan,days,kind,lines) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      orgId, free ? 0 : q.amount, d.method, d.reference || null, q.plan === 'monthly' && q.kind === 'period' ? 1 : 0, q.buses, q.pricePerBus, q.from, q.until, by, now,
      q.plan, q.days, q.kind, free ? null : JSON.stringify(q.lines));
    await run('UPDATE organizations SET max_buses = ? WHERE id = ?', q.kind === 'add' ? b.maxBuses + q.buses : q.buses, orgId); // what holds when no period runs
  } catch (e) {
    if (isDuplicate(e)) return { status: 409, error: 'This payment is already written down', code: 'twice' };
    throw e;
  }
  await loadOrgs();
  return { status: 201, data: billingOf(orgOf(orgId)) };
});
