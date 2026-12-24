// The way of a bus: a line without turning back for a stop across the road, stops in their order, and times that do not jump.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { computeEtas, paceOf, steady } from '../src/eta.js';
import { snapNear, pointsOf } from '../src/geo.js';

const N = 111_195, E = N * Math.cos((23.9 * Math.PI) / 180); // metres of a degree
/** A place so many metres north and east of the start. */
const at = (north, east = 0) => ({ lat: 23.9 + north / N, lng: 90.4 + east / E });
const pair = (north, east) => { const p = at(north, east); return [p.lat, p.lng]; };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'routewell-way-'));
let road = [pair(0), pair(4000)], router, asked = [];
// Valhalla's way to write a line
const encode = (points) => {
  let out = '', a = 0, b = 0;
  const put = (n) => { let v = n < 0 ? ~(n << 1) : n << 1; while (v >= 32) { out += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } out += String.fromCharCode(v + 63); };
  for (const [x, y] of points) { const i = Math.round(x * 1e6), j = Math.round(y * 1e6); put(i - a); put(j - b); a = i; b = j; }
  return out;
};
let T, db, throughStops;
before(async () => {
  router = http.createServer((req, res) => { asked.push(req.url); if (!road) return res.end('{}'); return res.end(JSON.stringify({ trip: { summary: { length: 0.42, time: 336 }, legs: [{ shape: encode(road) }] } })); }).listen(3175);
  delete process.env.DATABASE_URL;
  Object.assign(process.env, { DB_FILE: path.join(tmp, 't.sqlite'), ROAD_URL: 'http://localhost:3175/', ROAD_FILE: path.join(tmp, 'roads.json') });
  db = await import('../src/db.js');
  await db.run("INSERT INTO organizations (id, name, join_code, base_name, base_lat, base_lng, created_at) VALUES (1, 'Way', 'WAY123', 'Base', 1, 1, 0)");
  T = await import('../src/tracking.js');
  ({ throughStops } = await import('../src/roads.js'));
});
after(() => { router.close(); router.closeAllConnections(); setTimeout(() => { fs.rmSync(tmp, { recursive: true, force: true }); process.exit(); }, 200); });

// ---------- the line ----------
/** A divided road from south to north: a stop on the far side (east) is reached only by going round, 3 km each way. */
const divided = (list) => list.slice(1).map((b, i) => { const a = list[i], far = (p) => p.lng > at(0, 20).lng; const c = [[a.lat, a.lng]]; if (far(a) || far(b)) c.push(pair(3000), pair(3000, 25)); return [...c, [b.lat, b.lng]]; });
test('a stop across a divided road does not send the bus round for it', async () => {
  const stops = [at(0), at(500), at(1000, 30), at(1500)], calls = [];
  const line = await throughStops(stops, async (list) => { calls.push(list.length); return divided(list); });
  assert.deepEqual(calls, [4, 2]);
  assert.ok(line.every(([lat]) => lat <= at(1500).lat), 'it never drives past the end');
});
test('a long way that is the only one stays: a stop behind a bridge; and dragged points always count', async () => {
  const over = (list) => list.slice(1).map((b, i) => [[list[i].lat, list[i].lng], pair(5000), [b.lat, b.lng]]); // everything goes over the bridge in the north
  const stops = [at(0), at(200, 400), at(0, 800)], calls = [];
  const line = await throughStops(stops, async (list) => { calls.push(list.length); return over(list); });
  assert.deepEqual(calls, [3, 2], 'tried once without it');
  assert.ok(line.some(([lat, lng]) => Math.abs(lat - stops[1].lat) < 1e-9 && Math.abs(lng - stops[1].lng) < 1e-9));
  const seen = [];
  await throughStops([at(0), { ...at(500, 30), through: true }, at(1000)], async (list) => { seen.push(list.length); return divided(list); });
  assert.deepEqual(seen, [3]);
});

