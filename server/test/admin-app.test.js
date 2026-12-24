// What the admin phone app asks for, against a real server with the demo data: every page's request answers, with the shape
// the page reads, for a company admin; a dispatcher is refused what the app hides from them. The screens themselves are
// tested in mobile/ui with a pretend server; this keeps that pretend server honest.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 3261, BASE = `http://localhost:${PORT}`;
let tmp, proc;
const T = {}, X = {};

async function call(method, p, token, body) {
  const res = await fetch(`${BASE}/api${p}`, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
}
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[0]} ${a[1]}: ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const login = async (email) => (await call('POST', '/auth/login', null, { email, password: 'password123' })).data.token;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = new Date().toISOString().slice(0, 10), month = today.slice(0, 7);

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'routewell-admin-app-'));
  const env = { ...process.env, DB_FILE: path.join(tmp, 't.sqlite'), PORT: String(PORT), JWT_SECRET: 'test-secret', ROAD_URL: '' };
  delete env.DATABASE_URL; delete env.SUPABASE_URL;
  execFileSync('node', ['src/seed.js'], { env, stdio: 'ignore' });
  proc = spawn('node', ['src/index.js'], { env, stdio: 'ignore' });
  let up = false;
  for (let i = 0; i < 50 && !up; i++) {
    try { up = (await fetch(`${BASE}/readyz`)).ok; } catch { /* retry */ }
    if (!up) await wait(100);
  }
  assert.ok(up, 'server did not start');
  T.boss = await login('admin@demo.test');
  await ok('PATCH', '/admin/org', T.boss, { costs: true }); // the cost pages are asked for only when the company writes costs down
  X.branch = (await ok('POST', '/admin/branches', T.boss, { name: 'North', code: 'NOR-01' })).id;
  X.route = (await ok('POST', '/admin/routes', T.boss, { name: 'North line', branch_id: X.branch, depot: { name: 'North depot', lat: 23.95, lng: 90.31 }, stops: [{ name: 'Mid', lat: 23.94, lng: 90.31 }] })).id;
  X.bus = (await ok('POST', '/admin/buses', T.boss, { name: 'North bus', plate: 'NOR-01', branch_id: X.branch })).id;
  X.driver = (await ok('POST', '/admin/users', T.boss, { name: 'North driver', email: 'nor-01@d.test', password: 'password123', role: 'driver', branch_id: X.branch })).id;
  X.rider = (await ok('GET', '/admin/users', T.boss)).find((u) => u.role === 'rider').id;
  X.trip = (await ok('POST', '/admin/trips', T.boss, { route_id: X.route, bus_id: X.bus, driver_id: X.driver })).id;
  await ok('POST', '/admin/users', T.boss, { name: 'Dina', email: 'dina@demo.test', password: 'password123', role: 'admin', access: { level: 'dispatcher', branch_ids: [X.branch] } });
  T.dispatcher = await login('dina@demo.test');
});
after(() => { proc?.kill(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('who is signed in: the role, the level and what this person may do decide the menu of the app', async () => {
  const boss = await ok('GET', '/me', T.boss), dina = await ok('GET', '/me', T.dispatcher);
  assert.equal(boss.role, 'admin'); assert.equal(boss.level, 'company'); assert.ok(boss.can.includes('company'));
  assert.equal(dina.level, 'dispatcher'); assert.deepEqual([...dina.can].sort(), ['approve', 'trips', 'view']);
  assert.ok(boss.org?.name);
});

test('every list the admin app reads answers a company admin, in the shape its pages read', async () => {
  const lists = ['/admin/branches', '/admin/users', '/admin/team', '/admin/types', '/admin/vendors', '/admin/parcels', '/admin/parcels/differing', '/admin/instant', '/buses', '/routes', '/depots', '/files?kind=receipt', `/files?kind=bus_paper&owner=${X.bus}`, `/admin/trips/${X.trip}/messages`];
  const notLists = [];
  for (const p of lists) { const d = await ok('GET', p, T.boss); if (!Array.isArray(d)) notLists.push(`${p}: ${JSON.stringify(d).slice(0, 160)}`); }
  assert.deepEqual(notLists, []);
  const objects = ['/admin/duty/open', '/admin/costs/running', '/admin/fleet', '/admin/compliance', '/admin/org', '/admin/planning', '/admin/rules', '/admin/billing', '/base', '/board', '/places', `/admin/activity`, `/admin/day?date=${today}`, `/admin/day?date=${today}&branch=${X.branch}`,
    `/admin/figures?days=7`, `/admin/figures?days=30&branch=${X.branch}`, `/admin/duty?month=${month}`, `/admin/reports/cost?month=${month}`, '/admin/reports/fuel?days=30', `/admin/reports/vendors?month=${month}`,
    `/admin/links/trip/${X.trip}`, `/admin/links/bus/${X.bus}`, `/admin/links/route/${X.route}`, `/admin/routes/${X.route}/riders`, `/admin/sight/route/${X.route}`, `/admin/sight/person/${X.rider}`,
    `/admin/trips/${X.trip}/bill`, `/admin/trips/${X.trip}/path`, `/history?date=${today}`];
  for (const p of objects) { const d = await ok('GET', p, T.boss); assert.ok(d && typeof d === 'object', `${p} answers`); }
  assert.ok(Array.isArray((await ok('GET', '/admin/duty/open', T.boss)).list), 'who is on duty: { list }');
  const seats = await call('GET', `/trips/${X.trip}/seats`, T.boss); // a vehicle without seats says why: the seat page shows it
  assert.ok(seats.status === 200 || (seats.status === 409 && seats.data?.error), `seats: ${seats.status}`);
  const board = await ok('GET', '/board', T.boss);
  assert.ok(Array.isArray(board.trips ?? board.routes ?? board.notices ?? []), 'the board has its lists');
  const branches = await ok('GET', '/admin/branches', T.boss);
  assert.ok(branches.some((b) => b.id === X.branch && 'joinCode' in b && 'buses' in b && 'onRoad' in b));
});

test('a dispatcher reads the day, and is refused the company pages the app does not show them', async () => {
  for (const p of ['/admin/branches', '/admin/planning', `/admin/day?date=${today}`, '/admin/parcels', '/board', '/buses', `/history?date=${today}`]) await ok('GET', p, T.dispatcher);
  for (const p of ['/admin/team', '/admin/vendors', '/admin/compliance', `/admin/reports/cost?month=${month}`]) {
    const r = await call('GET', p, T.dispatcher);
    assert.equal(r.status, 403, `${p} is refused`);
  }
  for (const [m, p, body] of [['POST', '/admin/branches', { name: 'East', code: 'EAS-01' }], ['POST', '/admin/buses', { name: 'x', plate: 'x' }], ['PATCH', '/admin/org', { name: 'x' }], ['DELETE', `/admin/routes/${X.route}`]]) {
    const r = await call(m, p, T.dispatcher, body);
    assert.equal(r.status, 403, `${m} ${p} is refused`);
  }
});

test('the admin app is a third app: its updates and its APK are asked for like the other two', async () => {
  const r = await fetch(`${BASE}/api/app/admin/js`, { headers: { 'expo-runtime-version': '1.0.0', 'expo-platform': 'android' } });
  assert.ok([200, 204].includes(r.status));
  const bad = await fetch(`${BASE}/api/app/nobody/js`, { headers: { 'expo-runtime-version': '1.0.0' } });
  assert.equal(bad.status, 204);
  const logged = await call('POST', '/logs', null, { source: 'admin-app', level: 'error', message: 'test' });
  assert.ok(logged.status < 300, `a fault of the admin app is written down: ${logged.status}`);
});

// The bodies below are the ones the admin app's screen tests (mobile/ui/*.spec.jsx) expect it to send, with this server's ids.
// The real server must take each of them: a body it refuses here is a button that fails on the phone.
test('the requests the admin app sends are taken by the real server', async () => {
  const B = T.boss, ahead = `${new Date().getFullYear() + 1}-12-16`;
  const type = (await ok('POST', '/admin/types', B, { name: 'Pickup', category: 'parcel', seats: null, load_kg: 1000, needs: [], status: 'active' })).id;
  const bus = (await ok('POST', '/admin/buses', B, { name: 'Bus 9', plate: 'DHA-9', icon: 'bus', audience: 'all', branch_id: null, type_id: type, default_route_id: X.route, default_driver_id: null })).id;
  const spare = (await ok('POST', '/admin/buses', B, { name: 'Spare', plate: 'SPR-1', branch_id: X.branch })).id; // a passenger trip changes to a vehicle made for it
  const driver = (await ok('POST', '/admin/users', B, { name: 'Jamal', email: 'jamal@x.test', phone: '01555000000', password: 'secret12', role: 'driver', branch_id: null, driver_type: 'permanent' })).id;
  const steps = [
    ['PATCH', `/admin/branches/${X.branch}`, { status: 'paused' }], ['PATCH', `/admin/branches/${X.branch}`, { status: 'active' }],
    ['PATCH', `/admin/branches/${X.branch}`, { name: 'North Depot' }], ['PATCH', `/admin/branches/${X.branch}`, { new_code: true }],
    ['POST', '/admin/holidays', { date: ahead, name: 'Victory Day', branch_id: null }], ['POST', '/admin/holidays', { date: ahead, name: 'Founders day', branch_id: X.branch }],
    ['POST', '/admin/shifts', { starts: '21:30', name: 'Night', branch_id: null }],
    ['PATCH', '/admin/org', { name: 'Demo Transport Ltd' }], ['PATCH', '/admin/org', { secure_parcels: true }], ['PATCH', '/admin/org', { new_code: true }],
    ['PATCH', '/admin/org', { duty: { on: true, shifts: [], checkout: { kind: 'time', at: '18:00' } } }],
    ['PUT', '/admin/rules', { speed: { level: 'off' } }], ['PUT', '/admin/rules', { speed: { value: 70 } }],
    ['POST', '/admin/vendors', { name: 'Dhaka Wheels', phone: '', target: 95, penalty: 0, rate: 2500 }],
    ['PATCH', `/admin/buses/${bus}`, { blocked: true }], ['PATCH', `/admin/buses/${bus}`, { blocked: false }],
    ['POST', '/admin/fuel', { bus_id: bus, litres: 40, cost: 4300, odometer: null }],
    ['PATCH', `/admin/users/${driver}`, { status: 'active' }],
    ['PUT', `/admin/routes/${X.route}/bill`, { bill: 2000 }], ['POST', `/admin/routes/${X.route}/schedules`, { departure: '07:45' }],
    ['PUT', `/admin/routes/${X.route}/riders/${X.rider}`, {}],
    ['PUT', `/admin/routes/${X.route}/rules`, { kinds: null, types: null, drivers: null, auto_seats: true, auto_parcels: false, members_only: false }],
    ['PUT', `/admin/sight/route/${X.route}`, { others: 'none', hideNew: false, show: [], hide: [X.rider] }],
    ['POST', '/admin/places', { name: 'Savar depot', kind: 'depot', note: 'Back gate', lat: 23.85, lng: 90.26, branch_id: null }],
    ['POST', '/admin/plans', { name: 'Uttara morning', route_id: X.route, direction: 'incoming', bus_id: null, driver_id: driver, days: '012346', departure: '07:15', from_date: null, until_date: null, skip_holidays: true, status: 'active' }],
    ['POST', '/admin/parcels', { secure: false, item: 'Rice', weight_kg: 12.5, sender_name: 'Asha', sender_phone: '', receiver_name: 'Karim', receiver_phone: '01711000000', pickup: 'Depot', dropoff: 'Mirpur', cod_amount: 500, route_id: null, direction: null, items: [], branch_id: null }],
    ['POST', '/admin/notices', { text: 'No trips on Friday', route_id: X.route, branch_id: null }],
    ['POST', `/admin/trips/${X.trip}/messages`, {}], ['POST', `/admin/trips/${X.trip}/messages`, { text: 'অফিসে ফোন করুন' }],
    ['POST', '/admin/costs', { bus_id: X.bus, trip_id: X.trip, kind: 'toll', amount: 150, note: 'parking' }],
    ['PATCH', `/admin/trips/${X.trip}`, { bus_id: spare, reason: 'Engine', notice: true }],
  ];
  const refused = [];
  for (const [m, p, body] of steps) { const r = await call(m, p, B, body); if (r.status >= 300) refused.push(`${m} ${p} ${JSON.stringify(body)}: ${r.status} ${JSON.stringify(r.data)}`); }
  assert.deepEqual(refused, []);
  const dina = await ok('POST', '/admin/users', B, { name: 'Nila New', email: 'nila@demo.test', password: 'longenough1', role: 'admin', access: { level: 'dispatcher', branch_ids: [X.branch], track_all: false, vendor_id: null } });
  await ok('PUT', `/admin/users/${dina.id}/access`, B, { level: 'company', branch_ids: [], track_all: false, vendor_id: null });
  await ok('POST', `/admin/trips/${X.trip}/end`, B);
});
