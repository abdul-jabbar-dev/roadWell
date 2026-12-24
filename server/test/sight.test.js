// Who sees what: routes, vehicles and trips for chosen riders, not for new ones, and parcels for nobody but who is chosen.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { io } from 'socket.io-client';
import Database from 'better-sqlite3';

const PORT = 3248, BASE = `http://localhost:${PORT}`, T = {}, S = {}, open = [];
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
before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'routewell-sight-'));
  const env = { ...process.env, DB_FILE: path.join(tmp, 't.sqlite'), FILES_DIR: path.join(tmp, 'files'), PORT: String(PORT), JWT_SECRET: 'test-secret', ROAD_URL: '' };
  for (const k of ['DATABASE_URL', 'SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'S3_ENDPOINT']) delete env[k];
  execFileSync('node', ['src/seed.js'], { env, stdio: 'ignore' });
  proc = spawn('node', ['src/index.js'], { env, stdio: ['ignore', 'ignore', 'inherit'] });
  await until('server', () => fetch(`${BASE}/readyz`).then((r) => r.ok, () => false), 10_000);
  const db = new Database(env.DB_FILE);
  db.prepare('UPDATE organizations SET max_buses = 20').run();
  db.close();
  T.boss = await login('admin@demo.test'); T.owner = await login('owner@demo.test');
  for (const [key, role] of [['ann', 'rider'], ['bob', 'rider'], ['driver1', 'driver'], ['driver2', 'driver']]) {
    S[key] = (await ok('POST', '/admin/users', T.boss, { name: `${key} person`, email: `${key}9@demo.test`, password: 'password123', role })).id;
    T[key] = await login(`${key}9@demo.test`);
  }
  for (const n of [1, 2]) S[`bus${n}`] = (await ok('POST', '/admin/buses', T.boss, { name: `V${n}`, plate: `V-${n}` })).id;
  S.route = (await ok('GET', '/routes', T.boss))[0].id;
  await ok('POST', '/super/orgs', T.owner, { name: 'Other', base: { name: 'B', lat: 22.36, lng: 91.78 }, max_buses: 2, admin: { name: 'Other admin', email: 'admin@w9.test', password: 'password123' } });
  T.other = await login('admin@w9.test');
  S.trip = (await ok('POST', '/admin/trips', T.boss, { route_id: S.route, driver_id: S.driver1, bus_id: S.bus1, type: 'passenger' })).id;
});
after(() => { for (const s of open) s.close(); proc?.kill(); fs.rmSync(tmp, { recursive: true, force: true }); });
const EVERY = { others: 'all', hideNew: false, show: [], hide: [] };
const rule = (kind, id, more) => ok('PUT', `/admin/sight/${kind}/${id}`, T.boss, { ...EVERY, ...more });
/** What this rider finds: the route, the trip on the list, the vehicle on the map. */
const finds = async (who) => {
  const [routes, board, buses] = await Promise.all(['/routes', '/board', '/buses'].map((p) => ok('GET', p, T[who])));
  return [routes.some((r) => r.id === S.route), board.trips.some((t) => t.id === S.trip), buses.some((b) => b.busId === S.bus1)].map(Number).join('');
};

test('without a rule everybody sees it', async () => { assert.equal(await finds('ann'), '111'); assert.equal(await finds('bob'), '111'); });

test('only chosen riders, or all but some: on a route, a vehicle and a trip', async () => {
  await rule('route', S.route, { others: 'none', show: [S.ann] });
  assert.equal(await finds('ann'), '111');
  assert.equal(await finds('bob'), '000');
  await no(404, 'GET', `/trips/${S.trip}/seats`, T.bob);
  await rule('route', S.route, { hide: [S.ann] });
  assert.equal(await finds('ann'), '000');
  assert.equal(await finds('bob'), '111');
  await rule('route', S.route, {});
  await rule('bus', S.bus1, { hide: [S.ann] });
  assert.equal(await finds('ann'), '100');
  await rule('bus', S.bus1, {});
  await rule('trip', S.trip, { others: 'none', show: [S.bob] });
  assert.equal(await finds('ann'), '100');
  assert.equal(await finds('bob'), '111');
  await rule('trip', S.trip, {});
  assert.equal(await finds('ann'), '111');
});

test('hidden from new riders, until the office shows it to one or to all', async () => {
  await rule('route', S.route, { hideNew: true });
  S.new = (await ok('POST', '/admin/users', T.boss, { name: 'New person', email: 'new9@demo.test', password: 'password123', role: 'rider' })).id;
  T.new = await login('new9@demo.test');
  assert.equal(await finds('ann'), '111');
  assert.equal(await finds('new'), '000');
  await rule('route', S.route, { hideNew: true, hide: [] }); // saved again: who was new stays new
  assert.equal(await finds('new'), '000');
  await ok('PUT', `/admin/sight/person/${S.new}`, T.boss, { kind: 'route', ref_id: S.route, says: 'show' });
  assert.equal(await finds('new'), '111');
  assert.deepEqual((await ok('GET', `/admin/sight/person/${S.new}`, T.boss)).things.map((x) => [x.kind, x.id, x.says]), [['route', S.route, 'show']]);
  await ok('PUT', `/admin/sight/person/${S.new}`, T.boss, { kind: 'route', ref_id: S.route, says: null });
  assert.equal(await finds('new'), '000');
  await rule('route', S.route, {});
  assert.equal(await finds('new'), '111');
});

