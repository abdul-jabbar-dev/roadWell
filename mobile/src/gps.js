// Decides which GPS readings to trust. Same rules as web/src/accuracy.js, but timed by the GPS clock,
// because Android may hand over a reading a little late while the screen is off.

export const MAX_ERROR_M = 50; // never use a position whose error radius is larger than this
const MAX_SPEED = 40;          // m/s (144 km/h): anything faster is a GPS jump
const TRUST_PREV_MS = 30_000;  // after this long, stop comparing with the old position

export const metres = (a, b) =>
  111_320 * Math.hypot(b.lat - a.lat, (b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180));

/** A location from Android -> the shape the server expects. */
// Rounded: 6 decimals is 10 cm. Long numbers would only make every position cost more data.
const round = (x, places) => (x == null ? null : Math.round(x * 10 ** places) / 10 ** places);
export const toFix = ({ coords: c, timestamp, mocked }) => ({
  lat: round(c.latitude, 6),
  lng: round(c.longitude, 6),
  accuracy: round(c.accuracy ?? null, 1),
  speed: c.speed != null && c.speed >= 0 ? round(c.speed, 2) : null,
  heading: c.heading != null && c.heading >= 0 ? Math.round(c.heading) : null,
  ts: timestamp,
  mocked: !!mocked,
});

/** Why a reading cannot be used ('fake', 'rough', 'old', 'jump'), or null when it is good. */
export function reject(fix, prev) {
  if (fix.mocked) return 'fake';
  if (fix.accuracy == null || fix.accuracy > MAX_ERROR_M) return 'rough';
  if (!prev) return null;
  if (fix.ts <= prev.ts) return 'old';
  if (fix.ts - prev.ts > TRUST_PREV_MS) return null;
  const seconds = Math.max(1, (fix.ts - prev.ts) / 1000);
  return metres(prev, fix) - fix.accuracy - prev.accuracy > MAX_SPEED * seconds ? 'jump' : null;
}

/**
 * A parked bus's GPS wanders by a few metres. While stopped, average the readings (the more precise
 * one counts more) and keep the last heading. A moving bus is left untouched, so there is no lag.
 */
export function refine(fix, prev) {
  if (!prev) return fix;
  const stopped = (fix.speed ?? 0) <= 1.5;
  const out = { ...fix, heading: stopped || fix.heading == null ? prev.heading : fix.heading };
  if (!stopped || metres(prev, fix) > fix.accuracy) return out;
  const a = Math.max(1, fix.accuracy) ** 2;
  const b = Math.max(1, prev.accuracy) ** 2;
  const k = b / (a + b);
  return { ...out, lat: prev.lat + (fix.lat - prev.lat) * k, lng: prev.lng + (fix.lng - prev.lng) * k };
}
