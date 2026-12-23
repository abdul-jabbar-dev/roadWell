// GPS sometimes reports a very rough position or jumps hundreds of metres. Those are skipped.

const metres = (a, b) =>
  111_320 * Math.hypot(b.lat - a.lat, (b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180));

export const MAX_ERROR_M = 50; // never use a position whose error radius is larger than this
const MAX_SPEED = 40;         // m/s (144 km/h): anything faster is a GPS jump
const AGREE = 3;              // readings in a row at another place that make it the right one
const TRUST_PREV_MS = 30_000; // after this long, stop comparing with the old position

/**
 * TODO(you): tune this to what you see on your buses.
 * Stricter gives a cleaner track but more gaps between buildings; looser gives the opposite.
 *
 * @param {{lat:number,lng:number,accuracy:?number}} fix new position
 * @param {?{fix:object, at:number}} prev last accepted position and when it arrived
 * @returns {boolean} true to use the new position
 */
export function isGoodFix(fix, prev, now = Date.now()) {
  if (fix.accuracy > MAX_ERROR_M) return false;
  if (!prev || now - prev.at > TRUST_PREV_MS) return true;
  if (reachable(prev, fix, now)) return true;
  // Perhaps the old one was the jump. Several in a row that agree with each other are believed.
  const other = prev.other;
  prev.other = { fix, at: now, count: other && reachable(other, fix, now) ? other.count + 1 : 1 };
  return prev.other.count >= AGREE;
}
const reachable = (from, fix, now) =>
  metres(from.fix, fix) - (fix.accuracy ?? 0) - (from.fix.accuracy ?? 0) <= MAX_SPEED * Math.max(1, (now - from.at) / 1000);

/**
 * A parked bus's GPS wanders by a few metres. While stopped, average the readings (the more
 * precise one counts more). A moving bus is left untouched, so there is no lag.
 */
export function smoothParked(fix, prev) {
  if (!prev || (fix.speed ?? 0) > 1.5 || metres(prev.fix, fix) > (fix.accuracy ?? 0)) return fix;
  const a = Math.max(1, fix.accuracy ?? 30) ** 2;
  const b = Math.max(1, prev.fix.accuracy ?? 30) ** 2;
  const k = b / (a + b);
  return { ...fix, lat: prev.fix.lat + (fix.lat - prev.fix.lat) * k, lng: prev.fix.lng + (fix.lng - prev.fix.lng) * k };
}

/** Speed in m/s from two positions, for devices that don't report it. */
export function speedBetween(fix, prev, now = Date.now()) {
  if (!prev) return null;
  const d = metres(prev.fix, fix);
  const seconds = (now - prev.at) / 1000;
  // Movement smaller than the error radius is noise, not travel.
  return seconds >= 1 && d > (fix.accuracy ?? 0) ? d / seconds : null;
}
