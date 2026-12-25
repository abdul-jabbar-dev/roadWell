// The promise of the whole product: a customer never sees or changes anything of another customer.
// A new route in the API needs a line here.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { io } from 'socket.io-client';

const PORT = 3198, BASE = `http://localhost:${PORT}`;
let tmp, proc;
const T = {};   // tokens
const A = {}, B = {}; // what each customer owns

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'routewell-tenants-'));
  const env = { ...process.env, DB_FILE: path.join(tmp, 't.sqlite'), PORT: String(PORT), JWT_SECRET: 'test-secret', ROAD_URL: '' };
  delete env.DATABASE_URL; delete env.SUPABASE_URL;
  execFileSync('node', ['src/seed.js'], { env, stdio: 'ignore' });
  proc = spawn('node', ['src/index.js'], { env, stdio: 'ignore' });
  let up = false;
  for (let i = 0; i < 50 && !up; i++) {
    try { up = (await fetch(`${BASE}/readyz`)).ok; } catch { /* retry */ }
    if (!up) await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(up, 'server did not start');

  // A is the seeded customer. B is made the way we would make a real one.
  T.owner = await login('owner@demo.test');
  T.adminA = await login('admin@demo.test');
  T.driverA = await login('driver@demo.test');
  T.riderA = await login('rider@demo.test');
  const made = await call('POST', '/super/orgs', T.owner, { name: 'School B', base: { name: 'B Base', lat: 22.36, lng: 91.78 }, max_buses: 2, admin: { name: 'Admin B', email: 'admin@b.test', password: 'password123' } });
  assert.equal(made.status, 201, JSON.stringify(made.data));
  B.org = made.data.id; B.code = made.data.joinCode;
  T.adminB = await login('admin@b.test');
  assert.equal((await call('POST', '/admin/users', T.adminB, { name: 'Driver B', email: 'driver@b.test', password: 'password123', role: 'driver', phone: '01700000000' })).status, 201);
  T.driverB = await login('driver@b.test');
  for (const [own, token, plate, lat, lng] of [[A, T.adminA, 'SAME-1', 23.95, 90.31], [B, T.adminB, 'SAME-1', 22.40, 91.78]]) {
    own.route = (await call('POST', '/admin/routes', token, { name: 'Line', depot: { name: 'Depot', lat, lng }, stops: [{ name: 'Mid', lat: lat - 0.02, lng }] })).data.id;
    const bus = await call('POST', '/admin/buses', token, { name: 'Secret bus', plate });
    assert.equal(bus.status, 201, 'two customers may have the same plate text');
    own.bus = bus.data.id;
    own.notice = (await call('POST', '/admin/notices', token, { text: 'inside only' })).data.id;
    own.schedule = (await call('POST', `/admin/routes/${own.route}/schedules`, token, { departure: '08:00' })).data.id;
    own.stop = (await call('GET', '/routes', token)).data.find((r) => r.id === own.route).stops[1].id;
    own.driver = (await call('GET', '/admin/users', token)).data.find((u) => u.role === 'driver').id;
    own.trip = (await call('POST', '/admin/trips', token, { route_id: own.route, bus_id: own.bus, driver_id: own.driver })).data.id;
    assert.ok(own.trip);
  }
});
after(() => { proc?.kill(); fs.rmSync(tmp, { recursive: true, force: true }); });

