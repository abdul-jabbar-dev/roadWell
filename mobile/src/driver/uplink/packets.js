// What goes over the air about a position, and how often. The same for every way of sending.
import { metres } from '../../common/line.js';

export const EVERY_MS = 2000;   // one position in this time while driving
export const PARKED_MS = 10_000; // and one in this time while standing: the server calls a phone silent after 25 s
export const SLOW = 1.5;        // m/s: walking pace

/** Is this position worth sending after `sent`? Often while driving, now and then while standing. */
export function due(fix, sent) {
  if (!sent || fix.ts < sent.ts) return true; // the clock of the phone was set back
  const ms = fix.ts - sent.ts;
  if (ms >= PARKED_MS - 500) return true;
  return ms >= EVERY_MS - 300 && ((fix.speed ?? 0) > SLOW || metres(sent, fix) > Math.max(8, fix.accuracy / 2));
}

/** Nothing that is not known, and nothing twice. */
export const packed = ({ lat, lng, speed, heading, accuracy, ts }) => ({ lat, lng, ts, ...(speed != null && { speed }), ...(heading != null && { heading }), ...(accuracy != null && { accuracy }) });
