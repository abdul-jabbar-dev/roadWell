import { useSyncExternalStore } from 'react';
import { locate, measure } from './line.js';

// Tester mode for the debug driver (the server sends `developer: true`): made-up GPS, so a trip can be driven from a chair.
// The bus follows the route, a path drawn on the map, or a straight line. Same idea as the mobile app's Tester mode.
const M = 111_320;
const empty = () => ({ points: [], cum: [0], stops: [] });
let s = { on: false, running: false, going: true, mode: 'route', lat: 0, lng: 0, kmh: 30, heading: 0, at: 0, end: false, loop: false, drawing: false, route: empty(), drawn: empty() };
let jump = true; // the next fix is a new place, not a GPS jump
const listeners = new Set();
const put = (patch) => { s = { ...s, ...patch }; listeners.forEach((l) => l()); };
export const useTester = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => s);

const lineOf = () => (s.mode === 'drawn' ? s.drawn : s.route);
const total = (l) => l.cum.at(-1) ?? 0;

function pointAt({ points, cum }, d) {
  if (points.length < 2) return points[0] ? { lat: points[0][0], lng: points[0][1], heading: s.heading } : null;
  const x = Math.max(0, Math.min(cum.at(-1), d));
  let i = 1; while (i < cum.length - 1 && cum[i] < x) i++;
  const [a, b] = [points[i - 1], points[i]], t = cum[i] === cum[i - 1] ? 0 : (x - cum[i - 1]) / (cum[i] - cum[i - 1]);
  const k = Math.cos(a[0] * Math.PI / 180);
  return { lat: a[0] + (b[0] - a[0]) * t, lng: a[1] + (b[1] - a[1]) * t, heading: (Math.atan2((b[1] - a[1]) * k, b[0] - a[0]) * 180 / Math.PI + 360) % 360 };
}
const place = (at) => { const p = pointAt(lineOf(), at); jump = true; return p ? { at, ...p, end: false } : { at }; };
const drawn = (points) => put({ drawn: { points, cum: measure(points), stops: [] }, at: 0, end: false });

/** Where the Driver screen wants the made-up fixes: (rawFix, isJump) => void. */
let sink = () => {};

function step() {
  if (!s.on || !s.running) return;
  const ms = s.kmh / 3.6; // metres per second, and the timer runs once a second
  const line = lineOf();
  let { lat, lng, heading, at, end } = s;
  if (s.going && !end) {
    if (s.mode !== 'straight' && line.points.length > 1) {
      at += ms;
      if (at >= total(line)) { if (s.loop) at -= total(line); else { at = total(line); end = true; } }
      ({ lat, lng, heading } = pointAt(line, at));
    } else if (s.mode === 'straight') {
      const r = heading * Math.PI / 180;
      lat += (Math.cos(r) * ms) / M;
      lng += (Math.sin(r) * ms) / (M * Math.cos(lat * Math.PI / 180));
    }
  }
  put({ lat, lng, heading, at, end });
  if (!lat && !lng) return; // no starting place yet
  const moving = s.going && !end, j = jump; jump = false;
  sink({ lat, lng, speed: moving ? ms : 0, heading, accuracy: 5, ts: Date.now() }, j);
}
setInterval(step, 1000);

export const tester = {
  attach(fn) { sink = fn; },
  /** The shown route's line and the metres at which its stops are. */
  route(points, stops = []) {
    const r = s.route.points;
    const same = points.length === r.length && points[0]?.[0] === r[0]?.[0] && points.at(-1)?.[0] === r.at(-1)?.[0];
    if (same) return;
    const cum = measure(points);
    put({ route: { points, cum, stops: points.length > 1 ? stops.map((p) => locate(points, cum, [p.lat, p.lng])?.at ?? 0) : [] } });
  },
  enable(on) { put({ on, drawing: on ? s.drawing : false, ...(on && !s.lat ? place(s.at) : {}) }); },
  /** True while a trip is being shared with made-up positions. */
  run: (running) => { if (running) jump = true; put({ running }); },
  set: (patch) => put(patch),
  mode(mode) { put({ mode, drawing: mode === 'drawn' ? s.drawing : false, ...place(0) }); },
  addPoint: (lat, lng) => drawn([...s.drawn.points, [lat, lng]]),
  undoPoint: () => drawn(s.drawn.points.slice(0, -1)),
  clearPoints: () => drawn([]),
  reverse() { if (s.mode === 'drawn') { drawn([...s.drawn.points].reverse()); put(place(0)); } },
  goto(lat, lng) {
    const line = lineOf();
    if (s.mode !== 'straight' && line.points.length > 1) put(place(locate(line.points, line.cum, [lat, lng]).at));
    else { jump = true; put({ lat, lng, end: false }); }
  },
  rewind() { put({ ...place(0), going: true }); },
  nextStop() { put(place(s.route.stops.find((d) => d > s.at + 20) ?? total(s.route))); },
  faster: (by) => put({ kmh: Math.max(0, Math.min(140, s.kmh + by)) }),
};
