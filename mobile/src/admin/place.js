// Where an admin works: the whole organization ('all') or one branch, and what they may do. The same rules as the web
// (web/src/place.jsx); the server decides (server/src/scope.js), this only hides what would be refused.
import { createStore } from '../common/store.js';
import { safe } from '../common/disk.js';
import { onSession } from '../common/api.js';
import { useEffect } from 'react';
import { setLive, useGet, useLive } from '../common/live.js';

const KEY = 'admin-place';
const chosen = createStore({ id: safe.get(KEY) ?? 'all' });
export const usePlaceId = () => chosen.use((s) => s.id);
export const placeNow = () => chosen.get().id;
export function setPlace(id) { chosen.set({ id }); safe.set(KEY, id); }
onSession(() => setPlace('all'));

/** No phone code: the same choice the web makes. `user`: /me. `branches`: /admin/branches. */
export function makePlace(user, branches, id) {
  const list = branches ?? [], can = (what) => !!user?.can?.includes(what), company = can('company');
  const only = !company && list.length === 1 ? list[0].id : null; // one branch: nothing to choose
  const right = id === 'all' ? (only ?? 'all') : list.some((b) => b.id === id) ? id : (only ?? 'all');
  return {
    branches: list, id: right, can, company, only,
    branch: list.find((b) => b.id === right) ?? null,
    follows: !company && !!user?.trackAll, // sees the buses of every branch on the map
    inPlace: (branchId) => (right === 'all' ? company || !!user?.branchIds?.includes(branchId) : branchId === right),
    /** The branch something new belongs to, when nobody chose one. */
    home: right !== 'all' ? right : company ? null : list[0]?.id ?? null,
    /** For a query: ?branch=3, or nothing for all. */
    query: right === 'all' ? '' : `branch=${right}`,
  };
}

/** The branches, asked for once for the whole app (App.jsx draws this), not by every screen that needs them. */
export function BranchesFeed() {
  const me = useLive((s) => s.me), { data } = useGet(me ? '/admin/branches' : null);
  useEffect(() => { if (Array.isArray(data)) setLive({ branches: data }); }, [data]);
  return null;
}
const NONE = [];
/** The place of now, for any screen. */
export function usePlace() {
  const me = useLive((s) => s.me), id = usePlaceId(), branches = useLive((s) => s.branches) ?? NONE;
  return makePlace(me, branches, id);
}

/** Pages of the menu. `need`: what /me.can must hold. `company`: company pages, `branchOnly`: only inside one branch. */
export const PAGES = [
  { id: 'routes', icon: 'routes', word: 'pgRoutes', need: 'routes', group: 'grSetUp' },
  { id: 'places', icon: 'map-marker', word: 'pgPlaces', need: 'trips', group: 'grSetUp' },
  { id: 'schedules', icon: 'calendar-clock', word: 'pgSchedules', need: 'view', group: 'grDay' },
  { id: 'parcels', icon: 'package-variant-closed', word: 'pgParcels', need: 'trips', group: 'grDay' },
  { id: 'duty', icon: 'clock-outline', word: 'pgDuty', need: 'people', group: 'grDay' },
  { id: 'reports', icon: 'history', word: 'pgReports', need: 'view', group: 'grDay' },
  { id: 'transport', icon: 'bus-side', word: 'pgTransport', need: 'buses', group: 'grSetUp' },
  { id: 'people', icon: 'account-group', word: 'pgPeople', need: 'people', group: 'grSetUp' },
  { id: 'branch', icon: 'office-building', word: 'pgBranch', need: 'branch', branchOnly: true, group: 'grSetUp' },
  { id: 'branches', icon: 'office-building', word: 'pgBranches', need: 'company', group: 'grCompany' },
  { id: 'team', icon: 'key-variant', word: 'pgTeam', need: 'company', group: 'grCompany' },
  { id: 'org', icon: 'cellphone-cog', word: 'pgOrg', need: 'company', group: 'grCompany' },
  { id: 'billing', icon: 'cash', word: 'pgBilling', need: 'company', group: 'grCompany' },
];
/** The pages this person may open here. */
export const pagesFor = (place) => PAGES.filter((p) => place.can(p.need) && (!p.branchOnly || place.branch));