test('open pages change at once, and hear nothing of what is hidden', async () => {
  const [ann, bob, driver] = await Promise.all([listen(T.ann), listen(T.bob), listen(T.driver1)]), last = (l) => l.of('buses:snapshot').at(-1)?.some((b) => b.busId === S.bus1);
  await until('both see it', () => last(ann) && last(bob));
  await rule('trip', S.trip, { hide: [S.bob] });
  await until('it is gone for one', () => last(bob) === false);
  assert.equal(last(ann), true);
  const before = bob.of('bus:update').length, at = (await ok('GET', '/routes', T.boss)).find((r) => r.id === S.route).stops[0];
  for (const n of [0, 1, 2]) { await new Promise((r) => { driver.s.emit('driver:location', { lat: at.lat + n * 1e-4, lng: at.lng, accuracy: 5, speed: 10, ts: Date.now() }, r); }); await wait(960); }
  await until('the other hears it move', () => ann.of('bus:update').some((b) => b.busId === S.bus1));
  assert.equal(bob.of('bus:update').slice(before).filter((b) => b.busId === S.bus1).length, 0);
  await rule('trip', S.trip, {});
  await until('it is back', () => last(bob) === true);
});

test('parcels: no rider sees them, a chosen one gets the way and the times and nothing else', async () => {
  const type = (await ok('POST', '/admin/types', T.boss, { name: 'Van', category: 'parcel', load_kg: 500 })).id;
  assert.equal((await ok('GET', '/buses', T.ann)).some((b) => b.busId === S.bus2), true);
  await ok('PATCH', `/admin/buses/${S.bus2}`, T.boss, { type_id: type });
  assert.equal((await ok('GET', '/buses', T.ann)).some((b) => b.busId === S.bus2), false, 'nor a van that stands still');
  S.van = (await ok('POST', '/admin/trips', T.boss, { route_id: S.route, driver_id: S.driver2, bus_id: S.bus2, type: 'parcel' })).id;
  const deliveries = (who) => ok('GET', '/deliveries', T[who]);
  const list = async (who) => (await ok('GET', '/board', T[who])).trips.some((t) => t.id === S.van);
  assert.equal(await list('ann'), false);
  assert.deepEqual(await deliveries('ann'), []);
  await no(404, 'GET', `/deliveries/${S.van}`, T.ann);
  await rule('route', S.route, { others: 'none', show: [S.ann, S.bob] }); // a route for people: its parcels stay hidden
  assert.deepEqual(await deliveries('ann'), []);
  await rule('route', S.route, {});
  await ok('PUT', `/admin/sight/person/${S.ann}`, T.boss, { kind: 'trip', ref_id: S.van, says: 'show' });
  assert.deepEqual((await deliveries('ann')).map((d) => d.id), [S.van]);
  assert.equal(await list('ann'), false, 'not among the buses');
  const one = await ok('GET', `/deliveries/${S.van}`, T.ann);
  assert.ok(one.stops.length >= 2 && Array.isArray(one.points) && Array.isArray(one.parcels));
  await no(404, 'GET', `/trips/${S.van}/seats`, T.ann);
  assert.deepEqual(await deliveries('bob'), []);
  await no(404, 'GET', `/deliveries/${S.trip}`, T.ann);
  assert.ok((await ok('GET', `/admin/sight/person/${S.bob}`, T.boss)).trips.some((t) => t.id === S.van));
});

test('a route only for parcels is not in the timetable, and shown to a chosen rider with all its trips', async () => {
  await ok('PUT', `/admin/routes/${S.route}/rules`, T.boss, { kinds: ['parcel'] });
  assert.equal((await finds('bob'))[0], '0');
  assert.equal((await ok('GET', `/admin/sight/route/${S.route}`, T.boss)).goods, true);
  await rule('route', S.route, { show: [S.bob] });
  assert.equal((await finds('bob'))[0], '0');
  assert.deepEqual((await ok('GET', '/deliveries', T.bob)).map((d) => d.id), [S.van]);
  await ok('PUT', `/admin/routes/${S.route}/rules`, T.boss, { kinds: null });
  await rule('route', S.route, {});
});

test('only the office of this organization', async () => {
  for (const who of ['ann', 'driver1']) await no(403, 'GET', `/admin/sight/route/${S.route}`, T[who]);
  await no(404, 'GET', `/admin/sight/route/${S.route}`, T.other);
  await no(404, 'PUT', `/admin/sight/route/${S.route}`, T.other, EVERY);
  await no(404, 'GET', '/admin/sight/nothing/1', T.boss);
  await no(404, 'PUT', `/admin/sight/person/${S.driver1}`, T.boss, { kind: 'route', ref_id: S.route, says: 'hide' });
  await rule('route', S.route, { hide: [S.driver1, 999999] });
  assert.deepEqual((await ok('GET', `/admin/sight/route/${S.route}`, T.boss)).people, []);
  await rule('route', S.route, {});
});
