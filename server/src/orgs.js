// The customers (organizations), kept in memory because every request asks about one.
import crypto from 'node:crypto';
import { z } from 'zod';
import { all } from './db.js';
import { haversine } from './geo.js';

let orgs = new Map();
export async function loadOrgs() {
  const [rows, bought] = await Promise.all([
    all('SELECT o.*, (SELECT MAX(p.until_at) FROM payments p WHERE p.org_id = o.id) AS paid_until FROM organizations o'),
    all('SELECT org_id, plan, days, kind, buses, price_per_bus, from_at, until_at FROM payments WHERE plan IS NOT NULL AND until_at > ? ORDER BY from_at', Date.now() - 60 * 86_400_000), // older ones say nothing about today
  ]);
  const periods = Map.groupBy(bought, (p) => p.org_id);
  orgs = new Map(rows.map((o) => [o.id, { ...o, periods: periods.get(o.id) ?? [] }]));
}
export const allOrgs = () => [...orgs.values()];
export const orgOf = (id) => orgs.get(id) ?? null;
export const orgByCode = (code) => [...orgs.values()].find((o) => o.join_code === code) ?? null;
export const baseOf = (id) => { const o = orgs.get(id); return o && { name: o.base_name, lat: o.base_lat, lng: o.base_lng }; };
/** Is this point at some customer's base? Used only to choose which way round a road path is worked out. */
export const atAnyBase = (p) => [...orgs.values()].some((o) => haversine(p, { lat: o.base_lat, lng: o.base_lng }) < 200);

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // none that look alike
export const newJoinCode = () => Array.from({ length: 8 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('');

// One company, one account: the database keeps both unique, so they are written in one way only.
export const bdMobile = z.string().trim().max(30).transform((v) => v.replace(/[\s()-]/g, '').replace(/^(\+|00)?88(?=01)/, ''))
  .refine((v) => /^01[3-9]\d{8}$/.test(v), 'Enter a Bangladeshi mobile number, like 01712345678');
export const tradeLicense = z.string().trim().max(40).transform((v) => v.replace(/[০-৯]/g, (c) => c.charCodeAt(0) - 0x09e6).toUpperCase().replace(/[^\p{L}\p{N}]/gu, ''))
  .refine((v) => v.length >= 4, 'Enter the whole number of the trade licence');
/** What to answer when the database refused a second account of the same company; else null. */
export const sameCompany = (e) => {
  const what = String(e.constraint ?? e.message);
  return what.includes('trial_phone') ? { error: 'This phone number already started a free trial. Contact us to go on.', code: 'phone_taken' }
    : what.includes('trade_license') ? { error: 'A company with this trade licence is here already. Contact us to go on.', code: 'license_taken' } : null;
};

await loadOrgs();
