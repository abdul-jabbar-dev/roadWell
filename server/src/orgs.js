// The customers (organizations), kept in memory because every request asks about one.
import crypto from 'node:crypto';
import { all } from './db.js';
import { haversine } from './geo.js';

let orgs = new Map();
export async function loadOrgs() {
  orgs = new Map((await all('SELECT * FROM organizations')).map((o) => [o.id, o]));
}
export const orgOf = (id) => orgs.get(id) ?? null;
export const orgByCode = (code) => [...orgs.values()].find((o) => o.join_code === code) ?? null;
export const campusOf = (id) => { const o = orgs.get(id); return o && { name: o.campus_name, lat: o.campus_lat, lng: o.campus_lng }; };
/** Is this point at some customer's campus? Used only to choose which way round a road path is worked out. */
export const atAnyCampus = (p) => [...orgs.values()].some((o) => haversine(p, { lat: o.campus_lat, lng: o.campus_lng }) < 200);

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // none that look alike
export const newJoinCode = () => Array.from({ length: 8 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('');

await loadOrgs();
