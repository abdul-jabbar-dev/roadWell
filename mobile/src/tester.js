import { useSyncExternalStore } from 'react';
import { feed, forgetFix, isSharing, setFake } from './tracking.js';
import { locate, measure } from './line.js';

// Tester mode, for the debug driver only (the server sends `developer: true`): made-up GPS, so a trip can be driven from a chair.
// The bus follows the route, a path drawn on the map, or a straight line, and every part can be changed while it drives.
const M = 111_320;
const empty = () => ({ points: [], cum: [0], stops: [] });
let s = { on: false, going: true, mode: 'route', lat: 0, lng: 0, kmh: 30, heading: 0, at: 0, end: false, loop: false, drawing: false, route: empty(), drawn: empty() };
const listeners = new Set();
const put = (patch) => { s = { ...s, ...patch }; listeners.forEach((l) => l()); };
export const useTester = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => s);

const lineOf = () => (s.mode === 'drawn' ? s.drawn : s.route);
const total = (l) => l.cum.at(-1) ?? 0;

/** The point `d` metres from the start of the line, and the heading there. */
function pointAt({ points, cum }, d) {
  if (points.length < 2) return points[0] ? { lat: points[0][0], lng: points[0][1], heading: s.heading } : null;
  const x = Math.max(0, Math.min(cum.at(-1), d));
  let i = 1; while (i < cum.length - 1 && cum[i] < x) i++;
  const [a, b] = [points[i - 1], points[i]], t = cum[i] === cum[i - 1] ? 0 : (x - cum[i - 1]) / (cum[i] - cum[i - 1]);
  const k = Math.cos(a[0] * Math.PI / 180);
  return { lat: a[0] + (b[0] - a[0]) * t, lng: a[1] + (b[1] - a[1]) * t, heading: (Math.atan2((b[1] - a[1]) * k, b[0] - a[0]) * 180 / Math.PI + 360) % 360 };
}

function step() {
  if (!s.on || !isSharing()) return;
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
  const moving = s.going && !end;
  feed([{ coords: { latitude: lat, longitude: lng, accuracy: 5, speed: moving ? ms : 0, heading, altitude: 0 }, timestamp: Date.now(), mocked: false }]).catch(() => {});
}
setInterval(step, 1000);

const place = (at) => { const p = pointAt(lineOf(), at); return p ? { at, ...p, end: false } : { at }; };
const drawn = (points) => put({ drawn: { points, cum: measure(points), stops: [] }, at: 0, end: false });

export const tester = {
  /** The line of the route that is shown, and the metres at which each stop is. */
  route(points, stops = []) {
    const r = s.route.points;
    const same = points.length === r.length && points[0]?.[0] === r[0]?.[0] && points.at(-1)?.[0] === r.at(-1)?.[0];
    if (!same) put({ route: { points, cum: measure(points), stops } });
  },
  enable(on) {
    setFake(on);
    if (on) { forgetFix(); put({ on, ...(s.lat ? {} : place(s.at)) }); } else put({ on, drawing: false });
  },
  set: (patch) => put(patch),
  mode(mode) { forgetFix(); put({ mode, drawing: mode === 'drawn' ? s.drawing : false, ...place(0) }); },
  /** Drawn path: tap on the map to add points. */
  addPoint: (lat, lng) => drawn([...s.drawn.points, [lat, lng]]),
  undoPoint: () => drawn(s.drawn.points.slice(0, -1)),
  clearPoints: () => drawn([]),
  reverse() { forgetFix(); const pts = [...lineOf().points].reverse(); if (s.mode === 'drawn') { drawn(pts); put(place(0)); } },
  /** Jump to a place. On a line it is put on the nearest part of it. */
  goto(lat, lng) {
    forgetFix();
    const line = lineOf();
    if (s.mode !== 'straight' && line.points.length > 1) put(place(locate(line.points, line.cum, [lat, lng]).at));
    else put({ lat, lng, end: false });
  },
  rewind() { forgetFix(); put({ ...place(0), going: true }); },
  nextStop() {
    const to = s.route.stops.find((d) => d > s.at + 20) ?? total(s.route);
    forgetFix(); put(place(to));
  },
  faster: (by) => put({ kmh: Math.max(0, Math.min(140, s.kmh + by)) }),
};
