// The office duty of drivers: off until it is turned on, the right shift also at night, overtime, trips beside it, and a forgotten check-out.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

const PORT = 3196, BASE = `http://localhost:${PORT}`, HOUR = 3_600_000, MIN = 60_000;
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
  assert.deepEqual((await ok('GET', '/admin/org', T.boss)).duty, { on: true, shifts: [DAY, NIGHT] });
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

test('a trip begins the duty by itself, is never held up, and no check-out while it runs', async () => {
  const bus = (await ok('GET', '/buses', T.boss)).find((b) => !b.trip), [route] = await ok('GET', '/routes', T.boss);
  const { id } = await ok('POST', '/admin/trips', T.boss, { route_id: route.id, bus_id: bus.busId, driver_id: U.d2, direction: 'incoming', start_at: Date.now(), audience: 'all', note: '' });
  assert.deepEqual((await ok('GET', '/me', T.d2)).duty, { since: null }, 'given a trip is not yet working');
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

test('turned off again: nothing is asked, nothing is lost', async () => {
  await ok('PATCH', '/admin/org', T.boss, { duty: { on: false, shifts: [DAY] } });
  assert.equal('duty' in (await ok('GET', '/me', T.d1)), false);
  assert.ok((await report()).length > 0);
});
