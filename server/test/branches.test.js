// Inside one organization: a branch admin and a dispatcher work in their own branches and hear nothing of the others.
// A new admin route needs a line here.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { io } from 'socket.io-client';
import Database from 'better-sqlite3';


const PORT = 3193, BASE = `http://localhost:${PORT}`;
let tmp, proc;
const T = {}, U = {}, X = {}, Y = {}; // tokens, user ids, and what branch X and branch Y own

async function call(method, p, token, body) {
  const res = await fetch(`${BASE}/api${p}`, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
}
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[0]} ${a[1]}: ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const login = async (email) => (await call('POST', '/auth/login', null, { email, password: 'password123' })).data.token;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const listen = (token) => new Promise((resolve, reject) => {
  const s = io(BASE, { auth: { token }, transports: ['websocket'], reconnection: false }), heard = [];
  s.onAny((e, d) => heard.push([e, d]));
  s.on('connect', () => resolve({ s, heard }));
  s.on('connect_error', reject);
});
const member = async (key, access) => {
  const email = `${key}@demo.test`;
  U[key] = (await ok('POST', '/admin/users', T.boss, { name: key, email, password: 'password123', role: 'admin', access })).id;
  T[key] = await login(email);
};

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'routewell-branches-'));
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
  T.oldRider = await login('rider@demo.test');
  for (const [own, name, code, lat] of [[X, 'North', 'NOR-01', 23.95], [Y, 'South', 'SOU-02', 23.70]]) {
    own.id = (await ok('POST', '/admin/branches', T.boss, { name, code })).id;
    own.route = (await ok('POST', '/admin/routes', T.boss, { name: `${name} line`, branch_id: own.id, depot: { name: `${name} depot`, lat, lng: 90.31 }, stops: [{ name: 'Mid', lat: lat - 0.01, lng: 90.31 }] })).id;
    own.bus = (await ok('POST', '/admin/buses', T.boss, { name: `${name} bus`, plate: code, branch_id: own.id })).id;
    own.driver = (await ok('POST', '/admin/users', T.boss, { name: `${name} driver`, email: `${code}@d.test`, password: 'password123', role: 'driver', branch_id: own.id })).id;
    own.driverToken = await login(`${code.toLowerCase()}@d.test`);
    own.schedule = (await ok('POST', `/admin/routes/${own.route}/schedules`, T.boss, { departure: '08:00' })).id;
    own.stop = (await ok('GET', '/routes', T.boss)).find((r) => r.id === own.route).stops[1].id;
    own.notice = (await ok('POST', '/admin/notices', T.boss, { text: `${name} only`, branch_id: own.id })).id;
    own.trip = (await ok('POST', '/admin/trips', T.boss, { route_id: own.route, bus_id: own.bus, driver_id: own.driver })).id;
    own.code = (await ok('GET', '/admin/branches', T.boss)).find((b) => b.id === own.id).joinCode;
  }
  await member('north', { level: 'branch', branch_ids: [X.id] });
  await member('desk', { level: 'dispatcher', branch_ids: [X.id] });
  await member('watcher', { level: 'dispatcher', branch_ids: [X.id], track_all: true });
});
after(() => { proc?.kill(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('a branch admin and a dispatcher see their own branch only', async () => {
  for (const who of ['north', 'desk']) {
    const t = T[who];
    assert.deepEqual((await ok('GET', '/buses', t)).map((b) => b.busId), [X.bus], who);
    assert.deepEqual((await ok('GET', '/routes', t)).map((r) => r.id), [X.route]);
    assert.deepEqual((await ok('GET', '/depots', t)).map((d) => d.name), ['North depot']);
    assert.deepEqual((await ok('GET', '/admin/users', t)).map((u) => u.id), [X.driver]);
    assert.deepEqual((await ok('GET', '/admin/branches', t)).map((b) => b.id), [X.id]);
    const board = await ok('GET', '/board', t);
    assert.deepEqual([board.trips.map((x) => x.id), board.notices.map((n) => n.id)], [[X.trip], [X.notice]]);
    assert.equal((await ok('GET', '/admin/org', t)).joinCode, null, 'the code of the whole organization is not theirs');
    const me = await ok('GET', '/me', t);
    assert.equal(me.billing, undefined);
    assert.equal(me.can.includes('company'), false);
  }
  assert.equal((await ok('GET', '/buses', T.boss)).length, 3, 'the company admin sees all');
  assert.equal((await ok('GET', '/buses', T.oldRider)).length, 3, 'and so do riders, as before');
});

test('nothing of another branch, or of no branch, can be changed', async () => {
  const point = { name: 'x', lat: 23.9, lng: 90.3 };
  const demo = { bus: (await ok('GET', '/buses', T.boss)).find((b) => b.branchId == null).busId, route: (await ok('GET', '/routes', T.boss)).find((r) => r.branch_id == null).id };
  const tries = [
    ['PUT', `/admin/routes/${Y.route}`, { name: 'taken', color: '#000000', depot: point, stops: [] }],
    ['DELETE', `/admin/routes/${Y.route}`], ['DELETE', `/admin/routes/${demo.route}`],
    ['POST', `/admin/routes/${Y.route}/stops`, point],
    ['POST', `/admin/routes/${Y.route}/schedules`, { departure: '09:00' }],
    ['PUT', `/admin/stops/${Y.stop}/via`, { via: [] }],
    ['DELETE', `/admin/stops/${Y.stop}`],
    ['DELETE', `/admin/schedules/${Y.schedule}`],
    ['PATCH', `/admin/buses/${Y.bus}`, { name: 'taken' }], ['PATCH', `/admin/buses/${demo.bus}`, { name: 'taken' }],
    ['PATCH', `/admin/buses/${X.bus}`, { branch_id: Y.id }], ['PATCH', `/admin/buses/${X.bus}`, { branch_id: null, name: 'x' }, 200],
    ['PATCH', `/admin/buses/${X.bus}`, { default_route_id: Y.route }],
    ['PATCH', `/admin/buses/${X.bus}`, { default_driver_id: Y.driver }],
    ['DELETE', `/admin/buses/${Y.bus}`],
    ['POST', '/admin/buses', { name: 'x', plate: 'N-9', branch_id: Y.id }],
    ['POST', '/admin/routes', { name: 'x', branch_id: Y.id }],
    ['POST', '/admin/users', { name: 'xx', email: 'q@q.test', password: 'password123', role: 'driver', branch_id: Y.id }],
    ['PATCH', `/admin/users/${Y.driver}`, { phone: '01700000000' }],
    ['PATCH', `/admin/users/${X.driver}`, { branch_id: Y.id }],
    ['DELETE', `/admin/users/${Y.driver}`],
    ['DELETE', `/admin/notices/${Y.notice}`],
    ['POST', '/admin/notices', { text: 'x', branch_id: Y.id }],
    ['POST', '/admin/notices', { text: 'x', route_id: Y.route }],
    ['POST', '/admin/plan', { route_id: Y.route, direction: 'incoming' }],
    ['POST', '/admin/trips', { route_id: Y.route, bus_id: X.bus, driver_id: X.driver }],
    ['POST', '/admin/trips', { route_id: X.route, bus_id: Y.bus, driver_id: X.driver }],
    ['POST', '/admin/trips', { route_id: X.route, bus_id: X.bus, driver_id: Y.driver }],
    ['POST', `/admin/trips/${Y.trip}/end`],
    ['PATCH', `/admin/branches/${Y.id}`, { name: 'taken' }],
  ];
  const state = async () => JSON.stringify([(await ok('GET', '/routes', T.boss)).filter((r) => r.id !== X.route), (await ok('GET', '/admin/users', T.boss)), (await ok('GET', '/admin/branches', T.boss)).map((b) => [b.id, b.name, b.buses]),
    (await ok('GET', '/buses', T.boss)).map((b) => [b.busId, b.branchId, b.busId === X.bus ? 0 : b.name, b.defaultRouteId, b.defaultDriverId, b.trip?.id]), (await ok('GET', '/board', T.boss)).notices]);
  const was = await state();
  for (const [method, p, body, expected] of tries) {
    const { status, data } = await call(method, p, T.north, body);
    assert.ok(expected ? status === expected : status === 404 || status === 400, `${method} ${p} ${JSON.stringify(body)} answered ${status}`);
    assert.notEqual(data?.error, 'Invalid input', `${method} ${p}: the test itself must send a valid request`);
  }
  assert.equal(await state(), was);
});

test('what only a company admin does is refused to the others', async () => {
  const people = await ok('GET', '/admin/users', T.boss);
  const boss = people.find((u) => u.email === 'admin@demo.test').id;
  const company = [
    ['GET', '/admin/billing'], ['GET', '/admin/team'],
    ['POST', '/admin/branches', { name: 'Mine', code: 'MINE' }],
    ['DELETE', `/admin/branches/${X.id}`],
    ['PUT', `/admin/users/${U.north}/access`, { level: 'company' }],
    ['PUT', `/admin/users/${U.desk}/access`, { level: 'branch', branch_ids: [X.id] }],
    ['POST', '/admin/users', { name: 'New boss', email: 'nb@x.test', password: 'password123', role: 'admin' }],
    ['PATCH', `/admin/users/${X.driver}`, { role: 'admin' }],
  ];
  for (const who of ['north', 'desk', 'watcher']) for (const [m, p, b] of company) assert.equal((await call(m, p, T[who], b)).status, 403, `${who} ${m} ${p}`);
  for (const [m, p, b] of [['PATCH', `/admin/users/${boss}`, { role: 'rider' }], ['DELETE', `/admin/users/${boss}`]]) assert.equal((await call(m, p, T.north, b)).status, 404);
  // A dispatcher runs trips; the setup is not theirs, also in their own branch.
  for (const [m, p, b] of [['PATCH', `/admin/buses/${X.bus}`, { name: 'x' }], ['DELETE', `/admin/routes/${X.route}`], ['POST', `/admin/routes/${X.route}/schedules`, { departure: '09:00' }], ['PATCH', `/admin/branches/${X.id}`, { name: 'xx' }],
    ['PATCH', `/admin/users/${X.driver}`, { phone: '01700000000' }], ['DELETE', `/admin/users/${X.driver}`], ['POST', '/admin/users', { name: 'dd', email: 'dd@x.test', password: 'password123', role: 'driver' }]]) {
    assert.equal((await call(m, p, T.desk, b)).status, 403, `${m} ${p}`);
  }
});

test('live messages of another branch are not heard', async () => {
  const n = await listen(T.north), w = await listen(T.watcher), b = await listen(T.boss);
  await wait(200);
  assert.deepEqual(n.heard.find(([e]) => e === 'buses:snapshot')[1].map((x) => x.busId), [X.bus]);
  assert.equal(w.heard.find(([e]) => e === 'buses:snapshot')[1].length, 3);
  for (const x of [n, w, b]) x.heard.length = 0;
  await ok('POST', '/driver/location', Y.driverToken, { lat: 23.70, lng: 90.31, accuracy: 5 });
  await wait(200);
  assert.deepEqual(n.heard, []);
  for (const x of [w, b]) assert.ok(x.heard.some(([e, d]) => e === 'bus:update' && d.busId === Y.bus));
  await ok('POST', '/driver/location', X.driverToken, { lat: 23.95, lng: 90.31, accuracy: 5 });
  // Somebody waits at a stop of Y, and a rider without a branch waits: names are not for another branch, not even for one who follows its buses.
  n.heard.length = w.heard.length = 0;
  await ok('POST', '/waiting', T.oldRider, { stopId: Y.stop });
  await ok('POST', '/here', T.oldRider, { lat: 23.8, lng: 90.31, profile: { name: 'Hidden Rider' } });
  await ok('POST', '/admin/notices', T.boss, { text: 'all', branch_id: null }); // a change sends every bus again
  await wait(300);
  for (const x of [n, w]) {
    assert.equal(JSON.stringify(x.heard).includes('Hidden'), false);
    assert.ok(x.heard.filter(([e]) => e === 'waiting').every(([, d]) => Object.keys(d).length === 0));
  }
  assert.ok(n.heard.filter(([e]) => e === 'buses:snapshot').every(([, d]) => d.every((x) => x.busId === X.bus)));
  assert.equal(JSON.stringify(await ok('GET', '/riders', T.north)).includes('Hidden'), false);
  assert.equal(JSON.stringify(await ok('GET', '/riders', T.boss)).includes('Hidden'), true);
  for (const x of [n, w, b]) x.s.close();
});

test('following all buses gives no other rights', async () => {
  assert.equal((await ok('GET', '/buses', T.watcher)).length, 3);
  assert.deepEqual((await ok('GET', '/board', T.watcher)).trips.map((t) => t.id), [X.trip]);
  assert.equal((await call('POST', `/admin/trips/${Y.trip}/end`, T.watcher)).status, 404);
  assert.deepEqual((await ok('GET', '/admin/users', T.watcher)).map((u) => u.id), [X.driver]);
});

test('history is of the branch', async () => {
  const p = `/history?date=${new Date().toLocaleDateString('en-CA')}`;
  assert.deepEqual((await ok('GET', p, T.north)).map((t) => t.bus_id), [X.bus]);
  assert.equal((await ok('GET', p, T.boss)).length, 2);
});

test('a branch has its own code to join; its dispatcher lets people in, and sees nobody else who waits', async () => {
  const person = async (email, code) => { const { token, user } = await ok('POST', '/auth/register', null, { name: 'New Person', email, password: 'password123' }); await ok('POST', '/join', token, { code }); return { token, id: user.id }; };
  const x = await person('jx@x.test', X.code), y = await person('jy@x.test', Y.code), z = await person('jz@x.test', 'DEMO2345');
  assert.deepEqual((await ok('GET', '/admin/users', T.desk)).filter((u) => u.status === 'pending').map((u) => u.id), [x.id]);
  for (const other of [y, z]) assert.equal((await call('PATCH', `/admin/users/${other.id}`, T.desk, { status: 'active' })).status, 404);
  await ok('PATCH', `/admin/users/${x.id}`, T.desk, { status: 'active' });
  assert.equal((await call('GET', '/buses', x.token)).status, 200);
  assert.equal((await ok('GET', '/admin/users', T.boss)).find((u) => u.id === x.id).branchId, X.id);
});

test('access that is taken away stops at once, also on an open connection, and does not come back with a role', async () => {
  const d = await listen(T.watcher), gone = new Promise((r) => d.s.on('disconnect', r));
  assert.equal((await call('PUT', `/admin/users/${U.watcher}/access`, T.boss, { level: 'dispatcher', branch_ids: [] })).status, 400);
  assert.equal((await call('PUT', `/admin/users/${U.watcher}/access`, T.boss, { level: 'dispatcher', branch_ids: [X.id, 9999] })).status, 400);
  await ok('PUT', `/admin/users/${U.watcher}/access`, T.boss, { level: 'dispatcher', branch_ids: [Y.id] });
  await gone;
  assert.deepEqual((await ok('GET', '/buses', T.watcher)).map((b) => b.busId), [Y.bus]);
  await ok('PATCH', `/admin/users/${U.watcher}`, T.boss, { role: 'rider' });
  assert.equal((await call('GET', '/admin/users', T.watcher)).status, 403);
  const boss = (await ok('GET', '/admin/team', T.boss)).find((p) => p.me);
  assert.equal((await call('PUT', `/admin/users/${boss.id}/access`, T.boss, { level: 'branch', branch_ids: [X.id] })).status, 400, 'there is always a company admin');
});

test('a paused branch starts no trips; only an empty one can be deleted; routes can be copied', async () => {
  await ok('POST', `/admin/trips/${X.trip}/end`, T.desk);
  await ok('PATCH', `/admin/branches/${X.id}`, T.north, { status: 'paused' });
  const trip = { route_id: X.route, bus_id: X.bus, driver_id: X.driver };
  assert.equal((await call('POST', '/admin/trips', T.desk, trip)).status, 409);
  assert.equal((await call('POST', '/driver/trips', X.driverToken, { route_id: X.route, bus_id: X.bus, direction: 'incoming' })).status, 409);
  await ok('PATCH', `/admin/branches/${X.id}`, T.north, { status: 'active' });
  await ok('POST', '/admin/trips', T.desk, trip);
  assert.equal((await call('DELETE', `/admin/branches/${X.id}`, T.boss)).status, 409);
  assert.equal((await call('POST', '/admin/branches', T.boss, { name: 'Twin', code: 'nor-01' })).status, 409);
  const { id } = await ok('POST', '/admin/branches', T.boss, { name: 'West', code: 'WES-03', copy_routes_from: X.id });
  const [copy] = (await ok('GET', '/routes', T.boss)).filter((r) => r.branch_id === id);
  assert.deepEqual([copy.name, copy.stops.map((s) => s.name)], ['North line', ['North depot', 'Mid', 'Demo Base']]);
  await ok('DELETE', `/admin/routes/${copy.id}`, T.boss);
  assert.equal((await call('DELETE', `/admin/branches/${id}`, T.boss)).status, 204);
});

test('a branch of another organization is as good as none', async () => {
  const owner = await login('owner@demo.test');
  await ok('POST', '/super/orgs', owner, { name: 'Other', base: { name: 'O', lat: 22.3, lng: 91.7 }, admin: { name: 'Oa', email: 'oa@x.test', password: 'password123' } });
  const t = await login('oa@x.test');
  assert.deepEqual(await ok('GET', '/admin/branches', t), []);
  assert.equal((await ok('GET', '/admin/team', t)).length, 1);
  for (const [m, p, b, status] of [
    ['PATCH', `/admin/branches/${X.id}`, { name: 'taken' }, 404], ['DELETE', `/admin/branches/${X.id}`, undefined, 404],
    ['PUT', `/admin/users/${U.north}/access`, { level: 'company' }, 404],
    ['POST', '/admin/branches', { name: 'Copy', code: 'C-1', copy_routes_from: X.id }, 400],
    ['POST', '/admin/buses', { name: 'x', plate: 'x-1', branch_id: X.id }, 400],
    ['POST', '/admin/routes', { name: 'x', branch_id: X.id }, 400],
    ['POST', '/admin/users', { name: 'xx', email: 'xx@x.test', password: 'password123', role: 'admin', access: { level: 'branch', branch_ids: [X.id] } }, 400],
  ]) assert.equal((await call(m, p, t, b)).status, status, `${m} ${p}`);
});

test('someone who is here already joins the team with the access given in the same request', async () => {
  const id = (await ok('POST', '/admin/users', T.boss, { name: 'Promoted', email: 'pro@x.test', password: 'password123', role: 'driver', branch_id: X.id })).id;
  const access = { level: 'branch', branch_ids: [X.id] };
  assert.equal((await call('PATCH', `/admin/users/${id}`, T.boss, { role: 'admin', access: { level: 'branch', branch_ids: [] } })).status, 400);
  assert.equal((await ok('GET', '/admin/users', T.boss)).find((u) => u.id === id).role, 'driver', 'nothing changed');
  assert.equal((await call('PATCH', `/admin/users/${id}`, T.boss, { access })).status, 400, 'access is only for the team');
  assert.equal((await call('PATCH', `/admin/users/${id}`, T.north, { role: 'admin', access })).status, 403);
  await ok('PATCH', `/admin/users/${id}`, T.boss, { role: 'admin', access });
  const p = (await ok('GET', '/admin/team', T.boss)).find((x) => x.id === id);
  assert.deepEqual([p.level, p.branchIds], ['branch', [X.id]]);
});

test('figures count the trips of the branch, and how late they ended', async () => {
  const db = new Database(path.join(tmp, 't.sqlite'));
  const org = db.prepare('SELECT org_id FROM branches WHERE id = ?').get(X.id).org_id;
  db.exec('DELETE FROM trip_log; DELETE FROM stop_log;');
  const add = (branch, bus, daysAgo, delays) => {
    const started = Date.now() - daysAgo * 86_400_000 - 1000 * bus;
    db.prepare('INSERT INTO trip_log (org_id,branch_id,bus_id,started,last_seen,ended,bus_name,plate,route_name) VALUES (?,?,?,?,?,?,?,?,?)').run(org, branch, bus, started, started, started + 1, 'b', 'p', 'r');
    delays.forEach((d, i) => db.prepare('INSERT INTO stop_log (org_id,bus_id,started,stop_name,seq,ts,delay_sec) VALUES (?,?,?,?,?,?,?)').run(org, bus, started, 's', i + 1, started + i, d));
  };
  add(X.id, X.bus, 1, [0, 600]);   // ended 10 minutes late
  add(X.id, X.bus, 2, [600, 60]);  // late on the way, on time at the end
  add(X.id, X.bus, 3, [null]);     // no timetable: counts as a trip, not as on time or late
  add(X.id, X.bus, 20, [0, 1200]); // too long ago
  add(Y.id, Y.bus, 1, [0, -300]);  // early is not a negative delay
  db.close();
  assert.deepEqual(await ok('GET', '/admin/figures?days=7', T.north), { trips: 3, measured: 2, onTime: 1, delaySec: 330 });
  assert.deepEqual(await ok('GET', '/admin/figures?days=30', T.desk), { trips: 4, measured: 3, onTime: 1, delaySec: 620 });
  assert.deepEqual(await ok('GET', '/admin/figures?days=7', T.boss), { trips: 4, measured: 3, onTime: 2, delaySec: 220 });
  assert.deepEqual(await ok('GET', `/admin/figures?days=7&branch=${Y.id}`, T.boss), { trips: 1, measured: 1, onTime: 1, delaySec: 0 });
  assert.equal((await call('GET', `/admin/figures?days=7&branch=${Y.id}`, T.north)).status, 404);
  assert.equal((await call('GET', '/admin/figures?days=9999', T.boss)).status, 400);
});

test('a company admin renames the organization and changes its code; the others cannot', async () => {
  for (const who of ['north', 'desk']) assert.equal((await call('PATCH', '/admin/org', T[who], { name: 'Mine' })).status, 403);
  await ok('PATCH', '/admin/org', T.boss, { name: 'Renamed Company', new_code: true });
  const o = await ok('GET', '/admin/org', T.boss);
  assert.equal(o.name, 'Renamed Company');
  assert.notEqual(o.joinCode, 'DEMO2345');
  assert.equal((await call('PATCH', '/admin/org', T.boss, { max_buses: 999 })).status, 200);
  assert.equal((await ok('GET', '/admin/org', T.boss)).maxBuses, o.maxBuses, 'what is paid for is not changed here');
});

test('the last trips that are over: ten at most, newest first, of the own branch, also from earlier days', async () => {
  const db = new Database(path.join(tmp, 't.sqlite'));
  const org = db.prepare('SELECT org_id FROM branches WHERE id = ?').get(X.id).org_id;
  const add = (own, daysAgo) => {
    const start = Date.now() - daysAgo * 86_400_000;
    return Number(db.prepare('INSERT INTO dispatches (org_id,branch_id,bus_id,driver_id,route_id,direction,start_at,expected_end,created_at,ended_at,end_reason) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(org, own.id, own.bus, own.driver, own.route, 'incoming', start, start + 1000, start, start + 1000, 'arrived').lastInsertRowid);
  };
  db.exec('DELETE FROM dispatches WHERE ended_at IS NOT NULL');
  const north = Array.from({ length: 12 }, (_, i) => add(X, i + 1)), south = add(Y, 0.5);
  db.close();
  const ids = async (p, t) => (await ok('GET', `/admin/trips/list?closed=10${p}`, t)).closed.map((x) => x.id);
  assert.deepEqual(await ids('', T.north), north.slice(0, 10));
  assert.deepEqual(await ids('', T.boss), [south, ...north.slice(0, 9)]);
  assert.deepEqual(await ids(`&branch=${Y.id}`, T.boss), [south]);
  assert.equal((await call('GET', `/admin/trips/list?branch=${Y.id}`, T.north)).status, 404);
  assert.equal((await call('GET', '/admin/trips/list', T.oldRider)).status, 403);
  // Counted: only the last seven days, and what runs now by its state.
  const week = await ok('GET', '/admin/trips/list?week=1&closed=100', T.north);
  assert.deepEqual(week.closed.map((x) => x.id), north.slice(0, 6));
  assert.equal(week.counts.closed, 6);
  assert.equal(Object.entries(week.counts).reduce((n, [k, v]) => n + (k === 'closed' ? 0 : v), 0), week.trips.length);
  assert.equal((await ok('GET', '/admin/trips/list?week=1', T.boss)).counts.closed, 7);
  assert.deepEqual((await ok('GET', '/admin/trips/list?week=1', T.north)).closed, [], 'only counted');
});
