// A trip of a vehicle and driver from outside over a private link, saved places, and costs that are only there for who wants them.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { io } from 'socket.io-client';

const PORT = 3178, BASE = `http://localhost:${PORT}`, HOUR = 3_600_000;
let tmp, proc, db, env;
const T = {}, S = {};
async function call(method, p, token, body) {
  const res = await fetch(`${BASE}/api${p}`, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
}
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[0]} ${a[1]}: ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const no = async (status, ...a) => { const r = await call(...a); assert.equal(r.status, status, `${a[0]} ${a[1]}: ${JSON.stringify(r.data)}`); assert.notEqual(r.data?.error, 'Invalid input', `${a[1]}: ${r.data?.details}`); return r.data; };
const login = async (email) => (await call('POST', '/auth/login', null, { email, password: 'password123' })).data.token;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const person = async (key, role, extra = {}) => {
  const { id } = await ok('POST', '/admin/users', T.boss, { name: `${key} person`, email: `${key}9@demo.test`, password: 'password123', role, ...extra });
  T[key] = await login(`${key}9@demo.test`);
  return id;
};
const HERE = { lat: 23.70, lng: 90.40 }, THERE = { lat: 23.80, lng: 90.40 };
const make = (more = {}, token = T.boss) => ok('POST', '/admin/instant', token, { type_id: S.type, ...more });
const start = (token, plate, more = {}) => ok('POST', '/guest/start', token, { name: 'Outside Karim', phone: '01711000000', plate, position: HERE, ...more });
const fix = (trip, p, ago = 0) => ({ k: 'fix', trip, ...p, ts: Date.now() - ago, speed: 9 });
const sync = (token, ...items) => ok('POST', '/guest/sync', token, { sentAt: Date.now(), items });
const live = async (trip, token = T.boss) => (await ok('GET', '/buses', token)).find((b) => b.trip?.id === trip);
const row = async (id, token = T.boss) => (await ok('GET', '/admin/instant', token)).find((x) => x.id === id);
const endTrip = (id) => ok('POST', `/admin/trips/${id}/end`, T.boss);

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'routewell-instant-'));
  env = { ...process.env, DB_FILE: path.join(tmp, 't.sqlite'), FILES_DIR: path.join(tmp, 'files'), PORT: String(PORT), JWT_SECRET: 'test-secret', ROAD_URL: '' };
  for (const k of ['DATABASE_URL', 'SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'S3_ENDPOINT']) delete env[k];
  execFileSync('node', ['src/seed.js'], { env, stdio: 'ignore' });
  await run();
  db = new Database(env.DB_FILE);
  T.boss = await login('admin@demo.test');
  T.owner = await login('owner@demo.test');
  S.org = db.prepare("SELECT org_id FROM users WHERE email = 'admin@demo.test'").get().org_id;
  db.prepare('UPDATE organizations SET max_buses = 20').run();
  for (const [key, name] of [['north', 'North'], ['south', 'South']]) S[key] = (await ok('POST', '/admin/branches', T.boss, { name, code: key.toUpperCase() })).id;
  S.type = (await ok('POST', '/admin/types', T.boss, { name: 'Pickup X', category: 'parcel', load_kg: 900 })).id;
  await person('desk', 'admin', { access: { level: 'dispatcher', branch_ids: [S.north] } });
  await person('southdesk', 'admin', { access: { level: 'branch', branch_ids: [S.south] } });
  await person('driver', 'driver', { branch_id: S.north });
  await person('rider', 'rider', { branch_id: S.north });
  await ok('POST', '/super/orgs', T.owner, { name: 'Other', base: { name: 'B', lat: 22.36, lng: 91.78 }, max_buses: 2, admin: { name: 'Other admin', email: 'admin@o.test', password: 'password123' } });
  T.other = await login('admin@o.test');
});
async function run() {
  proc = spawn('node', ['src/index.js'], { env, stdio: ['ignore', 'ignore', 'inherit'] });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`${BASE}/readyz`)).ok) return; } catch { /* retry */ } await wait(100); }
  assert.fail('server did not start');
}
after(() => { db?.close(); proc?.kill(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('places: made, changed and deleted by the office of the branch, seen by nobody else', async () => {
  const mine = await ok('POST', '/admin/places', T.desk, { name: 'Savar factory', kind: 'factory', lat: 23.85, lng: 90.26 });
  const whole = await ok('POST', '/admin/places', T.boss, { name: 'Head depot', kind: 'depot', lat: 23.75, lng: 90.39, note: 'Gate 2' });
  assert.deepEqual((await ok('GET', '/places', T.desk)).map((p) => [p.name, p.branchId]), [['Head depot', null], ['Savar factory', S.north]]);
  assert.deepEqual((await ok('GET', '/places', T.southdesk)).map((p) => p.name), ['Head depot'], 'one of another branch is not shown');
  assert.deepEqual(await ok('GET', '/places', T.other), []);
  await no(403, 'GET', '/places', T.rider);
  await no(403, 'GET', '/places', T.driver);
  for (const [token, id] of [[T.southdesk, mine.id], [T.desk, whole.id], [T.other, mine.id]]) {
    await no(404, 'PATCH', `/admin/places/${id}`, token, { name: 'Mine now' });
    await no(404, 'DELETE', `/admin/places/${id}`, token);
  }
  await no(400, 'POST', '/admin/places', T.desk, { name: 'X place', kind: 'depot', lat: 1, lng: 1, branch_id: S.south });
  assert.equal((await call('POST', '/admin/places', T.boss, { name: 'X place', kind: 'moon', lat: 1, lng: 1 })).status, 400);
  await ok('PATCH', `/admin/places/${mine.id}`, T.desk, { name: 'Savar plant', lat: 23.86, lng: 90.27 });
  const now = (await ok('GET', '/places', T.boss)).find((p) => p.id === mine.id);
  assert.deepEqual([now.name, now.kind, now.lat], ['Savar plant', 'factory', 23.86]);
  await ok('DELETE', `/admin/places/${mine.id}`, T.desk);
  assert.equal((await ok('GET', '/places', T.boss)).length, 1);
});

test('the office gives only a type, and the outside driver is live after one press', async () => {
  const { id, token } = await make({ branch_id: S.north, to: { name: 'Mirpur store', ...THERE }, note: 'Call at the gate' });
  assert.ok(token.length >= 32);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM instant_trips WHERE id = ?').get(id)).includes(token), 'the link itself is not stored');
  assert.equal((await row(id)).state, 'waiting');
  const page = await ok('GET', '/guest', token);
  assert.deepEqual([page.state, page.type, page.to.name, page.note], ['ready', 'Pickup X', 'Mirpur store', 'Call at the gate']);

  const { trip } = await start(token, 'DM 11-2233');
  let bus = await live(trip);
  assert.deepEqual([bus.guest, bus.waiting, bus.lat, bus.trip.instant, bus.trip.driverName, bus.trip.driverPhone], [true, true, HERE.lat, true, 'Outside Karim', '01711000000']);
  assert.equal((await start(token, 'DM 11-2233')).trip, trip, 'a second press is the same trip');
  const said = await sync(token, fix(trip, { lat: 23.75, lng: 90.40 }));
  assert.equal(said.trip, trip);
  assert.ok(said.live.arrival > Date.now() && said.live.meters > 1000, JSON.stringify(said));
  bus = await live(trip);
  assert.deepEqual([bus.lat, bus.online], [23.75, true]);
  const other = await sync(token, fix(trip, { lat: 23.76, lng: 90.45 })); // five km beside the planned road
  assert.ok(other.live.arrival > Date.now() && other.live.meters > 6000, JSON.stringify(other));
  assert.equal((await live(trip)).offRoute, false, 'the driver chooses the way, so no way is wrong');
  await sync(token, fix(trip, { lat: 23.75, lng: 90.40 }));
  await ok('POST', '/guest/report', token, { kind: 'jam' });
  assert.equal((await live(trip)).report.kind, 'jam');
  assert.equal((await row(id)).state, 'running');
  assert.equal((await ok('GET', '/board', T.desk)).trips.find((t) => t.id === trip).instant, true);

  assert.equal((await sync(token, fix(trip, THERE))).trip, null, 'at the destination it is over by itself');
  assert.equal((await ok('GET', '/guest', token)).state, 'ended');
  assert.equal(await live(trip), undefined, 'a vehicle from outside is gone after its trip');
  assert.equal((await row(id)).state, 'ended');
  assert.ok((await ok('GET', '/admin/activity', T.boss)).some((a) => a.by.includes('Outside Karim')));
  const way = await ok('GET', `/admin/trips/${trip}/path`, T.desk);
  assert.equal(way.points.length, 4);
  assert.ok(way.km > 5 && way.topSpeed === 9);
  await no(404, 'GET', `/admin/trips/${trip}/path`, T.southdesk);
  await no(404, 'GET', `/admin/trips/${trip}/path`, T.other);
});

test('a driver who cannot write starts with a phone number, or with nothing when the office knows it', async () => {
  const { id, token } = await make();
  await no(400, 'POST', '/guest/start', token, { position: HERE });
  await ok('POST', '/guest/start', token, { phone: '01712345678', position: HERE });
  const a = await row(id);
  assert.deepEqual([a.state, a.driverName, a.driverPhone, a.plate], ['running', 'Driver', '01712345678', `INSTANT-${id}`]);
  const known = await make({ driver_name: 'Rahim', driver_phone: '01799999999', plate: 'DM 5' });
  await ok('POST', '/guest/start', known.token, { position: HERE });
  const b = await row(known.id);
  assert.deepEqual([b.driverName, b.driverPhone, b.plate], ['Rahim', '01799999999', 'DM 5']);
  for (const x of [a, b]) await endTrip(x.tripId);
});

test('without a destination nobody is told an arrival, and only the driver or the office ends it', async () => {
  const { id, token } = await make();
  const { trip } = await start(token, 'OPEN-1', { to_name: 'Somewhere north' });
  await sync(token, fix(trip, HERE, 1000), fix(trip, { lat: 23.9, lng: 90.4 }));
  const bus = await live(trip);
  assert.deepEqual([bus.trip.expectedEnd, bus.trip.arrival, bus.delaySec, bus.etas.length], [null, null, null, 0]);
  assert.ok(bus.trip.title.includes('Somewhere north'));
  const board = (await ok('GET', '/board', T.boss)).trips.find((t) => t.id === trip);
  assert.deepEqual([board.expectedEnd, board.stops.length], [null, 0]);
  const item = await ok('GET', `/admin/links/trip/${trip}`, T.boss);
  assert.ok(!item.facts.some(([k]) => k === 'Should arrive'));
  assert.equal((await sync(token, { k: 'end', trip, ts: Date.now() })).trip, null);
  assert.equal((await ok('GET', '/guest', token)).canResume, true);
  assert.equal((await ok('POST', '/guest/resume', token)).trip, trip, 'ended too early: it goes on');
  assert.ok(await live(trip));
  await endTrip(trip);
  assert.equal((await sync(token, fix(trip, HERE))).trip, null, 'the phone hears that the office ended it');
  await no(409, 'POST', '/guest/resume', token);
  assert.equal((await row(id)).state, 'ended');
});

test('riders see it only when the office says so', async () => {
  const hidden = await make({ branch_id: S.north }), shown = await make({ branch_id: S.north, riders: true });
  const a = (await start(hidden.token, 'HID-1')).trip, b = (await start(shown.token, 'SHO-1')).trip;
  assert.equal(await live(a, T.rider), undefined);
  assert.ok(await live(b, T.rider));
  assert.equal(await live(a, T.other), undefined);
  assert.equal(await live(a, T.southdesk), undefined, 'nor does another branch');
  await endTrip(a); await endTrip(b);
});

test('the link opens its own trip and nothing else', async () => {
  const { token } = await make(), { trip } = await start(token, 'LOCK-1');
  for (const p of ['/me', '/buses', '/board', '/routes', '/riders', '/places', '/admin/instant', '/admin/users', '/history?date=2026-01-01']) await no(401, 'GET', p, token);
  await no(401, 'POST', '/driver/sync', token, { sentAt: Date.now(), items: [] });
  const why = await new Promise((r) => { const s = io(BASE, { auth: { token }, reconnection: false }); s.on('connect_error', (e) => { s.close(); r(e.message); }); s.on('connect', () => { s.close(); r('connected'); }); });
  assert.equal(why, 'unauthorized');
  await no(404, 'GET', '/guest', 'not-a-real-link');
  await no(404, 'GET', '/guest', T.boss);
  await no(404, 'GET', '/guest');
  const other = await make(), o = (await start(other.token, 'LOCK-2')).trip;
  await sync(token, fix(o, THERE), { k: 'end', trip: o, ts: Date.now() });
  assert.equal((await live(o)).waiting, true, 'one link cannot move or end the trip of another');
  await endTrip(trip); await endTrip(o);
});

test('a new link replaces the old one; a cancelled or old link is dead', async () => {
  const { id, token } = await make();
  const { token: second } = await ok('POST', `/admin/instant/${id}/link`, T.boss);
  await no(404, 'GET', '/guest', token);
  const { trip } = await start(second, 'NEW-1');
  const { token: third } = await ok('POST', `/admin/instant/${id}/link`, T.boss); // another phone goes on
  assert.equal((await ok('GET', '/guest', third)).trip.id, trip);
  await no(404, 'POST', '/guest/sync', second, { sentAt: Date.now(), items: [] });
  await ok('DELETE', `/admin/instant/${id}`, T.boss);
  assert.equal(await live(trip), undefined, 'cancelling ends the trip');
  await no(404, 'GET', '/guest', third);
  await no(409, 'POST', `/admin/instant/${id}/link`, T.boss);

  const late = await make();
  db.prepare('UPDATE instant_trips SET expires_at = ? WHERE id = ?').run(Date.now() - 1, late.id);
  assert.equal((await row(late.id)).state, 'expired');
  await no(410, 'POST', '/guest/start', late.token, { name: 'Late', phone: '01711000000', plate: 'LATE-1', position: HERE });
  const again = await ok('POST', `/admin/instant/${late.id}/link`, T.boss);
  assert.equal((await ok('GET', '/guest', again.token)).state, 'ready');
  await ok('DELETE', `/admin/instant/${late.id}`, T.boss);
});

test('only the office of the branch makes and sees them', async () => {
  await no(403, 'POST', '/admin/instant', T.rider, { type_id: S.type });
  await no(403, 'POST', '/admin/instant', T.driver, { type_id: S.type });
  await no(400, 'POST', '/admin/instant', T.other, { type_id: S.type });
  await no(400, 'POST', '/admin/instant', T.desk, { type_id: S.type, branch_id: S.south });
  const mine = await make({}, T.desk);
  assert.equal((await row(mine.id)).branchId, S.north, 'someone of one branch need not name it');
  for (const t of [T.southdesk, T.other]) {
    assert.equal(await row(mine.id, t), undefined);
    await no(404, 'POST', `/admin/instant/${mine.id}/link`, t);
    await no(404, 'DELETE', `/admin/instant/${mine.id}`, t);
  }
  await ok('DELETE', `/admin/instant/${mine.id}`, T.desk);
});

test('a guest is in no list, takes no place in the plan, and blocks nothing', async () => {
  const count = async () => [(await ok('GET', '/admin/users', T.boss)).length, (await ok('GET', '/admin/org', T.boss)).buses, (await ok('GET', '/admin/fleet', T.boss)).length, (await ok('GET', '/admin/compliance', T.boss)).length, (await ok('GET', '/super/orgs', T.owner)).map((o) => [o.buses, o.users]).join()];
  const before = await count(), own = (await ok('GET', '/buses', T.boss)).find((b) => !b.guest);
  const { token } = await make({ branch_id: S.south }), { trip } = await start(token, own.plate);
  const bus = await live(trip);
  assert.notEqual(bus.busId, own.busId, 'the plate of a vehicle of ours does not take that vehicle');
  assert.deepEqual(await count(), before);
  const south = (await ok('GET', '/admin/branches', T.boss)).find((b) => b.id === S.south);
  assert.deepEqual([south.buses, south.drivers], [0, 0]);
  const can = await ok('POST', '/admin/trips/check', T.boss, { route_id: null });
  assert.ok(!can.buses.some((b) => b.id === bus.busId) && !can.drivers.some((d) => d.id === bus.driverId));
  await no(400, 'POST', '/admin/trips', T.boss, { route_id: null, bus_id: bus.busId, driver_id: bus.driverId, stops: [{ name: 'A', ...HERE, at: Date.now() }, { name: 'B', ...THERE, at: Date.now() + HOUR }] });
  await no(409, 'PATCH', `/admin/trips/${trip}`, T.boss, { bus_id: own.busId });
  await no(404, 'PATCH', `/admin/buses/${bus.busId}`, T.boss, { name: 'Ours' });
  await no(404, 'DELETE', `/admin/users/${bus.driverId}`, T.boss);
  const twin = await make();
  await no(409, 'POST', '/guest/start', twin.token, { name: 'Twin', phone: '01711000001', plate: own.plate, position: HERE });
  await endTrip(trip);
  const second = (await start(twin.token, own.plate)).trip;
  assert.equal((await live(second)).busId, bus.busId, 'a vehicle that comes again is the same one');
  await endTrip(second);
  const t = (await ok('POST', '/admin/types', T.boss, { name: 'Once', category: 'parcel', load_kg: 5 })).id;
  const once = await make({ type_id: t });
  await endTrip((await start(once.token, 'ONCE-1')).trip);
  assert.equal((await call('DELETE', `/admin/types/${t}`, T.boss)).status, 204);
});

test('at most as many at once as the plan has vehicles, and none when the service is paused', async () => {
  db.prepare('UPDATE organizations SET max_buses = 1 WHERE id = ?').run(S.org);
  proc.kill(); await wait(300); await run();
  const one = await make();
  await no(402, 'POST', '/admin/instant', T.boss, { type_id: S.type });
  await ok('POST', '/super/orgs', T.owner, { name: 'Third', base: { name: 'B', lat: 22.36, lng: 91.78 }, admin: { name: 'Third admin', email: 'admin@t.test', password: 'password123' } });
  const third = await login('admin@t.test'), id = db.prepare("SELECT id FROM organizations WHERE name = 'Third'").get().id;
  const type = (await ok('POST', '/admin/types', third, { name: 'Van', category: 'parcel', load_kg: 5 })).id;
  const { token } = await make({ type_id: type }, third);
  await ok('PATCH', `/super/orgs/${id}`, T.owner, { status: 'suspended' });
  await no(403, 'GET', '/guest', token);
  await ok('PATCH', `/admin/branches/${S.north}`, T.boss, { status: 'paused' });
  await ok('DELETE', `/admin/instant/${one.id}`, T.boss);
  await no(409, 'POST', '/admin/instant', T.boss, { type_id: S.type, branch_id: S.north });
  await ok('PATCH', `/admin/branches/${S.north}`, T.boss, { status: 'active' });
});

test('a running trip survives a restart, and one that was forgotten ends by itself', async () => {
  const { id, token } = await make(), { trip } = await start(token, 'KEEP-1');
  await sync(token, fix(trip, HERE));
  proc.kill(); await wait(300); await run();
  assert.equal((await ok('GET', '/guest', token)).trip.id, trip);
  proc.kill(); await wait(300);
  const old = Date.now() - 25 * HOUR;
  db.prepare('UPDATE dispatches SET created_at = ?, start_at = ? WHERE id = ?').run(old, old, trip);
  db.prepare('UPDATE last_locations SET ts = ?').run(old + HOUR);
  await run(); await wait(500);
  assert.equal((await row(id)).state, 'ended');
});

test('costs are off until the company asks for them', async () => {
  assert.equal((await ok('GET', '/me', T.boss)).org.costs, false);
  await no(403, 'PATCH', '/admin/org', T.desk, { costs: true });
  await ok('PATCH', '/admin/org', T.boss, { costs: true });
  assert.equal((await ok('GET', '/me', T.desk)).org.costs, true);
  assert.equal((await ok('GET', '/me', T.other)).org.costs, false);
  await ok('PATCH', '/admin/org', T.boss, { costs: false });
});
