// The customers (organizations), kept in memory because every request asks about one.
import crypto from 'node:crypto';
import { all } from './db.js';
import { haversine } from './geo.js';

let orgs = new Map();
export async function loadOrgs() {
  orgs = new Map((await all('SELECT o.*, (SELECT MAX(p.until_at) FROM payments p WHERE p.org_id = o.id) AS paid_until FROM organizations o')).map((o) => [o.id, o]));
}
export const allOrgs = () => [...orgs.values()];
export const orgOf = (id) => orgs.get(id) ?? null;
export const orgByCode = (code) => [...orgs.values()].find((o) => o.join_code === code) ?? null;
export const baseOf = (id) => { const o = orgs.get(id); return o && { name: o.base_name, lat: o.base_lat, lng: o.base_lng }; };
/** Is this point at some customer's base? Used only to choose which way round a road path is worked out. */
export const atAnyBase = (p) => [...orgs.values()].some((o) => haversine(p, { lat: o.base_lat, lng: o.base_lng }) < 200);

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // none that look alike
export const newJoinCode = () => Array.from({ length: 8 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('');

await loadOrgs();
