// What the admin screens work out without the phone: times, dates, numbers and lists. Tested without a phone.
import { plainDigits } from '../common/words.js';

/** '07:30' or '7.30' → minutes after midnight; null when it is no time. */
export function minutesOf(text) {
  const m = /^\s*(\d{1,2})[:.](\d{2})\s*$/.exec(plainDigits(String(text ?? '')));
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}
/** Minutes after midnight → '07:30'. */
export const clockOf = (minutes) => (minutes == null ? '' : `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`);
/** '2026-12-31' → true when it is a real day. */
export function isDay(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(plainDigits(String(text ?? '')).trim());
  if (!m) return false;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]);
}
/** A day of the phone's calendar → '2026-12-31'. */
export const dayKey = (ms = Date.now()) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** '2026-12-31' → the start of that day on this phone, in ms. */
export const dayStartOf = (key) => { const [y, m, d] = plainDigits(key).split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
/** A number that was typed, with Bangla or Hindi digits; null when empty, NaN when wrong. */
export function numberOf(text) {
  const t = plainDigits(String(text ?? '')).replace(/,/g, '').trim();
  if (!t) return null;
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}
/** Does this thing fit what was typed in the search box? Case and spaces do not count. */
export function fits(query, ...texts) {
  const q = String(query ?? '').trim().toLowerCase();
  if (!q) return true;
  return texts.some((x) => x != null && String(x).toLowerCase().includes(q));
}
/** A query string from an object: undefined, null and '' are left out. */
export function queryOf(o) {
  const parts = Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
  return parts.length ? `?${parts.join('&')}` : '';
}
/** Path with the branch of the place, when one branch is chosen. */
export const withPlace = (path, place) => (place?.query ? `${path}${path.includes('?') ? '&' : '?'}${place.query}` : path);
/** Groups a list by a key, keeping the order: [[key, items]]. */
export function groupBy(list, key) {
  const out = new Map();
  for (const x of list ?? []) { const k = typeof key === 'function' ? key(x) : x[key]; if (!out.has(k)) out.set(k, []); out.get(k).push(x); }
  return [...out];
}
/** Only what changed, for a PATCH: the keys of `now` whose value differs from `was`. */
export function changed(was, now) {
  return Object.fromEntries(Object.entries(now).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(was?.[k])));
}
/** Days of the week as the server keeps them: 0 Sunday … 6 Saturday. */
export const WEEK = [0, 1, 2, 3, 4, 5, 6];
