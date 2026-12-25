// Where a trip drove and when. The phone's positions are in trip_path for 30 days (sync.js); after that the same way is still
// there as one short text per trip, about 12 letters for each point.
import { all, get, run } from './db.js';
import { haversine } from './geo.js';

const STAY_MS = 120_000;   // standing this long is worth telling: less is a traffic light
const SLOW = 1;            // m/s
const SAME_M = 60;         // still the same spot

const whole = (p) => [Math.round(p.lat * 1e5), Math.round(p.lng * 1e5), Math.round(p.ts / 1000)]; // to a metre and a second
/** Only what changed from one point to the next: small numbers. */
export function pack(points) {
  let last = [0, 0, 0];
  return points.map((p) => { const now = whole(p), step = now.map((n, i) => n - last[i]); last = now; return step.join(' '); }).join(';');
}
export function unpack(text) {
  const last = [0, 0, 0];
  return text ? text.split(';').map((step) => { step.split(' ').forEach((n, i) => { last[i] += Number(n); }); return { lat: last[0] / 1e5, lng: last[1] / 1e5, ts: last[2] * 1000 }; }) : [];
}
export const keepTrack = (tripId, points) => run('INSERT INTO trip_track (trip_id, points) VALUES (?, ?) ON CONFLICT DO NOTHING', tripId, pack(points));

/** Where it stood, and from when to when. Between two stored points it either drove or hardly moved. */
export function staysOf(points) {
  const out = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], ms = b.ts - a.ts;
    if (haversine(a, b) / (ms / 1000) >= SLOW) continue;
    const last = out.at(-1);
    if (last?.to === a.ts && haversine(last, a) < SAME_M) last.to = b.ts; else out.push({ lat: a.lat, lng: a.lng, t: a.ts, to: b.ts });
  }
  return out.filter((s) => s.to - s.t >= STAY_MS);
}

/**
 * The top speed of a trip: the highest speed held over three positions in a row, in m/s, or null. One bad reading of the
 * GPS (a jump between buildings) is never the top speed. `speeds` in the order they were driven.
 */
export function topSpeedOf(speeds) {
  const known = speeds.filter((x) => x != null && Number.isFinite(x)), n = Math.min(3, known.length); // a very short trip has fewer
  let top = 0;
  for (let i = 0; i + n <= known.length && n; i++) top = Math.max(top, Math.min(...known.slice(i, i + n)));
  return top || null;
}

/**
 * The speeds recorded during each of these trips ({ bus_id, started, ended, last_seen }), with a minute to spare.
 * One question for all of them: the history of a day is asked for again every few seconds.
 */
export async function speedsDuring(trips) {
  const from = (t) => Number(t.started) - 60_000, until = (t) => Number(t.ended ?? t.last_seen) + 60_000;
  const buses = [...new Set(trips.map((t) => t.bus_id))], ofBus = new Map(buses.map((id) => [id, []]));
  if (buses.length) {
    const rows = await all(`SELECT bus_id, ts, speed FROM trip_path WHERE bus_id IN (${buses.map(() => '?').join(',')}) AND ts BETWEEN ? AND ? AND speed IS NOT NULL ORDER BY ts`,
      ...buses, Math.min(...trips.map(from)), Math.max(...trips.map(until)));
    for (const r of rows) ofBus.get(r.bus_id).push(r);
  }
  return (t) => (ofBus.get(t.bus_id) ?? []).filter((r) => r.ts >= from(t) && r.ts <= until(t)).map((r) => Number(r.speed));
}

/** What the pages draw: { points: [[lat, lng, time]], stays, km, topSpeed }. */
export async function trackOf(tripId) {
  let points = await all('SELECT lat, lng, ts, speed FROM trip_path WHERE trip_id = ? ORDER BY ts', tripId);
  if (!points.length) points = unpack((await get('SELECT points FROM trip_track WHERE trip_id = ?', tripId))?.points);
  const meters = points.reduce((n, p, i) => (i ? n + haversine(points[i - 1], p) : 0), 0);
  return { points: points.map((p) => [p.lat, p.lng, p.ts]), stays: staysOf(points), km: Math.round(meters / 100) / 10, topSpeed: topSpeedOf(points.map((p) => p.speed)) };
}
