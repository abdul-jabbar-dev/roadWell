// The way of a trip with its times. No phone code in here, so that it can be tested.
import { declutter } from './declutter.js';

const M = 111_320, MOST = 600; // of a long day not every position is tried for a label
/** The time at the point of the way nearest to `at`, between the two positions around it: { lat, lng, t }, or null farther away than `reach` metres. `points`: [[lat, lng, time]]. */
export function timeAt(points, at, reach) {
  const k = Math.cos((at.lat * Math.PI) / 180);
  let best = null;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]], ax = (a[1] - at.lng) * k, ay = a[0] - at.lat, dx = (b[1] - a[1]) * k, dy = b[0] - a[0], len = dx * dx + dy * dy;
    const part = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0, off = M * Math.hypot(ax + dx * part, ay + dy * part);
    if (off <= reach && (!best || off < best.off - 0.5)) best = { off, lat: a[0] + dy * part, lng: a[1] + (b[1] - a[1]) * part, t: a[2] + (b[2] - a[2]) * part };
  }
  return best && { lat: best.lat, lng: best.lng, t: best.t };
}
/** As many times as there is room for: first where it stood, then both ends, then between. Each: { id, lat, lng, t, to?, side }. */
export function labels({ points, stays }, view, box, width = 74) {
  const inside = (p) => !box || (p.lng >= box[0] && p.lng <= box[2] && p.lat >= box[1] && p.lat <= box[3]), step = Math.max(1, Math.ceil(points.length / MOST));
  const some = points.length ? [points[0], points.at(-1), ...points.filter((_, i) => i && i % step === 0 && i < points.length - 1)] : [];
  const all = [...[...stays].sort((a, b) => b.to - b.t - (a.to - a.t)).map((s) => ({ ...s, id: `s${s.t}`, w: width + 24 })), ...some.map(([lat, lng, t]) => ({ id: `t${t}`, lat, lng, t, w: width }))].filter(inside);
  const shown = declutter(all.map((x) => ({ id: x.id, lat: x.lat, lng: x.lng, w: x.w, h: 26, gap: 9 })), view);
  const told = new Set(), again = (x) => { const m = Math.floor(x.t / 60_000), had = told.has(m); told.add(m); return had; }; // the same minute twice says nothing
  return all.filter((x) => shown.has(x.id) && (x.to || !again(x))).map((x) => ({ ...x, side: shown.get(x.id) }));
}
/** The box around it: [west, south, east, north]. */
export function boxOf(list) { // a loop: a long day has more points than a function may take as arguments
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [lat, lng] of list) { if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue; box[0] = Math.min(box[0], lng); box[1] = Math.min(box[1], lat); box[2] = Math.max(box[2], lng); box[3] = Math.max(box[3], lat); }
  return box;
}
