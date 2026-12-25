// Where the bus is on its route line. Lines are [[lat, lng], ...] in travel order; distances in metres.
const M = 111_320;
const flat = (lat) => Math.cos((lat * Math.PI) / 180);
/** Metres between two { lat, lng }. */
export const metres = (a, b) => M * Math.hypot(b.lat - a.lat, (b.lng - a.lng) * flat(a.lat));
const gap = (a, b) => M * Math.hypot(b[0] - a[0], (b[1] - a[1]) * flat(a[0]));
/** A place that can be drawn: { lat, lng } with real numbers. A stop the office has not put on the map yet has none. */
export const isPlace = (p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lng);
export const isPoint = (p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
/** A direction in degrees, or 0: a phone without a compass says nothing, or NaN. */
export const angle = (x) => (Number.isFinite(x) ? x : 0);

/** Distance from the start of the line to each of its points. */
export function measure(line) {
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + gap(line[i - 1], line[i]));
  return cum;
}

/**
 * The nearest place on the line: { at: metres from the start, off: metres beside it, point }.
 * `near`: where the bus was. A road can pass the same spot twice, and then the part just ahead is the right one.
 * `from`: ignore everything before this many metres.
 */
export function locate(line, cum, [lat, lng], { near = null, from = 0 } = {}) {
  const k = flat(lat);
  let best = null, least = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    if (cum[i + 1] < from) continue;
    const ax = (line[i][1] - lng) * k, ay = line[i][0] - lat;
    const dx = (line[i + 1][1] - line[i][1]) * k, dy = line[i + 1][0] - line[i][0];
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
    const off = M * Math.hypot(ax + dx * t, ay + dy * t);
    const at = cum[i] + (cum[i + 1] - cum[i]) * t;
    const cost = off + (near != null && (at < near - 150 || at > near + 1500) ? 150 : 0);
    if (cost < least) {
      least = cost;
      best = { at, off, point: [line[i][0] + (line[i + 1][0] - line[i][0]) * t, line[i][1] + (line[i + 1][1] - line[i][1]) * t] };
    }
  }
  return best;
}

/** Metres from the start to each stop, never going backwards. */
export function stopsAt(line, cum, stops) {
  let from = 0;
  return stops.map((s) => { from = Math.max(from, locate(line, cum, [s.lat, s.lng], { from })?.at ?? from); return from; });
}

/** The piece of the line between two distances, or null when there is none. */
export function piece(line, cum, a, b) {
  if (!(b - a > 1)) return null;
  const point = (d) => {
    const i = Math.min(line.length - 2, Math.max(0, cum.findIndex((m) => m >= d) - 1));
    const t = cum[i + 1] > cum[i] ? Math.max(0, Math.min(1, (d - cum[i]) / (cum[i + 1] - cum[i]))) : 0;
    return [line[i][0] + (line[i + 1][0] - line[i][0]) * t, line[i][1] + (line[i + 1][1] - line[i][1]) * t];
  };
  return [point(a), ...line.filter((_, i) => cum[i] > a && cum[i] < b), point(b)];
}

/** The parts of a driven trail that left the route by more than `min` metres. `seen` remembers earlier answers. */
export function detours(line, cum, trail, min, seen = new WeakMap()) {
  const out = [];
  let open = null;
  for (const p of trail) {
    if (!seen.has(p)) seen.set(p, (line.length > 1 ? locate(line, cum, p).off : Infinity) > min);
    if (!seen.get(p)) { open = null; continue; }
    if (!open) out.push(open = []);
    open.push(p);
  }
  return out.filter((part) => part.length > 1);
}

/** The road of a route, or its stops joined by the admin's dragged points while the road is not known. Only points that can be drawn. */
export function pathOf(r) {
  if (Array.isArray(r?.path) && r.path.length) return r.path.filter(isPoint);
  const stops = Array.isArray(r?.stops) ? r.stops.filter(isPlace) : [];
  return stops.flatMap((s, i) => [[s.lat, s.lng], ...(i < stops.length - 1 && Array.isArray(s.via) ? s.via : [])]).filter(isPoint);
}

const SNAP_M = 30;    // a position this close to the road is drawn on it
const JUMP_M = 700;   // further than this is shown at once, not driven
/** The shortest way round from one direction to another, in degrees (-180..180). */
const swing = (a, b) => ((((b - a) % 360) + 540) % 360) - 180;