// ---------- where it is on the line ----------
test('a road there and back: the bus is taken in the order in which it drives', () => {
  const line = pointsOf([pair(0), pair(2000), pair(2000, 10), pair(0, 10)]); // back on the other side, 10 m beside it
  const along = (north, from) => Math.round(snapNear(at(north, 5), line, from, 1500, 100).alongMeters);
  assert.equal(along(1000, 900), 1000);
  assert.ok(Math.abs(along(1000, 2900) - 3010) < 2, String(along(1000, 2900)));
  assert.equal(along(990, 1000), 990, 'a little back is no second pass');
});

// ---------- times ----------
const three = [{ id: 1, name: 'A', ...at(0), seq: 1 }, { id: 2, name: 'B', ...at(1000), seq: 2 }, { id: 3, name: 'C', ...at(4000), seq: 3 }];
test('times follow little by little, in the order of the stops, and an estimate that cannot be is left out', () => {
  const eta = (b, c, m = 3500) => ({ offRoute: false, etas: [{ stopId: 2, meters: 500, seconds: b }, { stopId: 3, meters: m, seconds: c }] });
  const pos = (s) => ({ ...at(500), ts: s * 1000 });
  let r = steady(eta(300, 600), pos(0), three, null);
  assert.deepEqual([...r.times.values()], [300_000, 600_000], 'the first is taken as it is');
  r = steady(eta(300, 1800), pos(3), three, r);
  assert.ok(r.times.get(3) > 610_000 && r.times.get(3) < 800_000, `one jump moves it a little: ${r.times.get(3)}`);
  const good = r.times.get(3);
  r = steady(eta(300, 6000, 20_000), pos(6), three, r);
  assert.equal(r.times.get(3), good, '20 km to a place 3.5 km away: the last good one stays');
  for (let s = 9; s < 400; s += 3) r = steady(eta(300, 6000, 20_000), pos(s), three, r);
  assert.ok(r.times.get(3) > 5_000_000, 'after some minutes it is believed: there is a bridge');
  const off = steady({ offRoute: true, etas: [{ stopId: 3, meters: 1, seconds: null }] }, pos(400), three, r);
  assert.equal(off.times.size, 0);
  assert.ok(Math.abs(steady(eta(300, 6000, 20_000), pos(403), three, off).times.get(3) - r.times.get(3)) < 200_000, 'back on the road it goes on');
});
test('a bus that crawls out of its stop is not late for the end of the route', () => {
  const slow = computeEtas(at(0), three, [{ speed: 1.5 }], new Map(), [pair(0), pair(4000)], { pace: paceOf(0, 0, 8), wait: 0 });
  assert.ok(slow.etas.at(-1).seconds < 700, String(slow.etas.at(-1).seconds));
});