async function call(method, p, token, body) {
  const res = await fetch(`${BASE}/api${p}`, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
}
const login = async (email) => (await call('POST', '/auth/login', null, { email, password: 'password123' })).data.token;
const listen = (token) => new Promise((resolve, reject) => {
  const heard = [];
  const s = io(BASE, { auth: { token }, transports: ['websocket'], reconnection: false });
  s.onAny((event, data) => heard.push([event, data]));
  s.on('connect', () => resolve({ s, heard }));
  s.on('connect_error', reject);
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('lists show only the own organization', async () => {
  const ids = async (p, token, key = 'id') => (await call('GET', p, token)).data.map((x) => x[key]);
  assert.deepEqual(await ids('/routes', T.adminB), [B.route]);
  assert.deepEqual(await ids('/buses', T.adminB, 'busId'), [B.bus]);
  assert.deepEqual((await call('GET', '/admin/users', T.adminB)).data.map((u) => u.email), ['admin@b.test', 'driver@b.test']);
  assert.deepEqual((await call('GET', '/depots', T.adminB)).data.map((d) => d.lat), [22.40]);
  assert.equal((await call('GET', '/base', T.adminB)).data.name, 'B Base');
  const board = (await call('GET', '/board', T.adminB)).data;
  assert.deepEqual([board.trips.map((t) => t.id), board.notices.map((n) => n.id)], [[B.trip], [B.notice]]);
  for (const p of ['/routes', '/buses']) assert.equal((await ids(p, T.riderA, p === '/buses' ? 'busId' : 'id')).includes(p === '/buses' ? B.bus : B.route), false);
  assert.equal((await call('GET', '/board', T.riderA)).data.trips.some((t) => t.id === B.trip), false);
});

test('an admin cannot change, delete or use anything of another organization', async () => {
  const point = { name: 'x', lat: 1, lng: 1 };
  const tries = [
    ['PUT', `/admin/routes/${B.route}`, { name: 'taken', color: '#000000', depot: point, stops: [] }],
    ['DELETE', `/admin/routes/${B.route}`],
    ['POST', `/admin/routes/${B.route}/stops`, point],
    ['POST', `/admin/routes/${B.route}/schedules`, { departure: '09:00' }],
    ['PUT', `/admin/stops/${B.stop}/via`, { via: [] }],
    ['DELETE', `/admin/stops/${B.stop}`],
    ['DELETE', `/admin/schedules/${B.schedule}`],
    ['PATCH', `/admin/buses/${B.bus}`, { name: 'taken' }],
    ['PATCH', `/admin/buses/${B.bus}`, { status: 'broken' }],
    ['DELETE', `/admin/buses/${B.bus}`],
    ['PUT', `/admin/buses/${B.bus}/active`, { active: false }],
    ['DELETE', `/admin/notices/${B.notice}`],
    ['PATCH', `/admin/users/${B.driver}`, { role: 'admin' }],
    ['DELETE', `/admin/users/${B.driver}`],
    ['POST', `/admin/trips/${B.trip}/end`],
    ['POST', '/admin/plan', { route_id: B.route, direction: 'incoming' }],
    ['POST', '/admin/notices', { text: 'x', route_id: B.route }],
    ['POST', '/admin/trips', { route_id: B.route, bus_id: A.bus, driver_id: A.driver }],
    ['POST', '/admin/trips', { route_id: A.route, bus_id: B.bus, driver_id: A.driver }],
    ['POST', '/admin/trips', { route_id: A.route, bus_id: A.bus, driver_id: B.driver }],
    ['PATCH', `/admin/buses/${A.bus}`, { default_route_id: B.route }],
    ['PATCH', `/admin/buses/${A.bus}`, { default_driver_id: B.driver }],
    ['POST', '/admin/buses', { name: 'x', plate: 'NEW-1', driver_id: B.driver }],
  ];
  const state = async () => JSON.stringify([(await call('GET', '/routes', T.adminB)).data, (await call('GET', '/admin/users', T.adminB)).data, (await call('GET', '/board', T.adminB)).data,
    (await call('GET', '/buses', T.adminB)).data.map((b) => [b.busId, b.name, b.status, b.trip.id])]);
  const was = await state();
  for (const [method, p, body] of tries) {
    const { status, data } = await call(method, p, T.adminA, body);
    assert.ok(status === 404 || status === 400, `${method} ${p} answered ${status}`);
    assert.notEqual(data?.error, 'Invalid input', `${method} ${p}: the test itself must send a valid request`);
  }
  assert.equal(await state(), was, 'B is exactly as before');
  assert.ok(!(await call('GET', '/admin/vehicles', T.adminA)).data.some((b) => b.id === B.bus));
});

test('live positions, waiting riders and riders are heard only inside the organization', async () => {
  const a = await listen(T.riderA), b = await listen(T.adminB);
  await wait(200);
  assert.deepEqual(a.heard.find(([e]) => e === 'buses:snapshot')[1].map((x) => x.busId).includes(B.bus), false);
  a.heard.length = b.heard.length = 0;
  assert.equal((await call('POST', '/driver/location', T.driverB, { lat: 22.40, lng: 91.78, accuracy: 5 })).data.trip, B.trip);
  await call('POST', '/driver/live', T.driverB, { sentAt: Date.now(), fix: { trip: B.trip, lat: 22.399, lng: 91.78, ts: Date.now() } });
  await call('POST', '/driver/status', T.driverB, { status: 'full' });
  await call('POST', '/admin/notices', T.adminB, { text: 'again' });
  await wait(300);
  assert.ok(b.heard.some(([e, d]) => e === 'bus:update' && d.busId === B.bus), 'B hears its own bus');
  assert.deepEqual(a.heard, [], 'A hears nothing of it');

  b.heard.length = 0;
  await call('POST', '/waiting', T.riderA, { stopId: A.stop });
  await call('POST', '/here', T.riderA, { lat: 23.9, lng: 90.31, profile: { name: 'Hidden Rider' } });
  await wait(300);
  assert.deepEqual(a.heard.map(([e]) => e), ['waiting']);
  assert.deepEqual(b.heard, [], 'B hears nothing of it');
  assert.equal(JSON.stringify((await call('GET', '/riders', T.driverB)).data).includes('Hidden'), false);
  assert.equal((await call('POST', '/waiting', T.riderA, { stopId: B.stop })).status, 404);
  a.s.close(); b.s.close();
});

test('the ride code of a trip belongs to its organization', async () => {
  assert.equal((await call('GET', `/trips/${A.trip}/code`, T.adminB)).status, 404);
  assert.equal((await call('PUT', `/trips/${A.trip}/code`, T.adminB, { on: false })).status, 404);
  assert.equal((await call('GET', `/trips/${A.trip}/code`, T.driverB)).status, 404);
});

test('a trip request belongs to its organization', async () => {
  const asked = await call('POST', '/requests', T.riderA, { places: 'Airport', start_at: Date.now() + 86_400_000 });
  assert.equal(asked.status, 201);
  assert.deepEqual((await call('GET', '/admin/requests', T.adminB)).data, []);
  assert.equal((await call('POST', `/admin/requests/${asked.data.id}/no`, T.adminB, {})).status, 404);
  assert.equal((await call('POST', `/admin/requests/${asked.data.id}/yes`, T.adminB, { bus_id: B.bus, driver_id: B.driver, route_id: B.route })).status, 404);
  assert.equal((await call('POST', '/requests', T.riderA, { places: 'x y', start_at: Date.now() + 86_400_000, route_id: B.route })).status, 400);
});

test('the owner’s panel is no role of an organization', async () => {
  assert.ok([401, 503].includes((await call('GET', '/owner/overview', T.adminA)).status));
});

test('a rider standing next to another organization\'s bus is not counted on it', async () => {
  await call('POST', '/driver/location', T.driverB, { lat: 22.39, lng: 91.78, accuracy: 5 });
  const r = await call('POST', '/here', T.riderA, { lat: 22.39, lng: 91.78, waiting: false });
  assert.deepEqual([r.data.busId, r.data.onboard], [null, {}]);
});

test('history is separate, and a driver cannot send for a trip of another organization', async () => {
  const sent = await call('POST', '/driver/sync', T.driverA, { sentAt: Date.now(), items: [{ k: 'end', trip: B.trip, ts: Date.now() }] });
  assert.equal(sent.status, 200);
  assert.equal((await call('GET', '/buses', T.adminB)).data[0].trip.id, B.trip, 'still running');
  const date = new Date().toLocaleDateString('en-CA');
  assert.ok((await call('GET', `/history?date=${date}`, T.adminB)).data.every((t) => t.bus_id === B.bus));
  assert.equal((await call('GET', `/history?date=${date}`, T.adminA)).data.some((t) => t.bus_id === B.bus), false);
});

test('joining: a code only asks, an admin of that organization lets the person in', async () => {
  const { token, user } = (await call('POST', '/auth/register', null, { name: 'New Person', email: 'new@x.test', password: 'password123' })).data;
  const code = async () => (await call('GET', '/buses', token)).data.code;
  assert.equal(await code(), 'join_required');
  await assert.rejects(listen(token));
  assert.equal((await call('POST', '/join', token, { code: 'WRONG234' })).status, 404);
  assert.equal((await call('POST', '/join', token, { code: B.code })).status, 200);
  assert.equal(await code(), 'pending');
  assert.equal((await call('GET', '/me', token)).data.blocked.code, 'pending');
  assert.equal((await call('PATCH', `/admin/users/${user.id}`, T.adminA, { status: 'active' })).status, 404, 'not by another admin');
  assert.equal((await call('DELETE', `/admin/users/${user.id}`, T.adminB)).status, 204);
  assert.equal(await code(), 'join_required', 'turned away, but the account is still theirs');
  assert.equal((await call('POST', '/join', token, { code: B.code })).status, 200);
  assert.equal((await call('PATCH', `/admin/users/${user.id}`, T.adminB, { status: 'active' })).status, 200);
  assert.deepEqual((await call('GET', '/buses', token)).data.map((b) => b.busId), [B.bus]);
  assert.equal((await call('POST', '/join', token, { code: 'DEMO2345' })).status, 409, 'cannot walk over to another one');
  // Removed: the login stops working at once, not when it expires.
  assert.equal((await call('DELETE', `/admin/users/${user.id}`, T.adminB)).status, 204);
  assert.equal((await call('GET', '/buses', token)).status, 401);
});

test('only we manage customers; a plan limits buses; a suspended customer is out at once', async () => {
  for (const t of [T.adminA, T.driverA, T.riderA]) for (const p of ['/super/orgs', `/super/orgs/${B.org}/payments`, `/super/orgs/${B.org}/quote?plan=monthly&buses=1`]) assert.equal((await call('GET', p, t)).status, 403);
  // A payment of one customer changes the plan and the price of that one only.
  const plan = async (t) => { const b = (await call('GET', '/admin/billing', t)).data; return [b.plan, b.maxBuses, b.payments.length]; }, was = await plan(T.adminA);
  const after = (await call('GET', '/admin/billing', T.adminB)).data.until;
  const sold = await call('POST', `/super/orgs/${B.org}/payments`, T.owner, { after, plan: 'monthly', buses: 2, method: 'cash' });
  assert.equal(sold.status, 201);
  assert.deepEqual([await plan(T.adminB), await plan(T.adminA)], [['monthly', 2, 1], was]);
  assert.equal((await call('GET', '/admin/billing/quote?kind=add&buses=1', T.adminA)).data.code, 'no_plan');
  const [{ id: payment }] = (await call('GET', `/super/orgs/${B.org}/payments`, T.owner)).data;
  assert.equal((await call('DELETE', `/super/orgs/${B.org}/payments/${payment}`, T.owner)).status, 200);
  assert.equal((await call('PATCH', `/admin/users/${A.driver}`, T.adminA, { role: 'superadmin' })).status, 400);
  assert.equal((await call('GET', '/buses', T.owner)).status, 403, 'and we do not see their buses');

  assert.equal((await call('POST', '/admin/buses', T.adminB, { name: 'Two', plate: 'B-2' })).status, 201);
  assert.equal((await call('POST', '/admin/buses', T.adminB, { name: 'Three', plate: 'B-3' })).status, 402);
  assert.equal((await call('PATCH', `/super/orgs/${B.org}`, T.owner, { max_buses: 3 })).status, 200);
  assert.equal((await call('POST', '/admin/buses', T.adminB, { name: 'Three', plate: 'B-3' })).status, 201);
  assert.equal((await call('PATCH', `/super/orgs/${B.org}`, T.owner, { base: { name: 'Moved', lat: 1, lng: 1 } })).status, 409);

  const b = await listen(T.adminB);
  const gone = new Promise((r) => b.s.on('disconnect', r));
  await call('PATCH', `/super/orgs/${B.org}`, T.owner, { status: 'suspended' });
  await gone;
  assert.equal((await call('GET', '/buses', T.adminB)).data.code, 'suspended');
  assert.equal((await call('GET', '/buses', T.adminA)).status, 200, 'others go on');
  await call('PATCH', `/super/orgs/${B.org}`, T.owner, { status: 'active' });
  assert.equal((await call('GET', '/buses', T.adminB)).status, 200);
});
