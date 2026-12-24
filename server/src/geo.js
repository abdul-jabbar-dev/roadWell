// Small geo helpers (no external deps). Distances in metres.

const R = 6371000;
const toRad = (d) => (d * Math.PI) / 180;

export function haversine(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

// Project point p onto segment a-b using a local equirectangular approximation
// (accurate enough for segments of a few km). Returns {t, dist, point}.
export function projectOnSegment(p, a, b) {
  const kx = Math.cos(toRad(a.lat));
  const ax = a.lng * kx, ay = a.lat, bx = b.lng * kx, by = b.lat;
  const px = p.lng * kx, py = p.lat;
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const point = { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
  return { t, point, dist: haversine(p, point) };
}

// A road has hundreds of points and stays as it is; only the bus moves. So what depends on the road alone is worked out
// once and kept as long as that road is. Neither a road nor a list of points may be changed after it was given here.
export const once = (make) => { const known = new WeakMap(); return (x) => { let y = known.get(x); if (y === undefined) known.set(x, (y = make(x))); return y; }; };
/** A road as it is stored, [[lat, lng], ...], as points. */
export const pointsOf = once((road) => road.map(([lat, lng]) => ({ lat, lng })));
/** Metres from the first point to each. */
const lengthsOf = once((pts) => {
  const out = [0];
  for (let i = 1; i < pts.length; i++) out.push(out[i - 1] + haversine(pts[i - 1], pts[i]));
  return out;
});

// Snap p to a polyline. Returns { index, t, dist, alongMeters, cumulative }
// alongMeters = distance from polyline start to the snapped point.
export function snapToPolyline(p, pts) {
  const cumulative = lengthsOf(pts);
  let best = null;
  for (let i = 0; i < pts.length - 1; i++) {
    const r = projectOnSegment(p, pts[i], pts[i + 1]);
    if (!best || r.dist < best.dist) {
      const segLen = cumulative[i + 1] - cumulative[i];
      best = { index: i, t: r.t, dist: r.dist, alongMeters: cumulative[i] + segLen * r.t };
    }
  }
  return { ...best, cumulative };
}

const LOST_M = 60; // the line somewhere else is this much nearer: we had lost it
const SAME_M = 20, BACK_M = 30; // two passes of the road this close to each other are the same place; a standing bus seems to roll back this far
/**
 * The same for something that drives along the line: `from` is where it was, in metres from the start, `reach` how far it can
 * have come since. A road that passes a place twice, there and back or in a loop, is then taken in the order in which it is
 * driven. Not on the road near there: the nearest place of the whole line, as above.
 */
export function snapNear(p, pts, from, reach, within) {
  const whole = snapToPolyline(p, pts);
  if (from == null) return whole;
  const { cumulative } = whole, lows = [];
  let before = Infinity, low = null; // the nearest place of each pass
  for (let i = 0; i < pts.length - 1; i++) {
    if (cumulative[i + 1] < from - reach || cumulative[i] > from + reach) continue;
    const r = projectOnSegment(p, pts[i], pts[i + 1]);
    if (r.dist < before) low = { index: i, t: r.t, dist: r.dist, alongMeters: cumulative[i] + (cumulative[i + 1] - cumulative[i]) * r.t };
    else if (r.dist > before && low) { lows.push(low); low = null; }
    before = r.dist;
  }
  if (low) lows.push(low);
  const best = Math.min(...lows.map((x) => x.dist));
  if (!(best <= within) || best > whole.dist + LOST_M) return whole;
  const close = lows.filter((x) => x.dist <= best + SAME_M && x.dist <= within);
  return { ...(close.find((x) => x.alongMeters >= from - BACK_M) ?? close.at(-1)), cumulative };
}
