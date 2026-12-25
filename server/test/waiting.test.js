// "I am waiting here": at a stop of a route, at a stop of a trip that has no route, and on the road between two stops.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { io } from 'socket.io-client';
import Database from 'better-sqlite3';

const PORT = 3247, BASE = `http://localhost:${PORT}`, T = {}, S = {}, open = [];
let tmp, proc;
const call = async (method, p, token, body) => { const r = await fetch(`${BASE}/api${p}`, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) }); return { status: r.status, data: await r.json().catch(() => null) }; };
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[0]} ${a[1]}: ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const no = async (status, ...a) => assert.equal((await call(...a)).status, status, `${a[0]} ${a[1]}`);
const login = async (email) => (await call('POST', '/auth/login', null, { email, password: 'password123' })).data.token;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, fn, ms = 4000) => { const end = Date.now() + ms; for (;;) { const x = await fn(); if (x) return x; if (Date.now() > end) assert.fail(`never: ${what}`); await wait(50); } };
const listen = (token) => new Promise((resolve, reject) => {
  const s = io(BASE, { auth: { token }, transports: ['websocket'], reconnection: false, forceNew: true }), heard = [];
  open.push(s);
  s.onAny((e, d, reply) => { heard.push([e, d]); if (typeof reply === 'function') reply(); });
  s.on('connect', () => resolve({ s, of: (e) => heard.filter(([x]) => x === e).map(([, d]) => d) }));
  s.on('connect_error', reject);
});
const drive = (l, lat) => new Promise((r) => { l.s.emit('driver:location', { lat, lng: 90.4, accuracy: 5, speed: 10, ts: Date.now() }, r); }).then(() => wait(960));
const STOPS = [['qw', 23.90], ['f', 23.88], ['jhk', 23.86]];
const trip = async (n) => { const at = Date.now(); return ok('POST', '/admin/trips', T.boss, { route_id: null, driver_id: S[`driver${n}`], bus_id: S[`bus${n}`], type: 'passenger', stops: STOPS.map(([name, lat], i) => ({ name, lat, lng: 90.4, at: at + i * 600_000 })) }); };
const boardTrip = async (id, token = T.rider1) => (await ok('GET', '/board', token)).trips.find((t) => t.id === id);

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'routewell-waiting-'));
  const env = { ...process.env, DB_FILE: path.join(tmp, 't.sqlite'), FILES_DIR: path.join(tmp, 'files'), PORT: String(PORT), JWT_SECRET: 'test-secret', ROAD_URL: '' };
  for (const k of ['DATABASE_URL', 'SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'S3_ENDPOINT']) delete env[k];
  execFileSync('node', ['src/seed.js'], { env, stdio: 'ignore' });
  proc = spawn('node', ['src/index.js'], { env, stdio: ['ignore', 'ignore', 'inherit'] });
  await until('server', () => fetch(`${BASE}/readyz`).then((r) => r.ok, () => false), 10_000);
  const db = new Database(env.DB_FILE);
  db.prepare('UPDATE organizations SET max_buses = 20').run();
  db.close();
  T.boss = await login('admin@demo.test'); T.owner = await login('owner@demo.test');
  for (const [key, role] of [['rider1', 'rider'], ['rider2', 'rider'], ['driver1', 'driver'], ['driver2', 'driver']]) {
    S[key] = (await ok('POST', '/admin/users', T.boss, { name: `${key} person`, email: `${key}8@demo.test`, password: 'password123', role })).id;
    T[key] = await login(`${key}8@demo.test`);
  }
  for (const n of [1, 2]) { S[`bus${n}`] = (await ok('POST', '/admin/buses', T.boss, { name: `W${n}`, plate: `W-${n}` })).id; S[`trip${n}`] = (await trip(n)).id; }
  await ok('POST', '/super/orgs', T.owner, { name: 'Other', base: { name: 'B', lat: 22.36, lng: 91.78 }, max_buses: 2, admin: { name: 'Other admin', email: 'admin@w.test', password: 'password123' } });
  T.other = await login('admin@w.test');
});
after(() => { for (const s of open) s.close(); proc?.kill(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('at a stop of a trip without a route: it is counted there and at no stop of another trip', async () => {
  const [one, two] = [await boardTrip(S.trip1), await boardTrip(S.trip2)], stop = one.stops[1];
  assert.equal(stop.name, 'f');
  assert.ok(!two.stops.some((s) => one.stops.some((o) => o.id === s.id)), 'no number twice');
  assert.ok(one.stops.every((s) => Number.isSafeInteger(s.id)));
  const driver = await listen(T.driver1);
  await ok('POST', '/waiting', T.rider1, { stopId: stop.id });
  await until('the driver hears it', () => driver.of('waiting').at(-1)?.[stop.id] === 1);
  assert.deepEqual(await ok('GET', '/waiting', T.rider1), { stopId: stop.id, tripId: S.trip1, spot: null });
  const [spot] = driver.of('spots').at(-1);
  assert.deepEqual([spot.stopId, spot.tripId, spot.lat, spot.n], [stop.id, S.trip1, 23.88, 1]);
  assert.deepEqual((await ok('GET', `/waiting/people?spot=${spot.id}`, T.driver1)).map((p) => p.name), ['rider1 person']);
  await ok('POST', '/waiting', T.rider1, { stopId: null });
  assert.equal((await ok('GET', '/waiting', T.rider1)).stopId, null);
  await no(404, 'POST', '/waiting', T.rider1, { stopId: -7 });
  await no(400, 'POST', '/waiting', T.rider1, {});
  await no(404, 'POST', '/waiting', T.rider1, { stopId: (await ok('GET', '/routes', T.rider1))[0].stops[0].id }); // a stop of a route, but no trip comes there
});

test('between two stops: the driver and the office see the place, and the names when they ask; riders do not', async () => {
  const driver = await listen(T.driver1), rider = await listen(T.rider2), spot = { lat: 23.89, lng: 90.4001 };
  await no(409, 'POST', '/waiting', T.rider1, { spot: { lat: 23.89, lng: 90.45 }, tripId: S.trip1 });
  await no(404, 'POST', '/waiting', T.rider1, { spot, tripId: 99_999 });
  await no(404, 'POST', '/waiting', T.rider1, { spot });
  await ok('POST', '/waiting', T.rider1, { spot, tripId: S.trip1 });
  await ok('POST', '/waiting', T.rider2, { spot: { lat: 23.8901, lng: 90.4 }, tripId: S.trip1 });
  const [seen] = await until('both together', () => driver.of('spots').at(-1)?.[0]?.n === 2 && driver.of('spots').at(-1));
  assert.deepEqual([seen.lat, seen.lng, seen.tripId, seen.n], [spot.lat, spot.lng, S.trip1, 2]);
  assert.ok(!JSON.stringify(seen).includes('person'), 'names only when asked for');
  assert.deepEqual((await ok('GET', `/waiting/people?spot=${seen.id}`, T.driver1)).map((p) => p.name), ['rider1 person', 'rider2 person']);
  assert.equal((await ok('GET', `/waiting/people?spot=${seen.id}`, T.boss)).length, 2);
  assert.deepEqual(await ok('GET', `/waiting/people?spot=${seen.id}`, T.other), []);
  await no(403, 'GET', `/waiting/people?spot=${seen.id}`, T.rider1);
  assert.ok(rider.of('spots').every((l) => !l.length));
  const late = await listen(T.boss);
  await until('who opens the page later sees them too', () => late.of('spots').at(-1)?.[0]?.n === 2);
});

test('a bus of another trip takes nobody off; their own bus does, once it has driven on, and the rider hears it', async () => {
  const mine = await listen(T.driver1), other = await listen(T.driver2), rider = await listen(T.rider1);
  for (const lat of [23.90, 23.89, 23.888]) await drive(other, lat);
  assert.ok((await ok('GET', '/waiting', T.rider1)).spot, 'not that one');
  await drive(mine, 23.9); await drive(mine, 23.89);
  assert.ok((await ok('GET', '/waiting', T.rider1)).spot, 'it stands there now: they are getting on');
  await drive(mine, 23.888);
  assert.deepEqual(await ok('GET', '/waiting', T.rider1), { stopId: null, tripId: null, spot: null });
  await until('the rider hears it', () => rider.of('waited').length);
  await until('the driver sees nobody any more', () => mine.of('spots').at(-1)?.length === 0);
});

test('somebody at the stop of such a trip is served when the bus comes', async () => {
  const stop = (await boardTrip(S.trip1)).stops[1], mine = await listen(T.driver1);
  await ok('POST', '/waiting', T.rider1, { stopId: stop.id });
  await drive(mine, 23.884); await drive(mine, 23.88);
  assert.equal((await ok('GET', '/waiting', T.rider1)).stopId, null);
});

test('before the bus has left every stop can be chosen, after it only those ahead; and when the trip ends, nobody waits for it any more', async () => {
  const one = await boardTrip(S.trip1), last = one.stops[2], rider = await listen(T.rider2);
  await no(404, 'POST', '/waiting', T.rider1, { stopId: one.stops[0].id });
  // The same between the stops: the bus is at 23.88. The board says which stops it has been through, so that nobody waits for an early one that is gone.
  const gone = await call('POST', '/waiting', T.rider1, { spot: { lat: 23.889, lng: 90.4 }, tripId: S.trip1 }); assert.deepEqual([gone.status, gone.data.code], [409, 'went_by']);
  await ok('POST', '/waiting', T.rider1, { spot: { lat: 23.8809, lng: 90.4 }, tripId: S.trip1 }); // a hundred metres behind it: they may still run
  await until('the board knows it too', async () => (await boardTrip(S.trip1)).passed.includes(one.stops[1].id), 12_000);
  assert.deepEqual((await boardTrip(S.trip1)).passed, one.stops.slice(0, 2).map((s) => s.id));
  await ok('POST', '/waiting', T.rider1, { stopId: last.id });
  await ok('POST', '/waiting', T.rider2, { spot: { lat: 23.87, lng: 90.4 }, tripId: S.trip1 });
  await ok('POST', `/admin/trips/${S.trip1}/end`, T.boss);
  assert.equal((await ok('GET', '/waiting', T.rider1)).stopId, null);
  assert.equal((await ok('GET', '/waiting', T.rider2)).spot, null);
  await until('the rider hears it', () => rider.of('waited').length);
});