/** The point `d` metres along the line, and which way the road points there. */
export function along(line, cum, d) {
  if (line.length < 2) return { lat: line[0]?.[0], lng: line[0]?.[1], heading: 0 };
  let i = 0, hi = line.length - 2;
  while (i < hi) { const mid = (i + hi + 1) >> 1; if (cum[mid] <= d) i = mid; else hi = mid - 1; }
  const [a, b] = [line[i], line[i + 1]];
  const t = cum[i + 1] > cum[i] ? Math.max(0, Math.min(1, (d - cum[i]) / (cum[i + 1] - cum[i]))) : 0;
  return {
    lat: a[0] + (b[0] - a[0]) * t,
    lng: a[1] + (b[1] - a[1]) * t,
    heading: (Math.atan2((b[1] - a[1]) * flat(a[0]), b[0] - a[0]) * 180) / Math.PI,
  };
}

/**
 * How a vehicle gets from where it is drawn to its new position: returns (k: 0..1) => { lat, lng, heading }.
 * With a route line it follows the bends of the road instead of cutting across them.
 */
export function motion(from, to, line = [], cum = []) {
  if (!isPlace(to)) return () => from;
  if (!isPlace(from) || !Number.isFinite(from.heading)) return () => to;
  const turned = (heading, k) => from.heading + swing(from.heading, angle(heading)) * Math.min(1, k * 3);
  if (gap([from.lat, from.lng], [to.lat, to.lng]) > JUMP_M) return () => to;
  let end = to;
  if (line.length > 1) {
    const a = locate(line, cum, [from.lat, from.lng]);
    const b = a && locate(line, cum, [to.lat, to.lng], { near: a.at });
    if (b && b.off <= SNAP_M) {
      end = { ...to, lat: b.point[0], lng: b.point[1] };
      const ahead = b.at - a.at;
      if (a.off <= SNAP_M && ahead > 2 && ahead < JUMP_M) {
        return (k) => { const p = along(line, cum, a.at + ahead * k); return { lat: p.lat, lng: p.lng, heading: turned(p.heading, k) }; };
      }
    }
  }
  return (k) => ({ lat: from.lat + (end.lat - from.lat) * k, lng: from.lng + (end.lng - from.lng) * k, heading: turned(end.heading, k) });
}

/** A darker shade of a #rrggbb colour, for the edge of a route line. */
export const darker = (hex) => (!/^#[0-9a-f]{6}/i.test(hex ?? '') ? '#333333' : `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.62).toString(16).padStart(2, '0')).join('')}`);

/** For the bubble on a route: halfway point, and "20.9 km · 1 h 19 min". Without `seconds`, at an average bus pace. */
export function summary(line, stops, seconds) {
  if (line.length < 2) return null;
  const cum = measure(line), meters = cum.at(-1);
  const minutes = Math.max(1, Math.round((seconds || meters / 6 + 30 * Math.max(0, stops - 2)) / 60));
  const time = minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  return { ...along(line, cum, meters / 2), time, distance: `${(meters / 1000).toFixed(1)} km` };
}

const way = (t) => (t.direction === 'outgoing' ? 'back' : 'path');
/**
 * What to draw: a running trip as it is really driven, which can differ from its route, and the plain route where none runs.
 * `lineOf(bus)`: { key, name, color, stops, path, note, custom, direction, tripId }, or null.
 */
export function linesOf(routes, trips) {
  const byId = new Map((Array.isArray(routes) ? routes : []).map((r) => [r.id, { ...r, key: `route-${r.id}` }])), running = (Array.isArray(trips) ? trips : []).filter((t) => t?.active);
  const ofTrip = new Map(running.map((t) => [t.id, {
    key: `trip-${t.id}`, id: t.routeId, tripId: t.id, name: t.routeName, color: t.color, custom: t.custom, note: t.note, direction: t.direction, stops: t.stops, passed: t.passed,
    path: t.path ?? (t.custom ? null : byId.get(t.routeId)?.[way(t)]),
  }]));
  const busy = new Set(running.map((t) => t.routeId));
  return { byId, lines: [...[...byId.values()].filter((r) => !busy.has(r.id)), ...ofTrip.values()], lineOf: (bus) => ofTrip.get(bus?.trip?.id) ?? byId.get(bus?.routeId) ?? null };
}

/** The clock time of a stop still ahead: counted back from the one arrival time that everybody sees, so that no two places say different minutes. */
export function timeAt(bus, eta) {
  const last = bus?.etas?.at(-1);
  if (eta?.seconds == null) return null;
  return bus.trip?.arrival && last?.seconds != null ? bus.trip.arrival - (last.seconds - eta.seconds) * 1000 : Date.now() + eta.seconds * 1000;
}
