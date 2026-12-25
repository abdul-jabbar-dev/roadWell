// The office duty of drivers: off until it is turned on, the right shift also at night, overtime, trips beside it, and a forgotten check-out.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

const PORT = 3219, BASE = `http://localhost:${PORT}`, HOUR = 3_600_000, MIN = 60_000;
let tmp, proc, env, db, shiftAt, overtime;
const T = {}, U = {};
async function call(method, p, token, body) {
  const res = await fetch(`${BASE}/api${p}`, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
}
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[0]} ${a[1]}: ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const no = async (status, ...a) => { const r = await call(...a); assert.equal(r.status, status, `${a[0]} ${a[1]}: ${JSON.stringify(r.data)}`); return r.data; };
const login = async (email) => (await call('POST', '/auth/login', null, { email, password: 'password123' })).data.token;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const person = async (key, role, extra = {}) => { U[key] = (await ok('POST', '/admin/users', T.boss, { name: `${key} person`, email: `${key}@demo.test`, password: 'password123', role, ...extra })).id; T[key] = await login(`${key}@demo.test`); };
const at = (day, time) => new Date(`2026-03-${day}T${time}:00`).getTime();
const DAY = { name: 'Day', from: '08:00', to: '17:00' }, NIGHT = { name: 'Night', from: '22:00', to: '06:00' };
const report = async (token = T.boss, q = '') => (await ok('GET', `/admin/duty${q}`, token)).drivers;

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'routewell-duty-'));
  env = { ...process.env, DB_FILE: path.join(tmp, 't.sqlite'), PORT: String(PORT), JWT_SECRET: 'test-secret', ROAD_URL: '' };
  delete env.DATABASE_URL; delete env.SUPABASE_URL;
  execFileSync('node', ['src/seed.js'], { env, stdio: 'ignore' });
  proc = spawn('node', ['src/index.js'], { env, stdio: 'ignore' });
  let up = false;
  for (let i = 0; i < 80 && !up; i++) { try { up = (await fetch(`${BASE}/readyz`)).ok; } catch { /* retry */ } if (!up) await wait(100); }
  assert.ok(up, 'server did not start');
  db = new Database(env.DB_FILE);
  Object.assign(process.env, { DB_FILE: path.join(tmp, 'own.sqlite'), JWT_SECRET: 'x' }); delete process.env.DATABASE_URL;
  await import('../src/api.js'); // first, as in the server: these files need each other
  ({ shiftAt, overtime } = await import('../src/duty.js'));
  T.boss = await login('admin@demo.test');
  for (const key of ['d1', 'd2', 'd3']) await person(key, 'driver');
  await person('rider2', 'rider');
  T.owner = await login('owner@demo.test');
  await ok('POST', '/super/orgs', T.owner, { name: 'Other', base: { name: 'B', lat: 22.36, lng: 91.78 }, max_buses: 2, admin: { name: 'Other admin', email: 'admin@o.test', password: 'password123' } });
  T.other = await login('admin@o.test');
});
after(() => { proc?.kill(); db?.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('the shift that a check-in is for, also at night and between two', () => {
  const name = (list, ...t) => { const s = shiftAt(list, at(...t)); return s && `${s.name} ${s.day.slice(8)}`; };
  assert.equal(shiftAt([], at(10, '08:00')), null);
  for (const [t, want] of [[[10, '07:40'], 'Day 10'], [[10, '09:15'], 'Day 10'], [[10, '14:30'], 'Day 10'], [[10, '21:30'], 'Night 10'], [[10, '23:50'], 'Night 10'], [[11, '00:20'], 'Night 10'], [[11, '05:00'], 'Night 10']]) assert.equal(name([DAY, NIGHT], ...t), want, t.join(' '));
  const LATE = { name: 'Evening', from: '16:00', to: '23:59' };
  for (const [t, want] of [['12:30', 'Day 10'], ['15:30', 'Evening 10'], ['17:20', 'Evening 10']]) assert.equal(name([DAY, LATE], 10, t), want, t);
  assert.equal(name([DAY], 10, '20:00'), 'Day 10', 'extra work after the day');
  assert.equal(name([DAY], 11, '02:00'), 'Day 10');
  const night = shiftAt([NIGHT], at(10, '22:10'));
  assert.deepEqual([night.from, night.to], [at(10, '22:00'), at(11, '06:00')]);
  assert.equal(overtime({ in_at: at(10, '21:50'), out_at: at(11, '07:30'), plan_to: night.to }), 90 * MIN);
  assert.equal(overtime({ in_at: at(10, '20:00'), out_at: at(10, '21:00'), plan_to: at(10, '17:00') }), HOUR, 'all of it');
  assert.equal(overtime({ in_at: at(10, '08:00'), out_at: at(10, '15:00'), plan_to: at(10, '17:00') }), 0);
  assert.equal(overtime({ in_at: 0, out_at: HOUR, plan_to: null }), null);
});

test('it is off until the company turns it on', async () => {
  const me = await ok('GET', '/me', T.d1);
  assert.equal(me.org.duty, false); assert.equal('duty' in me, false);
  await no(409, 'POST', '/driver/duty', T.d1, { on: true });
  await no(403, 'PATCH', '/admin/org', T.d1, { duty: { on: true, shifts: [] } });
  await no(400, 'PATCH', '/admin/org', T.boss, { duty: { on: true, shifts: [{ name: 'X', from: '08:00', to: '08:00' }] } });
  await no(400, 'PATCH', '/admin/org', T.boss, { duty: { on: true, shifts: [DAY, DAY] } });
  await ok('PATCH', '/admin/org', T.boss, { duty: { on: true, shifts: [DAY, NIGHT] } });
  assert.deepEqual((await ok('GET', '/admin/org', T.boss)).duty, { on: true, shifts: [DAY, NIGHT], checkout: null });
  await ok('PATCH', '/admin/org', T.boss, { costs: false });
  assert.equal((await ok('GET', '/admin/org', T.boss)).duty.on, true, 'another setting leaves it');
  assert.deepEqual((await ok('GET', '/me', T.d1)).duty, { since: null });
  assert.equal((await ok('GET', '/me', T.rider2)).duty, undefined);
  assert.equal((await ok('GET', '/me', T.other)).org.duty, false);
});

test('in, out, and who sees it', async () => {
  await no(403, 'POST', '/driver/duty', T.rider2, { on: true });
  const [a, b] = await Promise.all([ok('POST', '/driver/duty', T.d1, { on: true }), ok('POST', '/driver/duty', T.d1, { on: true })]);
  assert.ok(a.since && a.since === b.since, 'pressed twice is one duty');
  assert.ok(['Day', 'Night'].includes(a.shift));
  let [r] = await report();
  assert.equal(r.name, 'd1 person'); assert.equal(r.since, a.since);
  assert.deepEqual(await ok('POST', '/driver/duty', T.d1, { on: false }), { since: null });
  await ok('POST', '/driver/duty', T.d1, { on: false });
  [r] = await report();
  assert.equal(r.since, null); assert.equal(r.list.length, 1); assert.equal(r.list[0].forgot, false);
  assert.deepEqual(await report(T.other), []);
  await no(403, 'GET', '/admin/duty', T.d1);
  await no(404, 'PATCH', `/admin/duty/${r.list[0].id}`, T.other, { in_at: Date.now() - HOUR, out_at: Date.now() - MIN });
});

/** A trip that was given a while ago: no position of a trip is from before it. */
const begunAt = (id, at) => db.prepare('UPDATE dispatches SET created_at = ?, start_at = ? WHERE id = ?').run(at, at, id);
test('a trip begins the duty by itself, is never held up, and no check-out while it runs', async () => {
  const bus = (await ok('GET', '/buses', T.boss)).find((b) => !b.trip), [route] = await ok('GET', '/routes', T.boss);
  const { id } = await ok('POST', '/admin/trips', T.boss, { route_id: route.id, bus_id: bus.busId, driver_id: U.d2, direction: 'incoming', start_at: Date.now(), audience: 'all', note: '' });
  assert.deepEqual((await ok('GET', '/me', T.d2)).duty, { since: null }, 'given a trip is not yet working');
  begunAt(id, Date.now() - 20 * MIN);
  const fix = (ago) => ({ k: 'fix', trip: id, ts: Date.now() - ago, lat: route.stops[0].lat, lng: route.stops[0].lng, speed: 5, accuracy: 10 });
  await ok('POST', '/driver/sync', T.d2, { sentAt: Date.now(), items: [fix(20 * MIN), fix(MIN), fix(0)] });
  await wait(300);
  const since = (await ok('GET', '/me', T.d2)).duty.since;
  assert.ok(Math.abs(since - (Date.now() - 20 * MIN)) < 5000, 'from the first position on, also when it came late');
  assert.equal((await no(409, 'POST', '/driver/duty', T.d2, { on: false })).code, 'duty_trip');
  await ok('POST', '/driver/sync', T.d2, { sentAt: Date.now(), items: [{ k: 'end', trip: id, ts: Date.now() }] });
  await wait(300);
  await ok('POST', '/driver/duty', T.d2, { on: false });
  const r = (await report()).find((x) => x.id === U.d2);
  assert.equal(r.list[0].auto, true);
  assert.ok(Math.abs(r.drove - 20 * MIN) < 5000 && r.ms >= r.drove, `${r.drove} of ${r.ms}`);
});

test('a forgotten check-out ends by itself with the shift, and the office puts it right', async () => {
  const day = new Date(Date.now() - 2 * 24 * HOUR); day.setHours(8, 5, 0, 0);
  const start = day.getTime(), end = new Date(day).setHours(17, 0, 0, 0), date = day.toLocaleDateString('en-CA'), month = `?month=${date.slice(0, 7)}`;
  db.prepare("INSERT INTO duties (org_id, driver_id, day, shift, plan_from, plan_to, in_at) SELECT org_id, id, ?, 'Day', ?, ?, ? FROM users WHERE id = ?").run(date, start - 5 * MIN, end, start, U.d3);
  assert.deepEqual((await ok('GET', '/me', T.d3)).duty, { since: null });
  let r = (await report(T.boss, month)).find((x) => x.id === U.d3);
  assert.equal(r.forgot, 1); assert.equal(r.ms, end - start); assert.equal(r.over, 0);
  const [{ id }] = r.list, fix = (body) => ['PATCH', `/admin/duty/${id}`, T.boss, body];
  await no(400, ...fix({ in_at: start, out_at: start }));
  await no(400, ...fix({ in_at: start, out_at: null }));
  await no(400, ...fix({ in_at: start, out_at: Date.now() + HOUR }));
  await no(400, ...fix({ in_at: start, out_at: end, shift: 'Nothing' }));
  await ok(...fix({ in_at: start, out_at: end + 2 * HOUR }));
  r = (await report(T.boss, month)).find((x) => x.id === U.d3);
  assert.deepEqual([r.forgot, r.over, r.days], [0, 2 * HOUR, 1]);
  await ok(...fix({ in_at: start, out_at: end + 2 * HOUR, shift: null }));
  assert.equal((await report(T.boss, month)).find((x) => x.id === U.d3).over, null);
  assert.match(JSON.stringify(await ok('GET', '/admin/activity', T.boss)), /Changed the duty of d3 person/);
});

// A trip of its own vehicle for a driver: { id, route, busId }.
async function tripFor(key, start = Date.now()) {
  const [route] = await ok('GET', '/routes', T.boss);
  const { id: busId } = await ok('POST', '/admin/buses', T.boss, { name: `Bus ${key}`, plate: `TEST-${key}` });
  const { id } = await ok('POST', '/admin/trips', T.boss, { route_id: route.id, bus_id: busId, driver_id: U[key], direction: 'incoming', start_at: start, audience: 'all', note: '' });
  return { id, route, busId };
}
const fixOf = (trip, ts) => ({ k: 'fix', trip: trip.id, ts, lat: trip.route.stops[0].lat, lng: trip.route.stops[0].lng, speed: 5, accuracy: 10 });
const dutiesOf = (key) => db.prepare('SELECT * FROM duties WHERE driver_id = ? ORDER BY in_at').all(U[key]);

test('positions that come after the check-out keep the trip inside the duty', async () => {
  await person('d5', 'driver');
  const t0 = Date.now();
  db.prepare('INSERT INTO duties (org_id, driver_id, day, in_at, out_at) SELECT org_id, id, ?, ?, ? FROM users WHERE id = ?').run(new Date(t0).toLocaleDateString('en-CA'), t0 - 40 * MIN, t0 - 30 * MIN, U.d5);
  const trip = await tripFor('d5');
  begunAt(trip.id, t0 - 35 * MIN);
  await ok('POST', '/driver/sync', T.d5, { sentAt: Date.now(), items: [fixOf(trip, t0 - 35 * MIN), fixOf(trip, t0 - 20 * MIN), fixOf(trip, t0 - 10 * MIN), { k: 'end', trip: trip.id, ts: t0 - 5 * MIN }] });
  await wait(400);
  const list = dutiesOf('d5');
  assert.equal(list.length, 1, 'no second duty');
  assert.ok(Math.abs(list[0].out_at - (t0 - 5 * MIN)) < 1000, 'until the end of the trip');
});

test('a forgotten check-out without a shift ends at the usual check-out that the office set', async () => {
  const { usualOut } = await import('../src/duty.js');
  assert.equal(usualOut(null, at(10, '09:00')), null);
  assert.equal(usualOut({ kind: 'time', at: '18:00' }, at(10, '09:00')), at(10, '18:00'));
  assert.equal(usualOut({ kind: 'time', at: '06:00' }, at(10, '21:00')), at(11, '06:00'), 'a night: the next morning');
  assert.equal(usualOut({ kind: 'hours', hours: 9 }, at(10, '09:30')), at(10, '18:30'));
  await no(400, 'PATCH', '/admin/org', T.boss, { duty: { on: true, shifts: [DAY, NIGHT], checkout: { kind: 'hours', hours: 30 } } });
  await ok('PATCH', '/admin/org', T.boss, { duty: { on: true, shifts: [DAY, NIGHT], checkout: { kind: 'hours', hours: 9 } } });
  assert.deepEqual((await ok('GET', '/admin/org', T.boss)).duty.checkout, { kind: 'hours', hours: 9 });
  await person('d4', 'driver');
  const start = Date.now() - 20 * HOUR;
  db.prepare('INSERT INTO duties (org_id, driver_id, day, in_at) SELECT org_id, id, ?, ? FROM users WHERE id = ?').run(new Date(start).toLocaleDateString('en-CA'), start, U.d4);
  assert.deepEqual((await ok('GET', '/me', T.d4)).duty, { since: null });
  const [d] = dutiesOf('d4');
  assert.deepEqual([d.out_at - d.in_at, d.forgot], [9 * HOUR, 1]);
  await ok('PATCH', '/admin/org', T.boss, { duty: { on: true, shifts: [DAY, NIGHT] } });
  assert.equal((await ok('GET', '/admin/org', T.boss)).duty.checkout, null, 'it can be taken away again');
});

test('a check-in that waited for the internet keeps its own time', async () => {
  // Without shifts: twelve hours ago can be in a day shift that is long over by now, and then the check-in is closed as a forgotten one.
  await ok('PATCH', '/admin/org', T.boss, { duty: { on: true, shifts: [] } });
  await person('d7', 'driver');
  const t = Date.now();
  assert.ok(Math.abs((await ok('POST', '/driver/duty', T.d7, { on: true, at: t - 10 * MIN })).since - (t - 10 * MIN)) < 50);
  await ok('POST', '/driver/duty', T.d7, { on: false });
  const late = (await ok('POST', '/driver/duty', T.d7, { on: true, at: t - 20 * HOUR })).since;
  assert.ok(late > dutiesOf('d7')[0].out_at, 'never before the last check-out');
  await ok('POST', '/driver/duty', T.d7, { on: false });
  db.prepare('DELETE FROM duties WHERE driver_id = ?').run(U.d7);
  assert.ok((await ok('POST', '/driver/duty', T.d7, { on: true, at: t - 20 * HOUR })).since >= t - 12 * HOUR - 1000, 'not too long ago');
  await ok('POST', '/driver/duty', T.d7, { on: false });
  assert.ok((await ok('POST', '/driver/duty', T.d7, { on: true, at: Date.now() + HOUR })).since <= Date.now(), 'not in the future');
  await ok('POST', '/driver/duty', T.d7, { on: false });
  // A trip checked them in by itself while their own check-in still waited on the phone.
  db.prepare('DELETE FROM duties WHERE driver_id = ?').run(U.d7);
  const trip = await tripFor('d7');
  await ok('POST', '/driver/sync', T.d7, { sentAt: Date.now(), items: [fixOf(trip, Date.now() - 5 * MIN), fixOf(trip, Date.now())] });
  await wait(300);
  assert.equal(dutiesOf('d7')[0].auto, 1);
  const pressed = Date.now() - 15 * MIN, me = await ok('POST', '/driver/duty', T.d7, { on: true, at: pressed });
  assert.equal(me.since, pressed);
  assert.equal(dutiesOf('d7')[0].auto, 0);
  await ok('POST', `/admin/trips/${trip.id}/end`, T.boss, {});
  await ok('PATCH', '/admin/org', T.boss, { duty: { on: true, shifts: [DAY, NIGHT] } });
});

test('right after a restart, a trip under way still holds the check-out', async () => {
  await person('d6', 'driver');
  await ok('POST', '/driver/duty', T.d6, { on: true });
  const trip = await tripFor('d6'), { created_at } = db.prepare('SELECT created_at FROM dispatches WHERE id = ?').get(trip.id);
  // What the server reads back after a restart: the trip's line in the log, but no position of it yet.
  db.prepare("INSERT INTO trip_log (org_id, bus_id, started, last_seen, driver_id, bus_name, plate) SELECT org_id, ?, ?, ?, id, 'Bus d6', 'TEST-d6' FROM users WHERE id = ?").run(trip.busId, created_at + 1, created_at + 1, U.d6);
  assert.equal((await no(409, 'POST', '/driver/duty', T.d6, { on: false })).code, 'duty_trip');
});

test('turned off: the office sees who is still on duty and checks them out first', async () => {
  await ok('POST', '/driver/duty', T.d1, { on: true });
  const off = { duty: { on: false, shifts: [DAY] } };
  assert.equal((await no(409, 'PATCH', '/admin/org', T.boss, off)).code, 'duty_open');
  assert.equal((await ok('GET', '/admin/org', T.boss)).duty.on, true, 'it stays on');
  await no(403, 'GET', '/admin/duty/open', T.d1);
  const { list } = await ok('GET', '/admin/duty/open', T.boss);
  assert.deepEqual(list.map((d) => d.name).sort(), ['d1 person', 'd6 person', 'd7 person']);
  assert.equal(list.find((d) => d.name === 'd6 person').driving, true);
  assert.equal(list.find((d) => d.name === 'd1 person').driving, false);
  await no(404, 'POST', `/admin/duty/${list[0].id}/out`, T.other);
  for (const d of list) await ok('POST', `/admin/duty/${d.id}/out`, T.boss);
  assert.deepEqual((await ok('GET', '/admin/duty/open', T.boss)).list, []);
  assert.match(JSON.stringify(await ok('GET', '/admin/activity', T.boss)), /Checked out d1 person/);
  await ok('PATCH', '/admin/org', T.boss, off);
});

test('turned off again: nothing is asked, nothing is lost', async () => {
  await ok('PATCH', '/admin/org', T.boss, { duty: { on: false, shifts: [DAY] } });
  assert.equal('duty' in (await ok('GET', '/me', T.d1)), false);
  assert.ok((await report()).length > 0);
  // A duty that was left open anyway: the driver can still end it.
  db.prepare('INSERT INTO duties (org_id, driver_id, day, in_at) SELECT org_id, id, ?, ? FROM users WHERE id = ?').run(new Date().toLocaleDateString('en-CA'), Date.now() - HOUR, U.d1);
  assert.deepEqual(await ok('POST', '/driver/duty', T.d1, { on: false }), { since: null });
  await no(409, 'POST', '/driver/duty', T.d1, { on: false });
});
