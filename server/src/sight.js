// What the office shows to which rider. Without a rule everybody sees everything that carries people, and nobody sees what
// carries parcels. A rule belongs to a route, a vehicle or a trip:
//   others: 'all', or 'none' when only the named riders see it
//   newAfter: riders who came after this one do not see it (null: they do)
//   show, hide: riders who are named
// The rules are few, so they are kept in memory: every position of a bus asks them.
import { all, run } from './db.js';
import { goodsRoute, goodsBus } from './tracking.js';

export const KINDS = { route: 'routes', bus: 'buses', trip: 'dispatches' };
export const EMPTY = { others: 'all', newAfter: null, show: [], hide: [] };
const rules = new Map(); // organization -> 'route 5' -> { kind, id, others, newAfter, show: Set, hide: Set }
const keyOf = (kind, id) => `${kind} ${id}`;
const inUse = (r) => r.others === 'none' || r.newAfter != null || r.show.length > 0 || r.hide.length > 0;

export async function loadSight() {
  for (const [kind, table] of Object.entries(KINDS)) await run(`DELETE FROM sight WHERE kind = ? AND ref_id NOT IN (SELECT id FROM ${table})`, kind);
  const rows = await all('SELECT * FROM sight');
  rules.clear(); // not before the new ones are here: without a rule everybody sees it
  for (const r of rows) keep(r.org_id, r.kind, r.ref_id, { others: r.others, newAfter: r.new_after, show: JSON.parse(r.show_to), hide: JSON.parse(r.hide_from) });
}
function keep(orgId, kind, id, r) {
  if (!rules.has(orgId)) rules.set(orgId, new Map());
  if (inUse(r)) rules.get(orgId).set(keyOf(kind, id), { kind, id, ...r, show: new Set(r.show), hide: new Set(r.hide) });
  else rules.get(orgId).delete(keyOf(kind, id));
}
// One after the other: what is in memory counts at once, and the last one written is the newest.
let writing = Promise.resolve();
export function setRule(orgId, kind, id, r) {
  keep(orgId, kind, id, r);
  const done = writing.then(() => write(orgId, kind, id, r));
  writing = done.catch(() => loadSight().catch(() => {})); // it was not written, so it does not count either
  return done;
}
/** This rider sees the route from now on. A whole group opens the same link in one minute, so nothing waits between reading and changing the rule. */
export async function showRoute(orgId, id, userId) {
  const r = ruleOf(orgId, 'route', id);
  if (!r.show.includes(userId)) await setRule(orgId, 'route', id, { ...r, show: [...r.show, userId] });
}
async function write(orgId, kind, id, r) {
  if (inUse(r)) await run('INSERT INTO sight (kind,ref_id,org_id,others,new_after,show_to,hide_from) VALUES (?,?,?,?,?,?,?) ON CONFLICT (kind, ref_id) DO UPDATE SET others = excluded.others, new_after = excluded.new_after, show_to = excluded.show_to, hide_from = excluded.hide_from',
    kind, id, orgId, r.others, r.newAfter, JSON.stringify(r.show), JSON.stringify(r.hide));
  else await run('DELETE FROM sight WHERE kind = ? AND ref_id = ?', kind, id);
}
const find = (orgId, kind, id) => (id == null ? undefined : rules.get(orgId)?.get(keyOf(kind, id)));
export const ruleOf = (orgId, kind, id) => { const r = find(orgId, kind, id); return r ? { others: r.others, newAfter: r.newAfter, show: [...r.show], hide: [...r.hide] } : { ...EMPTY }; };
/** The rules that name this rider: [{ kind, id, says: 'show' | 'hide' }]. */
export const naming = (u) => [...rules.get(u.orgId)?.values() ?? []].flatMap((r) => (r.hide.has(u.id) ? [{ kind: r.kind, id: r.id, says: 'hide' }] : r.show.has(u.id) ? [{ kind: r.kind, id: r.id, says: 'show' }] : []));

const shut = (u, r) => !!r && (r.hide.has(u.id) || (!r.show.has(u.id) && (r.others === 'none' || (r.newAfter != null && u.id > r.newAfter))));
const open = (u, kind, id) => !shut(u, find(u.orgId, kind, id));

/** A van with parcels or a hired bus is not there for riders. */
export const forRiders = (tripType) => tripType !== 'parcel' && tripType !== 'charter';
export const seesRoute = (u, id) => !goodsRoute(id) && open(u, 'route', id);
export const seesBus = (u, id) => !goodsBus(id) && open(u, 'bus', id);
/** The route, the vehicle and the trip itself must all allow it. A van that carries people today is there today. */
export const seesTrip = (u, t) => forRiders(t.type) && seesRoute(u, t.routeId) && open(u, 'bus', t.busId) && open(u, 'trip', t.id);
/** The same for a vehicle on the map. */
export const seesView = (u, b) => (b.trip ? seesTrip(u, { id: b.trip.id, busId: b.busId, routeId: b.routeId, type: b.trip.type }) : seesBus(u, b.busId));

/** What is shut for this rider. Two riders with the same text see the same. */
export const shutFor = (u) => [...rules.get(u.orgId)?.values() ?? []].filter((r) => shut(u, r)).map((r) => `${r.kind[0]}${r.id}`).sort().join(',');

/** A trip that is not for riders, which the office shows to this one: by the trip, or by a route or vehicle that has only such trips. */
export function seesDelivery(u, t) {
  if (forRiders(t.type)) return false;
  const of = [find(u.orgId, 'trip', t.id), find(u.orgId, 'route', t.routeId), find(u.orgId, 'bus', t.busId)];
  return !of.some((r) => r?.hide.has(u.id)) && !!(of[0]?.show.has(u.id) || (goodsRoute(t.routeId) && of[1]?.show.has(u.id)) || (goodsBus(t.busId) && of[2]?.show.has(u.id)));
}
