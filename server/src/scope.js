// What a person inside an organization may do, and in which branches.
// A company admin works everywhere. A branch admin and a dispatcher work only in the branches they were given.
import { snapshot } from './tracking.js';
import { counts, spots } from './waiting.js';
import * as riders from './riders.js';

export const LEVELS = ['company', 'branch', 'dispatcher', 'vendor'];
/** Everything not named here is for the company admin only. */
const MAY = {
  branch: new Set(['view', 'routes', 'buses', 'people', 'approve', 'trips', 'branch']),
  dispatcher: new Set(['view', 'approve', 'trips']),
  vendor: new Set(), // an outside company: nothing here, only its own page (fleet.js, /vendor)
};
const levelOf = (u) => (u.role === 'admin' ? u.level : u.developer ? 'company' : null);
export const isScoped = (u) => u.role === 'admin' && u.level !== 'company';
export const may = (u, what) => levelOf(u) === 'company' || !!MAY[levelOf(u)]?.has(what);
export const permissions = (u) => (levelOf(u) === 'company' ? ['company', ...MAY.branch] : [...(MAY[levelOf(u)] ?? [])]);

/** May work with something of this branch. Something in no branch belongs to the company admin. */
export const inScope = (u, branchId) => !isScoped(u) || u.branchIds.includes(branchId);
/** May see it move on the map. Some may follow the buses of every branch, and change nothing there. */
export const canSee = (u, branchId) => inScope(u, branchId) || !!u.trackAll;
/** The same rule for a query: [sql, ...parameters] */
export function scopeSql(u, column) {
  if (!isScoped(u)) return [''];
  return u.branchIds.length ? [` AND ${column} IN (${u.branchIds.map(() => '?').join(',')})`, ...u.branchIds] : [' AND 1 = 0'];
}

/** People with the same one see the same routes and trips: for an answer that is made once for all of them (answers.js). */
export const audienceOf = (u) => (isScoped(u) ? `${u.level}:${u.trackAll ? 'all' : ''}:${u.branchIds.toSorted((a, b) => a - b)}` : may(u, 'view') ? 'company' : u.role);

/** A van with parcels or a hired bus is not there for riders. */
export const forRiders = (tripType) => tripType !== 'parcel' && tripType !== 'charter';
export const isRider = (u) => u.role === 'rider' && !u.developer;
export const busesFor = (u) => snapshot(u.orgId).filter((b) => canSee(u, b.branchId) && (!isRider(u) || forRiders(b.trip?.type)));
export const waitingFor = (u) => counts(u.orgId, (branch) => inScope(u, branch));
/** Where on the road somebody waits: not for riders. */
export const spotsFor = (u) => (isRider(u) ? [] : spots(u.orgId, (branch) => inScope(u, branch)));
/** Riders carry names, so following all buses is not enough to see them. A rider sees only themselves. */
const seesRider = (u) => {
  if (isRider(u)) return (r) => r.id === u.id;
  if (!isScoped(u)) return () => true;
  const own = new Set(snapshot(u.orgId).filter((b) => inScope(u, b.branchId)).map((b) => b.busId));
  return (r) => (r.busId != null ? own.has(r.busId) : inScope(u, r.branchId));
};
export const ridersFor = (u) => riders.summary(u.orgId, seesRider(u));
export const riderDetailFor = (u) => riders.detail(u.orgId, seesRider(u));
