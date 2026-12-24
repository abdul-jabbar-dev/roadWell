// Which readings of the GPS are used, and how. The same rules as web/src/accuracy.js, but timed by the clock of the GPS,
// because Android can hand over a reading a little late while the screen is off. No phone code in here: it is tested.
export const MAX_ERROR_M = 50;  // a position whose error radius is larger is never used
export const EVERY_MS = 2000;   // one position in this time while driving
export const PARKED_MS = 10_000; // and one in this time while standing: the server calls a phone silent after 25 s
const MAX_SPEED = 40;           // m/s (144 km/h): anything faster is a GPS jump
const AGREE = 3;                // readings in a row at another place that make it the right one
const TRUST_PREV_MS = 30_000;   // after this long the old position says nothing any more
const SLOW = 1.5;               // m/s: walking pace, where the direction of the GPS is only noise

export const metres = (a, b) => 111_320 * Math.hypot(b.lat - a.lat, (b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180));
const round = (x, places) => Math.round(x * 10 ** places) / 10 ** places;
const known = (x) => x != null && x >= 0; // Android says -1 when it does not know

/** A location of the phone in the shape that the server expects. 6 decimals is 10 cm; more would only cost data. */
export const toFix = ({ coords: c, timestamp, mocked }) => ({
  lat: round(c.latitude, 6), lng: round(c.longitude, 6), accuracy: c.accuracy == null ? null : round(c.accuracy, 1),
  speed: known(c.speed) ? round(c.speed, 2) : null, heading: known(c.heading) ? Math.round(c.heading) : null, ts: Math.round(timestamp), mocked: !!mocked,
});

const reachable = (from, fix) => metres(from, fix) - fix.accuracy - from.accuracy <= MAX_SPEED * Math.max(1, (fix.ts - from.ts) / 1000);

/**
 * One reading after the other. `take(raw)` gives { fix } to use, or { why } it is not: 'fake', 'rough', 'old' or 'jump'.
 * `gap`: how long there was no good position before this one, when that was long.
 */
export function createFilter() {
  let last = null, other = null; // the last good one, and a row of readings somewhere else
  return {
    get last() { return last; },
    /** The next reading may be anywhere: a new trip, or the tester was moved. */
    forget() { last = other = null; },
    take({ mocked, ...raw }) {
      if (mocked) return { why: 'fake' };
      if (raw.accuracy == null || raw.accuracy > MAX_ERROR_M) return { why: 'rough' };
      if (last && raw.ts <= last.ts) return { why: 'old' };
      const gap = last ? raw.ts - last.ts : 0;
      if (last && gap <= TRUST_PREV_MS && !reachable(last, raw)) {
        // Perhaps the last one was the jump. Several in a row that agree with each other are believed.
        other = { fix: raw, count: other && reachable(other.fix, raw) ? other.count + 1 : 1 };
        if (other.count < AGREE) return { why: 'jump' };
        last = null;
      }
      other = null;
      const fix = refine(raw, last);
      last = fix;
      return { fix, ...(gap > TRUST_PREV_MS && { gap }) };
    },
  };
}

/** Speed and direction where the phone gives none. A parked vehicle's position is steadied; a moving one is left as it is, so nothing lags. */
export function refine(raw, prev) {
  if (!prev) return raw;
  const seconds = (raw.ts - prev.ts) / 1000, way = metres(prev, raw);
  // Less than the error radius is noise, not travel.
  const speed = raw.speed ?? (seconds >= 1 && seconds < 30 && way > raw.accuracy ? round(way / seconds, 2) : null);
  const stands = (speed ?? 0) <= SLOW, fix = { ...raw, speed, heading: stands || raw.heading == null ? prev.heading : raw.heading };
  if (!stands || way > raw.accuracy) return fix;
  const a = Math.max(1, raw.accuracy) ** 2, b = Math.max(1, prev.accuracy) ** 2, k = b / (a + b); // the more precise one counts more
  return { ...fix, lat: round(prev.lat + (raw.lat - prev.lat) * k, 6), lng: round(prev.lng + (raw.lng - prev.lng) * k, 6) };
}

/** Is this position worth sending after `sent`? Often while driving, now and then while standing. */
export function due(fix, sent) {
  if (!sent) return true;
  const ms = fix.ts - sent.ts;
  if (ms >= PARKED_MS - 500) return true;
  return ms >= EVERY_MS - 300 && ((fix.speed ?? 0) > SLOW || metres(sent, fix) > Math.max(8, fix.accuracy / 2));
}

/** What goes over the air: nothing that is not known, and nothing twice. */
export const packed = ({ lat, lng, speed, heading, accuracy, ts }) => ({ lat, lng, ts, ...(speed != null && { speed }), ...(heading != null && { heading }), ...(accuracy != null && { accuracy }) });

/** The road really driven, for the map. One point per so many metres; when it gets long, every second one goes. */
export function createTrail(most = 600) {
  let points = [], every = 15;
  return {
    get points() { return points; },
    clear() { points = []; every = 15; },
    add({ lat, lng }) {
      const end = points.at(-1);
      if (end && metres({ lat: end[0], lng: end[1] }, { lat, lng }) < every) return false;
      points = [...points, [lat, lng]];
      if (points.length > most) { points = points.filter((_, i) => i % 2 === 0); every *= 2; }
      return true;
    },
  };
}
