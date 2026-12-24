// A route is open to all riders or private: then for chosen ones and for who has its link. And a rider hears live only of what they look at.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { io } from 'socket.io-client';
import Database from 'better-sqlite3';

const PORT = 3220, BASE = `http://localhost:${PORT}`, T = {}, S = {}, open = [];
let tmp, proc, env;
const call = async (method, p, token, body) => { const r = await fetch(`${BASE}/api${p}`, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) }); return { status: r.status, data: await r.json().catch(() => null) }; };
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[0]} ${a[1]}: ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const no = async (status, ...a) => assert.equal((await call(...a)).status, status, `${a[0]} ${a[1]}`);
const login = async (email) => (await call('POST', '/auth/login', null, { email, password: 'password123' })).data.token;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, fn, ms = 5000) => { const end = Date.now() + ms; for (;;) { const x = await fn(); if (x) return x; if (Date.now() > end) assert.fail(`never: ${what}`); await wait(40); } };
/** As the app does it. `buses`: what stands on its map. */
const listen = (token, view) => new Promise((resolve, reject) => {
  const s = io(BASE, { auth: { token, batch: 1, ...(view && { view }) }, transports: ['websocket'], reconnection: false, forceNew: true }), me = { s, buses: new Map(), moves: [], others: 0 };
  open.push(s);
  s.on('buses:snapshot', (list, other) => { me.buses = new Map(list.map((b) => [b.busId, b])); if (other) me.others++; });
  s.on('bus:updates', (list) => { for (const b of list) { me.buses.set(b.busId, b); me.moves.push(b); } });
  me.sees = () => [...me.buses.keys()].sort((a, b) => a - b);
  me.news = new Set();
  s.on('config:now', (v) => me.news.add(v)); s.on('config:changed', (v) => me.news.add(v));
  s.on('connect', () => resolve(me));
  s.on('connect_error', reject);
});
const start = async () => {
  proc = spawn('node', ['src/index.js'], { env, stdio: ['ignore', 'ignore', 'inherit'] });
  await until('server', () => fetch(`${BASE}/readyz`).then((r) => r.ok, () => false), 10_000);
};
before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'routewell-routes-seen-'));
  env = { ...process.env, DB_FILE: path.join(tmp, 't.sqlite'), FILES_DIR: path.join(tmp, 'files'), PORT: String(PORT), JWT_SECRET: 'test-secret', ROAD_URL: '' };
  for (const k of ['DATABASE_URL', 'SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'S3_ENDPOINT']) delete env[k];
  execFileSync('node', ['src/seed.js'], { env, stdio: 'ignore' });
  await start();
  const db = new Database(env.DB_FILE);
  db.prepare('UPDATE organizations SET max_buses = 20').run();
  db.close();
  T.boss = await login('admin@demo.test');
  for (const [key, role] of [['ann', 'rider'], ['bob', 'rider'], ['cat', 'rider'], ['driver1', 'driver'], ['driver2', 'driver']]) {
    S[key] = (await ok('POST', '/admin/users', T.boss, { name: `${key} person`, email: `${key}8@demo.test`, password: 'password123', role })).id;
    T[key] = await login(`${key}8@demo.test`);
  }
  const at = (n) => [{ name: `Depot ${n}`, lat: 23.7 + n / 50, lng: 90.4 }, { name: `Middle ${n}`, lat: 23.75 + n / 50, lng: 90.35 }];
  for (const n of [1, 2]) {
    S[`route${n}`] = (await ok('POST', '/admin/routes', T.boss, { name: `R${n}`, color: '#112233', depot: at(n)[0], stops: [at(n)[1]] })).id;
    S[`bus${n}`] = (await ok('POST', '/admin/buses', T.boss, { name: `V${n}`, plate: `V-${n}` })).id;
    S[`trip${n}`] = (await ok('POST', '/admin/trips', T.boss, { route_id: S[`route${n}`], driver_id: S[`driver${n}`], bus_id: S[`bus${n}`], type: 'passenger' })).id;
  }
});
after(() => { for (const s of open) s.close(); proc?.kill(); fs.rmSync(tmp, { recursive: true, force: true }); });

