// The rules an organization sets for its trips. Each is off, a warning, or a stop. What each one means is in checks.js.
import { all } from './db.js';
import { orgOf } from './orgs.js';

export const LEVELS = ['off', 'warn', 'stop'];
/** How it is until the customer changes it. `value`: minutes or hours, for the rules that need a number. */
export const RULES = {
  route: { level: 'stop' },           // the route's own list of vehicles, drivers and kinds of trip
  branch: { level: 'warn' },          // a vehicle or driver of another branch
  vehicle_paper: { level: 'warn' },   // a paper of the vehicle has ended
  driver_paper: { level: 'warn' },    // a paper of the driver has ended
  service: { level: 'warn' },         // the next service is overdue
  overlap: { level: 'stop', value: 10 }, // minutes between two trips of a bus or driver that are planned
  rest: { level: 'off', value: 30 },  // minutes between two trips of a driver
  hours: { level: 'off', value: 10 }, // hours on trips within 24 hours
  parcel_branch: { level: 'stop' },   // a parcel on a trip of another branch
  speed: { level: 'warn', value: 80 }, // km/h: faster than this for a while tells the office and is written down (speeding.js)
};
export const rulesOf = (orgId) => {
  const own = JSON.parse(orgOf(orgId)?.rules || '{}');
  return Object.fromEntries(Object.entries(RULES).map(([k, usual]) => [k, { ...usual, ...own[k] }]));
};

const OPEN = { kinds: null, types: null, drivers: null, auto_seats: false, auto_parcels: false, members_only: false };
/** What a route allows (null: anything) and what gets on its trips by itself. */
export const routeRules = (route) => ({ ...OPEN, ...JSON.parse(route?.rules || '{}') });

/** The newest paper of each name, for every vehicle or person: a new one takes the place of the old. */
export async function papers(kind, owner, orgId) {
  const rows = await all(`SELECT id, ${owner} AS owner, title, until_at FROM files WHERE org_id = ? AND kind = ? AND ${owner} IS NOT NULL ORDER BY id DESC`, orgId, kind), seen = new Set();
  return rows.filter((f) => { const key = `${f.owner}|${f.title.toLowerCase()}`; return !seen.has(key) && seen.add(key); }).filter((f) => f.until_at != null);
}