// ---------- the whole thing ----------
const START = Date.now() - 3_600_000;
let n = 0;
/** A trip on the road above with stops at these metres; `east` of the third: its pin is beside another road. */
async function drive({ metres = [0, 500, 1000, 1500, 4000], east = 0 } = {}) {
  const id = ++n, stops = metres.map((m, i) => ({ id: -(id * 100 + i), name: `S${i}`, ...at(m, i === 2 ? east : 0), seq: i + 1, via: [], at: START + (m / 5) * 1000 }));
  await db.run("INSERT INTO users (id, name, email, role, org_id) VALUES (?, 'D', ?, 'driver', 1)", id, `d${id}@way.test`);
  await db.run('INSERT INTO buses (id, org_id, name, plate, driver_id) VALUES (?, 1, ?, ?, ?)', id, `B${id}`, `P${id}`, id);
  await db.run("INSERT INTO dispatches (id, org_id, bus_id, driver_id, direction, created_at, start_at, expected_end, plan) VALUES (?, 1, ?, ?, 'incoming', ?, ?, ?, ?)", id, id, id, START - 1000, START, stops.at(-1).at, JSON.stringify({ stops }));
  await T.reload();
  const { roadPath, waypoints } = await import('../src/roads.js');
  await roadPath(waypoints(T.roadOfTrip(id)));
  const go = (m, s, e = 0) => { const v = T.ingest(id, { ...at(m, e), speed: 8 }, START + s * 1000); return { ...v, next: v.etas[0]?.name, been: v.passed.map((x) => stops.findIndex((p) => p.id === x)) }; };
  return { id, stops, go };
}
test('a stop that no position came near is passed once the bus is beyond it; the next one is the next in order', async () => {
  const { id, stops, go } = await drive({ east: 90 }); // the third pin is 90 m from the road
  go(0, 0); go(100, 20);
  let v = go(520, 100); assert.deepEqual([v.next, v.been], ['S2', [0, 1]]);
  v = go(1020, 180); assert.equal(v.next, 'S2', 'beside it: not yet');
  v = go(1100, 190); assert.deepEqual([v.next, v.been], ['S3', [0, 1, 2]]);
  v = go(4000 - 500, 600); // no signal for a while
  assert.deepEqual([v.next, v.been], ['S4', [0, 1, 2, 3]]);
  await new Promise((r) => setTimeout(r, 100));
  const log = await db.all('SELECT seq, ts, delay_sec FROM stop_log WHERE bus_id = ? ORDER BY seq', id);
  assert.deepEqual(log.map((x) => x.seq), [1, 2, 3, 4]);
  assert.equal(log[2].delay_sec, null, 'when exactly it was there is not known');
  assert.ok(log[3].ts > START + 190_000 && log[3].ts < START + 600_000, 'about when it drove by');
  assert.equal(T.closeTrip(id, 'driver', START + 700_000).trip, null);
  assert.equal(stops.length, 5);
});
test('a driver who comes to the start from further on has passed nothing', async () => {
  const { go } = await drive();
  for (const [m, s] of [[1400, 0], [1000, 60], [520, 120], [200, 150]]) go(m, s, 70);
  let v = go(0, 200); assert.equal(v.next, 'S0');
  v = go(100, 240); assert.deepEqual([v.next, v.been.includes(4)], ['S1', false]);
  v = go(300, 270); assert.equal(v.next, 'S1');
});
test('the driver leaves out the next stop: it is over, also after a restart, and never the last one', async () => {
  const { id, stops, go } = await drive(), { sync } = await import('../src/sync.js');
  go(0, 0); go(100, 20);
  const say = (i, ts) => sync(id, [{ k: 'skip', trip: id, ts, value: stops[i].id }], Date.now());
  const { views: [v] } = await say(1, START + 30_000);
  assert.deepEqual([v.etas[0].name, v.passed.length], ['S2', 2]);
  await say(1, START + 30_000); // sent twice
  assert.equal(T.skipStop(id, stops[4].id), null);
  assert.equal(T.skipStop(id, stops[1].id), null, 'it is behind already');
  assert.equal(go(520, 100).next, 'S2');
  await T.reopen(await db.get('SELECT * FROM dispatches WHERE id = ?', id));
  assert.equal(T.snapshot(1).find((b) => b.busId === id).etas[0].name, 'S2');
});

// ---------- the way of a rider ----------
test('the real way is asked for once in five minutes, and again after it could not be found', async () => {
  const { walkWay } = await import('../src/roads.js'), from = at(0, 40), to = at(100), now = 1e12;
  const before = asked.length, way = await walkWay(from, to, now);
  assert.deepEqual([way.meters, way.seconds, way.path.length > 1], [420, 336, true]);
  await walkWay({ lat: from.lat + 0.00001, lng: from.lng }, to, now + 200_000);
  assert.equal(asked.length, before + 1, 'a metre further is the same place');
  await walkWay(from, to, now + 301_000); assert.equal(asked.length, before + 2);
  const kept = road; road = null;
  assert.equal(await walkWay(at(0, 90), to, now), null);
  road = kept; assert.ok(await walkWay(at(0, 90), to, now));
});