const rule = async (n, more) => { const p = `/admin/sight/route/${S[`route${n}`]}`, had = await ok('GET', p, T.boss); return ok('PUT', p, T.boss, { others: had.others, hideNew: had.hideNew, show: had.people.filter((x) => x.says === 'show').map((x) => x.id), hide: had.people.filter((x) => x.says === 'hide').map((x) => x.id), knew: had.people.map((x) => x.id), ...more }); };
const sees = async (who, n) => (await ok('GET', '/routes', T[who])).some((r) => r.id === S[`route${n}`]);
const link = async (n, on = true) => (await ok('PUT', `/admin/sight/route/${S[`route${n}`]}/link`, T.boss, { on })).link;
const drive = async (n, step) => { const d = S[`socket${n}`] ??= (await listen(T[`driver${n}`])).s; await wait(950); return new Promise((r) => { d.emit('driver:location', { lat: 23.7 + n / 50 + step * 1e-4, lng: 90.4, accuracy: 5, speed: 9, ts: Date.now() }, r); }); };

test('live only for the routes that are looked at; an older app hears of all', async () => {
  const [ann, old] = await Promise.all([listen(T.ann, { routes: [S.route1], trips: [] }), listen(T.bob)]);
  await until('the first news', () => ann.buses.size && old.buses.has(S.bus2));
  assert.deepEqual(ann.sees(), [S.bus1]);
  for (const step of [0, 1]) { await drive(1, step); await drive(2, step); }
  await until('its own bus moves', () => ann.moves.some((b) => b.busId === S.bus1 && b.lat));
  await until('the older app hears of both', () => [S.bus1, S.bus2].every((id) => old.moves.some((b) => b.busId === id && b.lat)));
  await wait(4500);
  assert.deepEqual([...new Set(ann.moves.map((b) => b.busId))], [S.bus1]);

  ann.s.emit('view', { routes: [S.route2] });
  await until('the other route', () => ann.others === 1);
  assert.deepEqual(ann.sees(), [S.bus2]);
  ann.moves = [];
  await drive(1, 3); await drive(2, 3);
  await until('that one moves', () => ann.moves.some((b) => b.busId === S.bus2));
  assert.equal(ann.moves.some((b) => b.busId === S.bus1), false);

  ann.s.emit('view', { routes: [], trips: [S.trip1] });
  await until('one trip', () => ann.others === 2);
  assert.deepEqual(ann.sees(), [S.bus1]);
  for (const nothing of [{}, { routes: 'x', trips: [-1, 'a', null] }]) { ann.s.emit('view', nothing); await until('nothing', () => ann.buses.size === 0); }
  assert.ok((await call('GET', '/routes', T.ann)).status === 200, 'the server is well');
});

test('tapping through the routes: the last one counts', async () => {
  const ann = await listen(T.ann, { routes: [] });
  for (const n of [1, 2, 1, 2]) ann.s.emit('view', { routes: [S[`route${n}`]] });
  await until('the last', () => ann.sees().join() === String(S.bus2));
  await wait(500);
  assert.deepEqual(ann.sees(), [S.bus2]);
  assert.ok(ann.others <= 2, `${ann.others} snapshots`);
});

test('a vehicle that leaves the route is told once more, so that it does not stand there for good', async () => {
  const ann = await listen(T.ann, { trips: [S.trip2] });
  await until('it is there', () => ann.buses.get(S.bus2)?.trip?.id === S.trip2);
  await ok('POST', `/admin/trips/${S.trip2}/end`, T.boss);
  await until('it is gone', () => !ann.buses.get(S.bus2)?.trip);
  S.trip2 = (await ok('POST', '/admin/trips', T.boss, { route_id: S.route2, driver_id: S.driver2, bus_id: S.bus2, type: 'passenger' })).id;
});

