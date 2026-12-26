// How many vehicles a customer may have: the number that was paid for, and no more. When every place has been used, another
// vehicle can only come in for one that was deactivated or deleted, once a day. Else a few places would serve a whole fleet.
import { get, run } from './db.js';
import { orgOf } from './orgs.js';
import { busLimit, startOfDay } from './billing.js';
import { inTurn } from './transport.js';

const no = (status, code, error) => ({ status, code, error });
const swapped = (o) => o.swapped_at != null && startOfDay(o.swapped_at) === startOfDay(Date.now());
const SWAPPED = no(409, 'swap_used', "One vehicle a day can take another's place, and today that was done. Try again tomorrow, or add buses under Billing.");
/** Vehicles that count: not the deactivated ones, and not one from outside. */
export const activeBuses = async (orgId) => Number((await get('SELECT COUNT(*) AS n FROM buses WHERE org_id = ? AND guest = FALSE AND off_at IS NULL', orgId)).n);
// slots_used: the most places that were ever taken. Below what is paid for, a vehicle is simply a new one.
const stateOf = async (orgId) => {
  const [o, active] = [await get('SELECT slots_used, swapped_at FROM organizations WHERE id = ?', orgId), await activeBuses(orgId)];
  return { o, active, used: Math.max(o.slots_used, active), max: busLimit(orgOf(orgId)) };
};

/** One more vehicle: `work` adds or activates it. Returns what is against it, or null when it is done. */
export const takePlace = (orgId, work) => inTurn(`buses-org${orgId}`, async () => {
  const { o, active, used, max } = await stateOf(orgId);
  if (active >= max) return no(402, 'bus_limit', `Your plan has ${max} buses, and you have ${active} active vehicles. Deactivate one first, or add buses under Billing.`);
  const swap = used >= max;
  if (swap && swapped(o)) return SWAPPED;
  await work();
  if (swap) await run('UPDATE organizations SET swapped_at = ? WHERE id = ?', Date.now(), orgId);
  else await run('UPDATE organizations SET slots_used = ? WHERE id = ?', used + 1, orgId);
  return null;
});
/** A place that was just paid for: the once-a-day rule is not about it. */
export const paidPlace = (orgId, work) => inTurn(`buses-org${orgId}`, async () => {
  const { o, active, max } = await stateOf(orgId);
  if (active >= max) return;
  await work();
  await run('UPDATE organizations SET slots_used = ? WHERE id = ?', Math.max(o.slots_used, active + 1), orgId);
});
/** `out` leaves and another comes in, as one step: refused before anything changes when today's swap is used up. */
export const swapPlace = (orgId, work) => inTurn(`buses-org${orgId}`, async () => {
  const { o, active, used, max } = await stateOf(orgId);
  if (active > max) return no(402, 'bus_limit', `Your plan has ${max} buses, and you have ${active} active vehicles. Deactivate ${active - max} first.`);
  if (used >= max && swapped(o)) return SWAPPED;
  await work();
  await run('UPDATE organizations SET slots_used = ?, swapped_at = ? WHERE id = ?', used, used >= max ? Date.now() : o.swapped_at, orgId);
  return null;
});
/** One vehicle less: `work` deletes or deactivates it. Its place stays used. */
export const leavePlace = (orgId, work) => inTurn(`buses-org${orgId}`, async () => {
  await run('UPDATE organizations SET slots_used = ? WHERE id = ?', (await stateOf(orgId)).used, orgId);
  await work();
});

const plateOf = (text) => text.toUpperCase().replace(/[^\p{L}\p{N}]/gu, '');
/** Another number plate on a vehicle that has driven is another vehicle: with every place taken, that is a swap too. Same answers as takePlace. */
export const newPlate = (orgId, bus, plate, work) => inTurn(`buses-org${orgId}`, async () => {
  let swap = false;
  if (bus.off_at == null && plateOf(plate) !== plateOf(bus.plate)) {
    const { o, active, max } = await stateOf(orgId);
    swap = active >= max && !!(await get('SELECT 1 AS x FROM dispatches WHERE bus_id = ? LIMIT 1', bus.id));
    if (swap && swapped(o)) return SWAPPED;
  }
  await work();
  if (swap) await run('UPDATE organizations SET swapped_at = ? WHERE id = ?', Date.now(), orgId);
  return null;
});
