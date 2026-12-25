// Schedules, vendors, fuel, costs and papers that end. And that a vendor sees its own things only.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { io } from 'socket.io-client';
import Database from 'better-sqlite3';

const PORT = 3183, BASE = `http://localhost:${PORT}`, DAY = 86_400_000, MIN = 60_000;
let tmp, proc, db;
const T = {}, U = {}, S = {}, bus = {}, V = {};
async function call(method, p, token, body) {
  const res = await fetch(`${BASE}/api${p}`, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
}
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[0]} ${a[1]}: ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const no = async (status, ...a) => { const r = await call(...a); assert.equal(r.status, status, `${a[0]} ${a[1]}: ${JSON.stringify(r.data)}`); return r.data; };
const login = async (email) => (await call('POST', '/auth/login', null, { email, password: 'password123' })).data.token;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, fn) => { for (let i = 0; i < 60; i++) { const x = await fn(); if (x) return x; await wait(50); } assert.fail(`never: ${what}`); };
const person = async (key, role, extra = {}) => {
  U[key] = (await ok('POST', '/admin/users', T.boss, { name: `${key} person`, email: `${key}@demo.test`, password: 'password123', role, ...extra })).id;
  T[key] = await login(`${key}@demo.test`);
};
const at = (ms) => { const d = new Date(Date.now() + ms); return { date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, time: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }; };
const planning = (token = T.boss) => ok('GET', '/admin/planning', token);
const runOf = async (plan) => (await planning()).runs.find((r) => r.planId === plan);
const plan = async (more = {}, token = T.boss) => (await ok('POST', '/admin/plans', token, { name: 'Morning', route_id: S.route, days: '0123456', departure: at(10 * MIN).time, ...more })).id;

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'routewell-fleet-'));
  const env = { ...process.env, DB_FILE: path.join(tmp, 't.sqlite'), FILES_DIR: path.join(tmp, 'files'), PORT: String(PORT), JWT_SECRET: 'test-secret', ROAD_URL: '', PLAN_TICK_MS: '150' };
  for (const k of ['DATABASE_URL', 'SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'S3_ENDPOINT']) delete env[k];
  execFileSync('node', ['src/seed.js'], { env, stdio: 'ignore' });
  proc = spawn('node', ['src/index.js'], { env, stdio: 'ignore' });
  let up = false;
  for (let i = 0; i < 50 && !up; i++) { try { up = (await fetch(`${BASE}/readyz`)).ok; } catch { /* retry */ } if (!up) await wait(100); }
  assert.ok(up, 'server did not start');
  db = new Database(env.DB_FILE);
  T.boss = await login('admin@demo.test');
  T.rider = await login('rider@demo.test');
  for (const [key, name] of [['north', 'North'], ['south', 'South']]) S[key] = (await ok('POST', '/admin/branches', T.boss, { name, code: key.toUpperCase() })).id;
  const way = { depot: { name: 'Depot', lat: 23.93, lng: 90.38 }, stops: [{ name: 'Mid', lat: 23.9, lng: 90.35 }] };
  S.route = (await ok('POST', '/admin/routes', T.boss, { name: 'North line', branch_id: S.north, ...way })).id;
  S.southRoute = (await ok('POST', '/admin/routes', T.boss, { name: 'South line', branch_id: S.south, ...way })).id;
  for (const [key, branch] of [['one', S.north], ['two', S.north], ['rent', S.north], ['far', S.south]]) bus[key] = (await ok('POST', '/admin/buses', T.boss, { name: `Bus ${key}`, plate: `P-${key}`, branch_id: branch })).id;
  for (const k of ['driver1', 'driver2', 'driver3']) await person(k, 'driver', { branch_id: S.north });
  await person('desk', 'admin', { access: { level: 'dispatcher', branch_ids: [S.north] } });
  await person('chief', 'admin', { access: { level: 'branch', branch_ids: [S.north] } });
  T.owner = await login('owner@demo.test');
  await ok('POST', '/super/orgs', T.owner, { name: 'Other', base: { name: 'B', lat: 22.36, lng: 91.78 }, max_buses: 2, admin: { name: 'Other admin', email: 'admin@o.test', password: 'password123' } });
  T.other = await login('admin@o.test');
});
after(() => { db?.close(); proc?.kill(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('a schedule makes its trip by itself, for the time it leaves', async () => {
  const id = await plan({ bus_id: bus.one, driver_id: U.driver1 });
  const run = await until('started', async () => { const r = await runOf(id); return r?.state === 'started' && r; });
  const trip = (await ok('GET', '/board', T.boss)).trips.find((t) => t.id === run.tripId);
  assert.equal(trip.startAt, run.startAt);
  assert.ok(trip.startAt > Date.now(), 'it leaves later');
  assert.equal(trip.driverName, 'driver1 person');
  await wait(400);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM dispatches WHERE bus_id = ?').get(bus.one).n, 1, 'started once');
  await ok('POST', `/admin/trips/${run.tripId}/end`, T.boss);
  await wait(400);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM dispatches WHERE bus_id = ?').get(bus.one).n, 1, 'and not again after it ended');
  await ok('DELETE', `/admin/plans/${id}`, T.boss);
});

test('hours ahead: planned, but the bus stays free; without a driver it waits until somebody chooses one', async () => {
  const later = await plan({ departure: at(3 * 60 * MIN).time, bus_id: bus.one, driver_id: U.driver1 });
  assert.equal((await runOf(later)).state, 'waiting');
  assert.equal((await ok('GET', '/buses', T.boss)).find((b) => b.busId === bus.one).trip, null);
  await ok('DELETE', `/admin/plans/${later}`, T.boss);

  const id = await plan({ bus_id: bus.one });
  const open = await until('asks for a driver', async () => { const r = await runOf(id); return r?.note && r; });
  assert.deepEqual([open.state, open.note], ['waiting', 'Choose a driver']);
  await ok('PATCH', `/admin/runs/${open.id}`, T.desk, { driver_id: U.driver2 });
  const run = await until('started', async () => { const r = await runOf(id); return r.state === 'started' && r; });
  await no(409, 'PATCH', `/admin/runs/${run.id}`, T.desk, { driver_id: U.driver1 });
  await ok('POST', `/admin/trips/${run.tripId}/end`, T.boss);
  await ok('DELETE', `/admin/plans/${id}`, T.boss);
});

test('not on other days, on holidays, when paused or skipped; and too late is missed', async () => {
  const soon = at(5 * 60 * MIN), today = new Date(`${soon.date}T12:00:00`).getDay();
  const other = await plan({ departure: soon.time, days: '0123456'.replace(String(today), '') });
  assert.equal(await runOf(other), undefined);
  assert.ok((await planning()).plans.find((p) => p.id === other).next > Date.now() + 12 * 60 * MIN);

  const id = await plan({ departure: soon.time });
  assert.ok(await runOf(id));
  const { id: holiday } = await ok('POST', '/admin/holidays', T.chief, { date: soon.date, name: 'Strike' });
  assert.equal(await runOf(id), undefined, 'a holiday takes the run away');
  const works = await plan({ departure: soon.time, skip_holidays: false });
  assert.ok(await runOf(works));
  await ok('DELETE', `/admin/holidays/${holiday}`, T.chief);
  assert.ok(await runOf(id), 'and gives it back');
  await ok('PATCH', `/admin/plans/${id}`, T.desk, { status: 'paused' });
  assert.equal(await runOf(id), undefined);
  await ok('PATCH', `/admin/plans/${id}`, T.desk, { status: 'active' });
  await ok('PATCH', `/admin/runs/${(await runOf(id)).id}`, T.desk, { state: 'skipped' });
  await wait(400);
  assert.equal((await runOf(id)).state, 'skipped');
  const late = (await runOf(works)).id;
  db.prepare('UPDATE planned_runs SET start_at = ? WHERE id = ?').run(Date.now() - 61 * MIN, late);
  await until('missed', async () => (await runOf(works)).state === 'missed');
  for (const p of [other, id, works]) await ok('DELETE', `/admin/plans/${p}`, T.boss);
});

test('schedules stay inside their customer and branch', async () => {
  const id = await plan({ departure: at(5 * 60 * MIN).time });
  assert.equal((await planning(T.other)).plans.length, 0);
  await no(404, 'PATCH', `/admin/plans/${id}`, T.other, { name: 'x' });
  await no(404, 'DELETE', `/admin/plans/${id}`, T.other);
  await no(400, 'POST', '/admin/plans', T.other, { name: 'x', route_id: S.route, days: '1', departure: '08:00' });
  await no(400, 'POST', '/admin/plans', T.desk, { name: 'x', route_id: S.southRoute, days: '1', departure: '08:00' });
  await no(400, 'PATCH', `/admin/plans/${id}`, T.desk, { bus_id: bus.far });
  await no(403, 'GET', '/admin/planning', T.rider);
  await no(403, 'POST', '/admin/shifts', T.desk, { name: 'Day', starts: '08:00' });
  const far = (await ok('POST', '/admin/shifts', T.boss, { name: 'Day', starts: '08:00', branch_id: S.south })).id;
  assert.equal((await planning(T.chief)).shifts.length, 0);
  await no(404, 'DELETE', `/admin/shifts/${far}`, T.chief);
  await ok('DELETE', `/admin/plans/${id}`, T.boss);
});

test('blocked vehicles and drivers whose time is over do not drive', async () => {
  const body = { route_id: S.route, bus_id: bus.two, driver_id: U.driver3 };
  await ok('PATCH', `/admin/buses/${bus.two}`, T.chief, { blocked: true });
  await no(409, 'POST', '/admin/trips', T.boss, body);
  await ok('PATCH', `/admin/buses/${bus.two}`, T.chief, { blocked: false });
  await ok('PATCH', `/admin/users/${U.driver3}`, T.chief, { driver_type: 'temporary', access_until: Date.now() + 600 });
  await ok('GET', '/buses', T.driver3);
  await wait(700);
  assert.equal((await no(403, 'GET', '/buses', T.driver3)).code, 'ended');
  await no(409, 'POST', '/admin/trips', T.boss, body);
  await ok('PATCH', `/admin/users/${U.driver3}`, T.chief, { access_until: Date.now() + 5 * DAY });
  await ok('GET', '/buses', T.driver3);
});

test('a vendor sees and changes only its own', async () => {
  V.id = (await ok('POST', '/admin/vendors', T.boss, { name: 'Rahman Travels', target: 95, penalty: 600, rate: 1500 })).id;
  const rival = (await ok('POST', '/admin/vendors', T.boss, { name: 'Rival' })).id;
  await no(409, 'POST', '/admin/vendors', T.boss, { name: 'Rival' });
  await no(403, 'POST', '/admin/vendors', T.chief, { name: 'Mine' });
  await no(400, 'PATCH', `/admin/buses/${bus.rent}`, T.boss, { vendor_id: 999 });
  await ok('PATCH', `/admin/buses/${bus.rent}`, T.boss, { vendor_id: V.id });
  await no(400, 'POST', '/admin/users', T.boss, { name: 'No vendor', email: 'nv@demo.test', password: 'password123', role: 'admin', access: { level: 'vendor' } });
  await person('vendor', 'admin', { access: { level: 'vendor', vendor_id: V.id, track_all: true } });
  await person('rival', 'admin', { access: { level: 'vendor', vendor_id: rival } });
  await ok('POST', '/admin/notices', T.boss, { text: 'Only for our own people' });

  // Nothing of the office.
  assert.deepEqual((await ok('GET', '/me', T.vendor)).can, []);
  for (const p of ['/admin/users', '/admin/fleet', '/admin/planning', '/admin/vendors', '/admin/branches', '/admin/types', '/admin/parcels', '/admin/team', '/admin/compliance', '/admin/billing', '/admin/org', '/admin/figures', '/admin/trips/recent', '/admin/reports/vendors', '/admin/reports/cost', '/admin/reports/fuel']) await no(403, 'GET', p, T.vendor);
  for (const p of ['/buses', '/routes', '/depots', '/history?date=2026-12-01', '/files?kind=bus', '/files?kind=person_paper']) assert.deepEqual(await ok('GET', p, T.vendor), [], p);
  const board = await ok('GET', '/board', T.vendor);
  assert.deepEqual([board.trips, board.notices], [[], []]);
  await no(403, 'GET', '/vendor', T.boss);
  await no(403, 'GET', '/vendor', T.driver1);

  // Its own page, and nobody else's.
  const mine = await ok('GET', '/vendor', T.vendor);
  assert.deepEqual(mine.buses.map((b) => b.id), [bus.rent]);
  assert.deepEqual((await ok('GET', '/vendor', T.rival)).buses, []);
  const { id: driver } = await ok('POST', '/vendor/drivers', T.vendor, { name: 'Shamim', phone: '01711111111', email: 'shamim@demo.test', password: 'password123' });
  await no(400, 'PUT', `/vendor/buses/${bus.rent}/driver`, T.vendor, { driver_id: driver }); // the office has not let him in
  await ok('PATCH', `/admin/users/${driver}`, T.desk, { status: 'active' });
  const waits = await plan({ bus_id: bus.rent, departure: at(3 * 60 * MIN).time });
  await ok('PUT', `/vendor/buses/${bus.rent}/driver`, T.vendor, { driver_id: driver });
  assert.equal((await runOf(waits)).driverId, driver, 'the planned run gets the driver of the vendor');
  await no(400, 'PUT', `/vendor/buses/${bus.rent}/driver`, T.vendor, { driver_id: U.driver1 });
  await no(404, 'PUT', `/vendor/buses/${bus.one}/driver`, T.vendor, { driver_id: driver });
  await no(404, 'PUT', `/vendor/buses/${bus.rent}/driver`, T.rival, { driver_id: null });
  await no(409, 'DELETE', `/admin/vendors/${V.id}`, T.boss);
  await no(404, 'PATCH', `/admin/vendors/${V.id}`, T.other, { rate: 1 });
  await ok('DELETE', `/admin/plans/${waits}`, T.boss);

  // Live messages: silence.
  const heard = [], s = io(BASE, { auth: { token: T.vendor }, transports: ['websocket'], reconnection: false });
  s.onAny((e, d) => heard.push([e, d]));
  await new Promise((r, x) => { s.on('connect', r); s.on('connect_error', x); });
  const { id: trip } = await ok('POST', '/admin/trips', T.boss, { route_id: S.route, bus_id: bus.one, driver_id: U.driver1 });
  await ok('POST', `/admin/trips/${trip}/end`, T.boss);
  await wait(200);
  s.close();
  assert.ok(heard.filter(([e]) => e === 'buses:snapshot').every(([, d]) => d.length === 0) && !heard.some(([e]) => e === 'bus:update'), JSON.stringify(heard));
  // A vendor who becomes something else keeps nothing of it.
  await ok('PATCH', `/admin/users/${U.rival}`, T.boss, { role: 'rider' });
  assert.equal(db.prepare('SELECT vendor_id FROM users WHERE id = ?').get(U.rival).vendor_id, null);
});

/** A trip of the past, straight into the database: `late` seconds at the last stop. */
let seq = 0;
function drove(busId, km, late, routeId = S.route) {
  const org = db.prepare('SELECT org_id FROM buses WHERE id = ?').get(busId).org_id, t = Math.max(new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime() + 1000, Date.now() - 3 * 3_600_000) + (seq += 1000);
  const id = db.prepare("INSERT INTO dispatches (org_id,branch_id,route_id,bus_id,driver_id,created_at,start_at,expected_end,ended_at,end_reason,km,walk_on) VALUES (?,?,?,?,?,?,?,?,?,'arrived',?,10)").run(org, S.north, routeId, busId, U.driver1, t, t, t + 500, t + 900, km).lastInsertRowid;
  db.prepare("INSERT INTO trip_log (org_id,branch_id,bus_id,started,last_seen,ended,bus_name,plate) VALUES (?,?,?,?,?,?,'b','p')").run(org, S.north, busId, t + 1, t + 900, t + 900);
  if (late != null) db.prepare("INSERT INTO stop_log (org_id,bus_id,started,stop_name,seq,ts,delay_sec) VALUES (?,?,?,'End',3,?,?)").run(org, busId, t + 1, t + 900, late);
  return { id, t };
}

test('the score, the penalty and the bill of a vendor', async () => {
  for (const late of [0, 60, 100, 600]) drove(bus.rent, 10, late);
  const { t } = drove(bus.rent, 10, null); // not measured, but driven
  db.prepare("INSERT INTO trip_events (org_id,trip_id,bus_id,driver_id,phone_ts,ts,type,value) SELECT org_id,id,bus_id,driver_id,1,?,'status','broken' FROM dispatches WHERE bus_id = ? LIMIT 1").run(t, bus.rent);
  const v = (await ok('GET', '/admin/reports/vendors', T.chief)).vendors.find((x) => x.id === V.id);
  assert.deepEqual([v.trips, v.measured, v.percent, v.broken, v.delaySec], [5, 4, 75, 1, 190]);
  assert.deepEqual([v.penalty, v.bill], [20 * 600, 0]);
  await ok('PATCH', `/admin/vendors/${V.id}`, T.boss, { target: 70 });
  const own = (await ok('GET', '/vendor', T.vendor)).vendor;
  assert.deepEqual([own.penalty, own.bill], [0, 7500]);
  await no(404, 'GET', `/admin/reports/vendors?branch=${S.south}`, T.chief);
  await no(403, 'GET', '/admin/reports/vendors', T.desk);
});

test('fuel and costs: shared by distance, checked, and only inside the branch', async () => {
  drove(bus.two, 30, 0); drove(bus.two, 10, 0);
  await ok('PATCH', `/admin/buses/${bus.two}`, T.chief, { km_per_l: 4 });
  await ok('POST', '/admin/fuel', T.chief, { bus_id: bus.two, litres: 14, cost: 1600 });
  const { id: toll } = await ok('POST', '/admin/costs', T.chief, { bus_id: bus.two, kind: 'toll', amount: 400 });
  await ok('PUT', `/admin/routes/${S.route}/bill`, T.chief, { bill: 1650 });
  const fuel = await ok('GET', '/admin/reports/fuel?days=7', T.chief), two = fuel.buses.find((b) => b.id === bus.two);
  assert.deepEqual([two.km, two.litres, two.expected, two.check], [40, 14, 10, 'review']);
  assert.ok(!fuel.buses.some((b) => b.id === bus.far));
  const cost = await ok('GET', '/admin/reports/cost', T.chief);
  assert.deepEqual(cost.kinds, { fuel: 1600, toll: 400, rent: 7500 });
  assert.equal(cost.total, 9500);
  assert.deepEqual([cost.routes[0].name, cost.routes[0].cost, cost.routes[0].bill], ['North line', 9500, 1650]);
  await no(400, 'POST', '/admin/fuel', T.chief, { bus_id: bus.far, litres: 5, cost: 500 });
  await no(400, 'POST', '/admin/costs', T.other, { bus_id: bus.two, kind: 'toll', amount: 1 });
  await no(404, 'DELETE', `/admin/costs/${toll}`, T.other);
  await no(403, 'POST', '/admin/fuel', T.desk, { bus_id: bus.two, litres: 5, cost: 500 });
  await no(404, 'PUT', `/admin/routes/${S.southRoute}/bill`, T.chief, { bill: 1 });
  await ok('DELETE', `/admin/costs/${toll}`, T.chief);
  // A driver writes down fuel for the bus he has now.
  await no(409, 'POST', '/driver/fuel', T.driver3, { litres: 20, cost: 2000 });
  const { id: trip } = await ok('POST', '/admin/trips', T.boss, { route_id: S.route, bus_id: bus.two, driver_id: U.driver2 });
  await ok('POST', '/driver/fuel', T.driver2, { litres: 20, cost: 2000, odometer: 45000 });
  assert.equal((await ok('GET', '/admin/reports/fuel', T.boss)).logs[0].by, 'driver2 person');
  await ok('POST', `/admin/trips/${trip}/end`, T.boss);
});

test('costs are split by distance, or equally when one is not known', async () => {
  // The module needs a database to load, so it is asked in a process of its own.
  const out = execFileSync('node', ['--input-type=module', '-e', `const { share, fuelCheck } = await import('./src/fleet.js');
    const t = (id, km, bus_id = 1) => ({ id, km, bus_id, vendor_id: null });
    const f = (a, b) => [...share(a, b).cost.values()];
    console.log('OUT' + JSON.stringify([f([t(1, 30), t(2, 10)], [{ bus_id: 1, kind: 'fuel', amount: 400 }]), f([t(1, 30), t(2, 0)], [{ bus_id: 1, kind: 'fuel', amount: 400 }]), share([t(1, 5)], [{ bus_id: 9, kind: 'toll', amount: 70 }]).loose, f([t(1, 30), t(2, 10)], [{ bus_id: 1, trip_id: 2, kind: 'toll', amount: 80 }, { bus_id: 1, trip_id: 2, kind: 'fuel', amount: 400 }]), fuelCheck({ km: 100, litres: 10, kmPerL: null }).check, fuelCheck({ km: 100, litres: 26, kmPerL: 4 }).check]));
    process.exit(0)`], { env: { ...process.env, DATABASE_URL: '', SUPABASE_URL: '', DB_FILE: path.join(tmp, 'pure.sqlite'), JWT_SECRET: 'x' } }).toString();
  assert.deepEqual(JSON.parse(out.split('OUT')[1]), [[300, 100], [200, 200], 70, [300, 180], 'unset', 'ok']);
});

test('a driver writes down fuel, tolls and traffic cases with a picture; the office sees them, nobody else does', async () => {
  const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(500, 7)]);
  const raw = async (method, p, token, body) => { const r = await fetch(`${BASE}/api${p}`, { method, headers: { authorization: `Bearer ${token}`, ...(body && { 'content-type': 'image/jpeg' }) }, body }); return { status: r.status, bytes: Buffer.from(await r.arrayBuffer()) }; };
  const pictures = () => db.prepare("SELECT COUNT(*) AS n FROM files WHERE kind = 'cost'").get().n;
  await person('payer', 'driver', { branch_id: S.north });
  await no(403, 'POST', '/driver/costs', T.payer, { kind: 'toll', amount: 50 }); // the company does not work with costs
  await ok('PATCH', '/admin/org', T.boss, { costs: true });
  await no(409, 'POST', '/driver/costs', T.payer, { kind: 'toll', amount: 50 }); // no vehicle yet
  const van = (await ok('POST', '/admin/buses', T.boss, { name: 'Bus paid', plate: 'P-paid', branch_id: S.north })).id;
  const { id: trip } = await ok('POST', '/admin/trips', T.boss, { route_id: S.route, bus_id: van, driver_id: U.payer });

  const toll = await ok('POST', '/driver/costs', T.payer, { kind: 'toll', amount: 50 });
  assert.equal((await ok('POST', '/driver/costs', T.payer, { kind: 'toll', amount: 50 })).key, toll.key, 'sent twice on a bad connection is one toll');
  await wait(5);
  const fine = await ok('POST', '/driver/costs', T.payer, { kind: 'case', amount: 2000, note: 'Wrong side, Mohakhali' });
  await wait(5);
  const fuel = await ok('POST', '/driver/costs', T.payer, { kind: 'fuel', amount: 1500, litres: 12.5, odometer: 45100 });
  const slip = await ok('POST', '/driver/costs', T.payer, { kind: 'other', amount: 5 });
  await no(400, 'POST', '/driver/costs', T.payer, { kind: 'fuel', amount: 1500 }); // how many litres?
  await no(400, 'POST', '/driver/costs', T.payer, { kind: 'allowance', amount: 1500 }); // the office pays that
  await no(400, 'POST', '/driver/costs', T.payer, { kind: 'toll', amount: 0 });
  await no(403, 'POST', '/driver/costs', T.rider, { kind: 'toll', amount: 50 });
  await no(404, 'DELETE', `/driver/costs/${slip.key}`, T.driver1);
  await ok('DELETE', `/driver/costs/${slip.key}`, T.payer);

  assert.equal((await raw('POST', `/driver/costs/${fine.key}/photo`, T.payer, Buffer.from('no picture'))).status, 400);
  assert.equal((await raw('POST', `/driver/costs/${fine.key}/photo`, T.driver1, JPEG)).status, 404);
  assert.equal((await raw('POST', `/driver/costs/${fine.key}/photo`, T.payer, JPEG)).status, 201);
  assert.equal((await raw('POST', `/driver/costs/${fine.key}/photo`, T.payer, JPEG)).status, 201);
  assert.equal(pictures(), 1, 'a better picture takes the place of the first');
  assert.equal((await raw('POST', `/driver/costs/${fuel.key}/photo`, T.payer, JPEG)).status, 201);
  assert.deepEqual((await ok('GET', '/driver/costs', T.payer)).map((c) => [c.kind, c.amount, c.photo]), [['fuel', 1500, true], ['case', 2000, true], ['toll', 50, false]]);
  assert.deepEqual(await ok('GET', '/driver/costs', T.driver1), []);

  const cost = await ok('GET', '/admin/reports/cost', T.chief), row = cost.costs.find((c) => c.kind === 'case');
  assert.deepEqual([row.amount, row.note, row.by, row.bus, cost.kinds.case], [2000, 'Wrong side, Mohakhali', 'payer person', 'Bus paid', 2000]);
  const seen = await raw('GET', `/files/${row.file}`, T.chief);
  assert.deepEqual([seen.status, seen.bytes.equals(JPEG)], [200, true]);
  assert.equal((await raw('GET', `/files/${row.file}`, T.payer)).status, 200, 'and the driver who took it');
  for (const who of ['driver1', 'desk', 'rider', 'other']) assert.equal((await raw('GET', `/files/${row.file}`, T[who])).status, 404, who);
  await no(404, 'DELETE', `/files/${row.file}`, T.driver1);
  assert.ok((await ok('GET', '/admin/reports/fuel', T.chief)).logs.find((l) => l.bus === 'Bus paid').file);
  const log = async (who) => (await ok('GET', `/history?date=${at(0).date}`, T[who])).find((t) => t.trip_id === trip);
  assert.deepEqual((await log('chief')).spent, { total: 3550, fuel: 1500, toll: 50, case: 2000 });
  assert.equal((await log('payer')).spent.total, 3550);
  assert.equal((await log('desk')).spent, null, 'a dispatcher has no business with money');
  const bill = await ok('GET', `/admin/trips/${trip}/bill`, T.chief);
  assert.deepEqual([bill.total, bill.bus, bill.driver, bill.lines.map((l) => [l.kind, l.amount, l.litres, l.by])], [3550, 'Bus paid', 'payer person', [['toll', 50, null, 'payer person'], ['case', 2000, null, 'payer person'], ['fuel', 1500, 12.5, 'payer person']]]);
  assert.equal(bill.lines[1].file, row.file);
  await no(404, 'GET', `/admin/trips/${trip}/bill`, T.desk); // a dispatcher has no business with money
  await no(403, 'GET', `/admin/trips/${trip}/bill`, T.payer);
  assert.ok((await ok('GET', '/admin/activity', T.boss)).some((a) => a.text.includes('traffic case')));

  await ok('DELETE', `/admin/costs/${row.id}`, T.chief);
  assert.equal(pictures(), 1, 'its picture goes with it');
  await ok('PATCH', '/admin/org', T.boss, { costs: false });
  assert.equal((await log('chief')).spent, null);
  await ok('POST', `/admin/trips/${trip}/end`, T.boss);
});

test('what ends: newest paper of a name, services and access', async () => {
  const send = async (kind, owner, title, days) => { const r = await fetch(`${BASE}/api/files/${kind}/${owner}?title=${encodeURIComponent(title)}&until=${Date.now() + days * DAY}`, { method: 'POST', headers: { authorization: `Bearer ${T.chief}`, 'content-type': 'application/pdf' }, body: '%PDF-1.4 x' }); assert.equal(r.status, 201); };
  await send('bus_paper', bus.one, 'Fitness certificate', -3);
  await send('bus_paper', bus.two, 'Fitness certificate', -3);
  await send('bus_paper', bus.two, 'fitness certificate', 300);
  await send('person_paper', U.driver1, 'Driving licence', 5);
  await ok('PATCH', `/admin/buses/${bus.two}`, T.chief, { service_due: Date.now() + 2 * DAY });
  const list = await ok('GET', '/admin/compliance', T.chief);
  assert.deepEqual(list.map((x) => [x.kind, x.name]), [['bus', 'Bus one'], ['service', 'Bus two'], ['access', 'driver3 person'], ['person', 'driver1 person'], ['bus', 'Bus two']]);
  assert.equal((await ok('GET', '/admin/compliance', T.other)).length, 0);
  await no(403, 'GET', '/admin/compliance', T.desk);
});

test('which shift a bus is for, and how late it will be', async () => {
  const { rowsFor, startOfShift } = await import('../../web/src/shift.js');
  const MIN = 60_000, now = new Date(2026, 5, 1, 7, 30).getTime(), shifts = [{ id: 1, name: 'Day', starts: '08:00' }, { id: 2, name: 'Late', starts: '14:00' }];
  const start = startOfShift(shifts[0], now), trip = (id, end, more) => ({ id, busId: id, direction: 'incoming', type: 'passenger', startAt: now - 20 * MIN, stops: [{ at: end }], ...more });
  const trips = [
    trip(1, start - 10 * MIN), trip(2, start - 10 * MIN), trip(3, start - 5 * MIN, { endedAt: now, endReason: 'arrived' }), trip(4, start - 5 * MIN, { endedAt: now, endReason: 'driver' }),
    trip(5, start - 10 * MIN), trip(6, start - 10 * MIN, { direction: 'outgoing' }), trip(7, start - 200 * MIN), trip(8, start - 10 * MIN, { type: 'parcel' }), trip(9, start - 5 * MIN),
  ];
  const buses = { 1: { online: true, trip: { id: 1 }, etas: [{ seconds: 60 }, { seconds: 39 * 60 }] }, 2: { online: true, trip: { id: 2 }, etas: [{ seconds: 1200 }] }, 5: { status: 'broken', online: true, trip: { id: 5 } }, 9: { waiting: true, trip: { id: 9 } } };
  const rows = Object.fromEntries(rowsFor(shifts[0], shifts, trips, (id) => buses[id], now).map((r) => [r.trip.id, r.late]));
  assert.deepEqual(rows, { 1: 9, 2: 0, 3: 0, 4: null, 5: null, 9: 15 }); // 9 should have left 20 minutes ago
  assert.deepEqual(rowsFor(shifts[1], shifts, trips, (id) => buses[id], now), []);
});

test('the bill of a trip: what is written later goes to the trip that was chosen, and the office can add to it', async () => {
  await ok('PATCH', '/admin/org', T.boss, { costs: true });
  await person('biller', 'driver', { branch_id: S.north, phone: '01700000001' });
  const van = (await ok('POST', '/admin/buses', T.boss, { name: 'Bus billed', plate: 'P-billed', branch_id: S.north })).id;
  const drive = async () => (await ok('POST', '/admin/trips', T.boss, { route_id: S.route, bus_id: van, driver_id: U.biller })).id;
  const bills = async () => (await ok('GET', '/driver/bills', T.biller)).trips.map((t) => [t.id, t.total, !!t.endedAt]);
  const first = await drive();
  await ok('POST', '/driver/costs', T.biller, { kind: 'toll', amount: 40, once: 'first-toll-1' });
  await ok('POST', `/admin/trips/${first}/end`, T.boss);
  const second = await drive();
  assert.deepEqual(await bills(), [[second, 0, false], [first, 40, true]], 'the trip of now comes first');

  // Two bridges with the same toll are two entries; the same one sent twice is one.
  const again = { kind: 'toll', amount: 40, trip: first }, a = await ok('POST', '/driver/costs', T.biller, { ...again, once: 'second-toll' }), b = await ok('POST', '/driver/costs', T.biller, { ...again, once: 'third-toll-3' });
  assert.notEqual(a.key, b.key);
  assert.equal((await ok('POST', '/driver/costs', T.biller, { ...again, once: 'third-toll-3' })).key, b.key);
  await ok('POST', '/driver/costs', T.biller, { kind: 'case', amount: 500, trip: second, note: 'No parking', once: 'one-case-1' });
  await ok('POST', '/driver/costs', T.biller, { kind: 'other', amount: 15, trip: null, once: 'no-trip-01' });
  assert.deepEqual(await bills(), [[second, 500, false], [first, 120, true]]);
  const mine = await ok('GET', '/driver/bills', T.biller);
  assert.deepEqual([mine.loose.map((x) => x.amount), mine.vehicle, mine.trips[1].lines.every((l) => l.mine)], [[15], true, true]);

  // What the office gives or paid is on the same bill, on the day of the trip. The driver sees it and cannot take it away.
  const at = db.prepare('SELECT ended_at FROM dispatches WHERE id = ?').get(first).ended_at;
  const { id } = await ok('POST', '/admin/costs', T.chief, { bus_id: van, trip_id: first, kind: 'allowance', amount: 300 });
  await ok('POST', '/admin/fuel', T.chief, { bus_id: van, trip_id: first, litres: 10, cost: 1100 });
  assert.equal(db.prepare('SELECT at FROM trip_costs WHERE id = ?').get(id).at, at);
  assert.equal((await ok('GET', `/admin/trips/${first}/bill`, T.chief)).total, 1520);
  await ok('PATCH', '/admin/org', T.other, { costs: true });
  await no(404, 'GET', `/admin/trips/${first}/bill`, T.other); // of another company
  await ok('PATCH', '/admin/org', T.other, { costs: false });
  assert.deepEqual((await ok('GET', '/driver/bills', T.biller)).trips[1].lines.map((l) => [l.kind, l.mine]), [['toll', true], ['toll', true], ['toll', true], ['allowance', false], ['fuel', false]]);
  await no(404, 'DELETE', `/driver/costs/cost-${id}`, T.biller);
  await no(400, 'POST', '/admin/costs', T.chief, { bus_id: bus.two, trip_id: first, kind: 'toll', amount: 5 }); // another bus
  await no(400, 'POST', '/admin/fuel', T.other, { bus_id: van, trip_id: first, litres: 5, cost: 500 });

  // Not the trip of somebody else, and not one of long ago.
  await no(409, 'POST', '/driver/costs', T.driver1, { kind: 'toll', amount: 5, trip: first });
  // A trip of yesterday still gets what was forgotten, from the driver's own list of trips; their own line can be changed, with its time.
  db.prepare('UPDATE dispatches SET ended_at = ended_at - ?, start_at = start_at - ? WHERE id = ?').run(26 * 3_600_000, 26 * 3_600_000, first);
  const late = (await ok('POST', '/driver/costs', T.biller, { kind: 'toll', amount: 5, trip: first })).key;
  await no(400, 'PATCH', `/driver/costs/${late}`, T.biller, { amount: 0 });
  await ok('PATCH', `/driver/costs/${late}`, T.biller, { amount: 7, note: 'bridge' });
  const old = await ok('GET', `/driver/trips/${first}/bill`, T.biller), line = old.lines.find((l) => l.key === late);
  assert.deepEqual([line.amount, line.note, line.mine, typeof line.changedAt, old.open, old.total], [7, 'bridge', true, 'number', true, 1527]);
  await no(404, 'GET', `/driver/trips/${first}/bill`, T.driver1); // not their trip
  await ok('DELETE', `/driver/costs/${late}`, T.biller);
  // A week later it is the office's.
  db.prepare('UPDATE dispatches SET ended_at = ended_at - ?, start_at = start_at - ? WHERE id = ?').run(7 * 86_400_000, 7 * 86_400_000, first);
  await no(409, 'POST', '/driver/costs', T.biller, { kind: 'toll', amount: 5, trip: first });
  assert.deepEqual((await bills()).map(([t]) => t), [second]);
  assert.equal((await ok('GET', `/admin/trips/${first}/bill`, T.chief)).total, 1520, 'the office still has it');

  // A driver's fixed number is written once and then stays; the number for trips changes as often as they like.
  await no(400, 'PATCH', '/me/profile', T.biller, { phone: 'call me' });
  db.prepare('UPDATE users SET phone = NULL WHERE id = ?').run(U.biller);
  await ok('PATCH', '/me/profile', T.biller, { phone: '+880 1711-000 222' });
  await no(409, 'PATCH', '/me/profile', T.biller, { phone: '01999 000 111' });
  await no(409, 'PATCH', `/admin/users/${U.biller}`, T.chief, { phone: '01999 000 111' });
  await ok('PATCH', '/me/profile', T.biller, { tripPhone: '01999 000 111' });
  assert.equal((await ok('GET', '/me/profile', T.biller)).tripPhone, '01999 000 111');
  await ok('PATCH', '/me/profile', T.biller, { tripPhone: '' });
  db.prepare("INSERT INTO files (org_id,kind,user_id,name,type,size,title,until_at,created_at) VALUES ((SELECT org_id FROM users WHERE id = ?),'person_paper',?,'bill-test-licence','image/jpeg',1,'Driving licence',?,1)").run(U.biller, U.biller, at);
  const me = await ok('GET', '/me/profile', T.biller);
  assert.deepEqual([me.phone, me.vehicle.name, me.driverType, me.papers.map((p) => p.title), me.branch != null], ['+880 1711-000 222', 'Bus billed', 'permanent', ['Driving licence'], true]);
  assert.equal(typeof me.month.trips, 'number');
  const rider = await ok('GET', '/me/profile', T.rider);
  assert.deepEqual([rider.month, rider.papers, rider.vehicle], [undefined, undefined, undefined]);
  await ok('POST', `/admin/trips/${second}/end`, T.boss);
  await ok('PATCH', '/admin/org', T.boss, { costs: false });
  await no(403, 'GET', '/driver/bills', T.biller);
  await no(403, 'GET', `/admin/trips/${second}/bill`, T.boss);
});