test('private: chosen riders, and who opens the link, at once and for good', async () => {
  assert.equal((await ok('GET', '/admin/sight/routes', T.boss)).find((r) => r.id === S.route2).others, 'all');
  await rule(2, { others: 'none', show: [S.ann] });
  assert.deepEqual([await sees('ann', 2), await sees('bob', 2)], [true, false]);
  const code = await link(2);
  assert.match(code, /^[A-Z2-9]{8}$/);
  assert.equal((await ok('GET', `/admin/sight/route/${S.route2}`, T.boss)).link, code);
  const row = (await ok('GET', '/admin/sight/routes', T.boss)).find((r) => r.id === S.route2);
  assert.deepEqual([row.others, row.chosen, row.link], ['none', 1, true]);
  assert.equal(JSON.stringify(await ok('GET', '/routes', T.ann)).includes(code), false, 'the link is not in what riders load');

  const bob = await listen(T.bob, { routes: [S.route2] });
  await wait(300);
  assert.deepEqual(bob.sees(), [], 'looking at it does not open it');
  assert.equal(bob.news.size, 1);
  assert.deepEqual((await ok('POST', '/join', T.bob, { code: code.toLowerCase() })).route, { id: S.route2, name: 'R2' });
  await until('live without a new start', () => bob.buses.has(S.bus2));
  await until('told to load the routes again', () => bob.news.size === 2);
  const later = await listen(T.bob);
  await until('also a phone that connects later', () => later.news.size === 1 && !later.news.has([...bob.news][0]));
  assert.equal(await sees('bob', 2), true);
  assert.equal(await sees('cat', 2), false);

  // The rule survives a restart, and a new link stops the old one without throwing anybody out.
  proc.kill(); await wait(300); await start();
  assert.equal(await sees('bob', 2), true);
  const next = await link(2);
  assert.notEqual(next, code);
  await no(409, 'POST', '/join', T.cat, { code });
  await link(2, false);
  await no(409, 'POST', '/join', T.cat, { code: next });
  assert.deepEqual([await sees('bob', 2), await sees('cat', 2)], [true, false]);
});

test('the office can take somebody off who has the link', async () => {
  const code = await link(2);
  await rule(2, { show: [S.ann], hide: [S.bob] });
  await no(403, 'POST', '/join', T.bob, { code });
  assert.equal(await sees('bob', 2), false);
});

test('many open the link in the same moment, also while the office saves the page', async () => {
  const code = await link(2), ids = [], tokens = [];
  for (let i = 0; i < 12; i++) { ids.push((await ok('POST', '/admin/users', T.boss, { name: `Many ${i}`, email: `many${i}@demo.test`, password: 'password123', role: 'rider' })).id); tokens.push(await login(`many${i}@demo.test`)); }
  const p = `/admin/sight/route/${S.route2}`, page = await ok('GET', p, T.boss);
  await Promise.all(tokens.map((token) => ok('POST', '/join', token, { code })));
  await ok('PUT', p, T.boss, { others: 'none', hideNew: false, show: [S.ann], hide: [], knew: page.people.map((x) => x.id) });
  const now = (await ok('GET', p, T.boss)).people.filter((x) => x.says === 'show').map((x) => x.id);
  for (const id of [S.ann, ...ids]) assert.ok(now.includes(id), `${id} is on it`);
  assert.equal(now.includes(S.bob), false);
});

test('the link lets no stranger into the organization: the office does, and then the route is theirs', async () => {
  const code = await link(2);
  const { token, user } = await ok('POST', '/auth/register', null, { name: 'A stranger', email: 'stranger@x.test', password: 'password123' });
  T.stranger = token;
  assert.equal((await ok('POST', '/join', token, { code })).route.id, S.route2);
  await no(403, 'GET', '/routes', token);
  const asks = (await ok('GET', '/admin/users', T.boss)).find((u) => u.id === user.id);
  assert.equal(asks.status, 'pending');
  await ok('PATCH', `/admin/users/${user.id}`, T.boss, { status: 'active' });
  assert.equal(await sees('stranger', 2), true);
});

test('only for the office, and only for its own routes', async () => {
  const p = `/admin/sight/route/${S.route1}/link`;
  await no(403, 'PUT', p, T.ann, { on: true });
  await no(403, 'GET', '/admin/sight/routes', T.ann);
  await no(400, 'PUT', p, T.boss, {});
  await no(404, 'PUT', '/admin/sight/route/999999/link', T.boss, { on: true });
  await ok('PUT', `/admin/routes/${S.route1}/rules`, T.boss, { kinds: ['parcel'] });
  await no(404, 'PUT', p, T.boss, { on: true });
  assert.equal((await ok('GET', '/admin/sight/routes', T.boss)).some((r) => r.id === S.route1), false);
  await ok('PUT', `/admin/routes/${S.route1}/rules`, T.boss, { kinds: null });
});
