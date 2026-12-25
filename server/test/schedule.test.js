// Schedules that must not overlap, trips that run over their time, and trips that nobody ended.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

const PORT = 3190, BASE = `http://localhost:${PORT}`, MIN = 60_000, HOUR = 60 * MIN;
let tmp, proc, db, S_;
const T = {}, U = {}, S = {}, bus = {};
async function call(method, p, token, body) {
  const res = await fetch(`${BASE}/api${p}`, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
}
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[0]} ${a[1]}: ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const no = async (status, ...a) => { const r = await call(...a); assert.equal(r.status, status, `${a[0]} ${a[1]}: ${JSON.stringify(r.data)}`); return r.data; };
const login = async (email) => (await call('POST', '/auth/login', null, { email, password: 'password123' })).data.token;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, fn) => { for (let i = 0; i < 80; i++) { const x = await fn(); if (x) return x; await wait(50); } assert.fail(`never: ${what}`); };
const two = (n) => String(n).padStart(2, '0');
const at = (ms) => { const d = new Date(Date.now() + ms); return { date: `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, time: `${two(d.getHours())}:${two(d.getMinutes())}` }; };
const planning = (token = T.boss) => ok('GET', '/admin/planning', token);
const runOf = async (plan) => (await planning()).runs.find((r) => r.planId === plan);
const body = (more) => ({ name: 'Plan', route_id: S.route, days: '0123456', departure: at(10 * MIN).time, ...more });
const plan = async (more) => (await ok('POST', '/admin/plans', T.boss, body(more))).id;
const drop = async (...ids) => { for (const x of ids) await ok('DELETE', `/admin/plans/${x}`, T.boss); };
const tripOf = async (b) => (await ok('GET', '/buses', T.boss)).find((x) => x.busId === b).trip;
const rule = (overlap) => ok('PUT', '/admin/rules', T.boss, { overlap });

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'routewell-schedule-'));
  const env = { ...process.env, DB_FILE: path.join(tmp, 't.sqlite'), FILES_DIR: path.join(tmp, 'files'), PORT: String(PORT), JWT_SECRET: 'test-secret', ROAD_URL: '', PLAN_TICK_MS: '150' };
  for (const k of ['DATABASE_URL', 'SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'S3_ENDPOINT']) delete env[k];
  execFileSync('node', ['src/seed.js'], { env, stdio: 'ignore' });
  db = new Database(env.DB_FILE); // two schedules from before the server went to sleep: one left 20 minutes ago, one 2 hours ago
  const { id: org } = db.prepare("SELECT o.id FROM organizations o JOIN users u ON u.org_id = o.id WHERE u.email = 'admin@demo.test'").get(), { id: line } = db.prepare('SELECT id FROM routes WHERE org_id = ?').get(org);
  for (const [name, ago] of [['Slept', 20], ['Slept long', 120]]) S[name] = Number(db.prepare("INSERT INTO trip_plans (org_id, route_id, name, days, departure, created_at) VALUES (?,?,?,'0123456',?,?)").run(org, line, name, at(-ago * MIN).time, Date.now() - 24 * HOUR).lastInsertRowid);
  proc = spawn('node', ['src/index.js'], { env, stdio: 'ignore' });
  let up = false;
  for (let i = 0; i < 50 && !up; i++) { try { up = (await fetch(`${BASE}/readyz`)).ok; } catch { /* retry */ } if (!up) await wait(100); }
  assert.ok(up, 'server did not start');
  T.boss = await login('admin@demo.test');
  const way = { depot: { name: 'Depot', lat: 23.93, lng: 90.38 }, stops: [{ name: 'Mid', lat: 23.9, lng: 90.35 }] };
  S.route = (await ok('POST', '/admin/routes', T.boss, { name: 'North line', ...way })).id;
  S.back = (await ok('POST', '/admin/routes', T.boss, { name: 'West line', ...way })).id;
  for (const k of ['one', 'two', 'three']) bus[k] = (await ok('POST', '/admin/buses', T.boss, { name: `Bus ${k}`, plate: `P-${k}` })).id;
  for (const k of ['driver1', 'driver2', 'driver3']) {
    U[k] = (await ok('POST', '/admin/users', T.boss, { name: `${k} person`, email: `${k}@demo.test`, password: 'password123', role: 'driver' })).id;
    T[k] = await login(`${k}@demo.test`);
  }
  Object.assign(process.env, { DB_FILE: path.join(tmp, 'pure.sqlite'), ROAD_URL: '' });
  for (const k of ['DATABASE_URL', 'SUPABASE_URL']) delete process.env[k];
  S_ = await import('../src/schedule.js');
});
after(() => { db?.close(); proc?.kill(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('two weekly schedules: the same time, next to each other, across midnight, and only within their dates', () => {
  const a = { bus_id: 1, driver: 7, days: '1', departure: '08:00', length: 60 * MIN }, gap = 10 * MIN, day = '2026-12-01'; // a Tuesday
  const b = (more) => S_.clash(a, { bus_id: 1, driver: 8, days: '1', departure: '08:30', length: 60 * MIN, ...more }, gap, day);
  assert.deepEqual(b(), { what: ['bus'], date: '2026-12-07' }, 'the next Monday');
  assert.deepEqual(b({ driver: 7 }).what, ['bus', 'driver']);
  assert.equal(b({ days: '2' }), null, 'another day');
  assert.equal(b({ bus_id: 2 }), null, 'another bus and driver');
  assert.equal(b({ bus_id: null, driver: null }), null, 'not chosen yet');
  assert.deepEqual(b({ bus_id: null, driver: 7 }).what, ['driver']);
  assert.ok(b({ departure: '09:05' }), 'less than the gap after it');
  assert.equal(b({ departure: '09:10' }), null, 'just enough');
  assert.equal(b({ departure: '06:50' }), null, 'before it, with the gap');
  assert.ok(b({ departure: '06:55' }));
  const night = { bus_id: 1, driver: null, days: '6', departure: '23:30', length: 90 * MIN }, early = { ...night, days: '0', departure: '00:45', length: 30 * MIN };
  assert.equal(S_.clash(night, early, gap, day).date, '2026-12-05', 'from Saturday to Sunday');
  assert.equal(S_.clash(early, night, gap, day).date, '2026-12-06', 'and the other way round');
  assert.equal(S_.clash(night, { ...early, days: '1' }, gap, day), null);
  assert.equal(b({ from_date: '2027-01-01' }).date, '2027-01-04');
  assert.equal(b({ until_date: '2026-12-06' }), null, 'over before the next Monday');
  assert.equal(S_.clash(night, { ...early, from_date: '2026-12-13', until_date: '2026-12-13' }, gap, day).date, '2026-12-12', 'one day only, on the day after');
});

test('one late trip shows on everything behind it, until there is time enough', () => {
  const run = (name, from, bus, driver, long = 60) => ({ name, from: from * MIN, to: (from + long) * MIN, busId: bus, driverId: driver });
  const [a, b, c, d] = [run('a', 60, 1, 1), run('b', 130, 1, 2), run('c', 200, 3, 2), run('d', 400, 1, 1)];
  const late = S_.forecast([d, c, b, a], [{ busId: 1, driverId: 9, until: 100 * MIN, name: 'before' }]);
  assert.deepEqual(late.get(a), { leaves: 100 * MIN, what: 'bus', behind: 'before' });
  assert.deepEqual(late.get(b), { leaves: 160 * MIN, what: 'bus', behind: 'a' });
  assert.deepEqual(late.get(c), { leaves: 220 * MIN, what: 'driver', behind: 'b' });
  assert.equal(late.get(d), undefined, 'it has caught up');
  assert.equal(S_.forecast([a], [{ busId: 1, driverId: 9, until: 63 * MIN, name: 'before' }]).size, 0, 'three minutes are no news');
});

test('what should have left while the server slept is not forgotten, up to an hour', async () => {
  const run = await runOf(S.Slept);
  assert.deepEqual([run.state, run.note], ['waiting', 'Choose a bus']);
  assert.ok(run.startAt < Date.now());
  assert.ok(!((await runOf(S['Slept long']))?.startAt < Date.now()), 'two hours are too late');
  await drop(S.Slept, S['Slept long']);
});

test('a schedule that needs a bus or driver at the time of another is refused, with the reason', async () => {
  const time = at(5 * HOUR).time, first = await plan({ name: 'First', departure: time, bus_id: bus.one, driver_id: U.driver1 });
  const why = (await no(409, 'POST', '/admin/plans', T.boss, body({ name: 'Second', departure: time, bus_id: bus.one }))).error;
  assert.match(why, /^Bus one already has “First” then: .* to about .*\. Choose another time, bus or driver\.$/);
  await no(409, 'POST', '/admin/plans', T.boss, body({ departure: time, driver_id: U.driver1 }));
  const second = await plan({ name: 'Second', departure: time, bus_id: bus.two, driver_id: U.driver2 });
  await no(409, 'PATCH', `/admin/plans/${second}`, T.boss, { bus_id: bus.one });
  assert.equal(db.prepare('SELECT bus_id FROM trip_plans WHERE id = ?').get(second).bus_id, bus.two, 'nothing was changed');
  await ok('PATCH', `/admin/plans/${second}`, T.boss, { bus_id: bus.one, status: 'paused' });
  await no(409, 'PATCH', `/admin/plans/${second}`, T.boss, { status: 'active' });
  await ok('PATCH', `/admin/plans/${first}`, T.boss, { name: 'First of all' });
  // Both at the same moment: one of them.
  const both = await Promise.all([1, 2].map((n) => call('POST', '/admin/plans', T.boss, body({ name: `Same ${n}`, departure: time, bus_id: bus.three }))));
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409]);
  await drop(first, second, both.find((r) => r.status === 201).data.id);
});

test('the rule can be a warning or off, and what overlaps already is shown and can be renamed', async () => {
  const time = at(5 * HOUR).time, first = await plan({ name: 'First', departure: time, bus_id: bus.one });
  await rule({ level: 'warn' });
  const made = await ok('POST', '/admin/plans', T.boss, body({ name: 'Second', departure: time, bus_id: bus.one }));
  assert.match(made.warning, /already has “First”/);
  assert.deepEqual((await planning()).plans.map((p) => p.clash).sort(), ['First', 'Second']);
  await rule({ level: 'stop' });
  await ok('PATCH', `/admin/plans/${made.id}`, T.boss, { name: 'Second, new name' });
  await no(409, 'PATCH', `/admin/plans/${made.id}`, T.boss, { departure: at(5 * HOUR + 2 * MIN).time });
  await ok('PATCH', `/admin/plans/${made.id}`, T.boss, { departure: at(9 * HOUR).time });
  assert.deepEqual((await planning()).plans.map((p) => p.clash), [null, null]);
  await rule({ level: 'off' });
  await ok('PATCH', `/admin/plans/${made.id}`, T.boss, { departure: time });
  await rule({ level: 'stop' });
  await drop(first, made.id);
});

test('one day only: not onto a bus or driver that is planned or on the road then', async () => {
  const soon = at(3 * HOUR).time, a = await plan({ name: 'A', departure: soon, bus_id: bus.one, driver_id: U.driver1 }), b = await plan({ name: 'B', departure: soon });
  const run = (await runOf(b)).id;
  assert.match((await no(409, 'PATCH', `/admin/runs/${run}`, T.boss, { bus_id: bus.one })).error, /^Bus one has “A” then, .* Choose another one\.$/);
  await no(409, 'PATCH', `/admin/runs/${run}`, T.boss, { driver_id: U.driver1 });
  await ok('PATCH', `/admin/runs/${run}`, T.boss, { bus_id: bus.two });
  await ok('PATCH', `/admin/runs/${(await runOf(a)).id}`, T.boss, { state: 'skipped' });
  await ok('PATCH', `/admin/runs/${run}`, T.boss, { driver_id: U.driver1 });
  await no(409, 'PATCH', `/admin/runs/${(await runOf(a)).id}`, T.boss, { state: 'waiting' });
  await drop(a, b);
});

test('a trip made by hand leaves what is planned alone, except when it is that trip', async () => {
  const p = await plan({ name: 'Planned', departure: at(50 * MIN).time, bus_id: bus.one, driver_id: U.driver1 });
  const trip = { route_id: S.back, bus_id: bus.one, driver_id: U.driver2, expected_end: Date.now() + 2 * HOUR };
  assert.match((await no(409, 'POST', '/admin/trips', T.boss, trip)).error, /^Bus one is planned for Planned, /);
  assert.match((await no(409, 'POST', '/admin/trips', T.boss, { ...trip, bus_id: bus.two, driver_id: U.driver1 })).error, /^driver1 person is planned for Planned, /);
  const fit = await ok('POST', '/admin/trips/check', T.boss, { route_id: S.back, expected_end: Date.now() + 2 * HOUR });
  assert.deepEqual([fit.buses.find((b) => b.id === bus.one).level, fit.buses.find((b) => b.id === bus.two).level], ['stop', 'ok']);
  assert.equal((await ok('POST', '/admin/trips/check', T.boss, { route_id: S.back, running: true, expected_end: Date.now() + 2 * HOUR })).buses.find((b) => b.id === bus.one).level, 'warn', 'for a trip on the road it is only a warning');
  const { id } = await ok('POST', '/admin/trips', T.boss, { ...trip, expected_end: Date.now() + 20 * MIN }); // back in time
  await ok('POST', `/admin/trips/${id}/end`, T.boss);
  await ok('POST', '/driver/trips', T.driver1, { route_id: S.route, bus_id: bus.one, direction: 'incoming' }); // the driver begins the planned one early
  const run = await until('it is the planned one', async () => { const r = await runOf(p); return r.state === 'started' && r; });
  assert.equal(run.tripId, (await tripOf(bus.one)).id);
  await ok('POST', `/admin/trips/${run.tripId}/end`, T.boss);
  await drop(p);
});

test('a shuttle: the same bus and route again soon is a trip of its own, after the one before', async () => {
  await rule({ level: 'off' });
  const a = await plan({ name: 'A', departure: at(5 * MIN).time, bus_id: bus.one, driver_id: U.driver1 }), b = await plan({ name: 'B', departure: at(25 * MIN).time, bus_id: bus.one, driver_id: U.driver1 });
  const first = await until('the first', async () => { const r = await runOf(a); return r.state === 'started' && r; });
  await wait(500);
  const second = await runOf(b);
  assert.deepEqual([second.state, second.note], ['waiting', ''], 'it waits, and that is no problem');
  assert.equal(second.problem?.kind, 'late', 'but it will be late, and that is said');
  assert.ok(second.leaves > second.startAt);
  await ok('POST', `/admin/trips/${first.tripId}/end`, T.boss);
  const now = await until('the second', async () => { const r = await runOf(b); return r.state === 'started' && r; });
  assert.notEqual(now.tripId, first.tripId);
  await ok('POST', `/admin/trips/${now.tripId}/end`, T.boss);
  await rule({ level: 'stop' });
  await drop(a, b);
});

test('a run waits for a bus that is still on the road, and starts when it is back', async () => {
  const { id } = await ok('POST', '/admin/trips', T.boss, { route_id: S.back, bus_id: bus.one, driver_id: U.driver2 });
  const p = await plan({ departure: at(10 * MIN).time, bus_id: bus.two, driver_id: U.driver1 }).then(async (x) => { const r = await until('started', async () => { const y = await runOf(x); return y.state === 'started' && y; }); await ok('POST', `/admin/trips/${r.tripId}/end`, T.boss); return x; });
  const run = (await runOf(p)).id, set = (start) => db.prepare("UPDATE planned_runs SET state = 'waiting', trip_id = NULL, note = '', bus_id = ?, start_at = ? WHERE id = ?").run(bus.one, start, run);
  set(Date.now() - 90 * MIN); // later than a run is waited for otherwise
  const late = await until('says why', async () => { const r = await runOf(p); return r.note && r; });
  assert.deepEqual([late.state, late.note], ['waiting', 'Its bus is still on another trip']);
  await ok('POST', `/admin/trips/${id}/end`, T.boss);
  await wait(500);
  set(Date.now() - 20 * MIN);
  const run2 = await until('it starts', async () => { const r = await runOf(p); return r.state === 'started' && r; });
  await ok('POST', `/admin/trips/${run2.tripId}/end`, T.boss);
  await drop(p);
});

test('a trip that never began ends by itself, sooner when the next one waits for its bus', async () => {
  const trip = async (b, d) => (await ok('POST', '/admin/trips', T.boss, { route_id: S.back, bus_id: b, driver_id: d, start_at: Date.now() - 5 * HOUR, expected_end: Date.now() + MIN })).id;
  const idle = await trip(bus.two, U.driver2);
  await wait(500);
  assert.ok(await tripOf(bus.two), 'not before its time is long over');
  await ok('POST', `/admin/trips/${idle}/end`, T.boss);
  const old = (await ok('POST', '/admin/trips', T.boss, { route_id: S.back, bus_id: bus.two, driver_id: U.driver2, start_at: Date.now() - 5 * HOUR, expected_end: Date.now() - 3 * HOUR })).id;
  await until('it ended', async () => !(await tripOf(bus.two)));
  const row = db.prepare('SELECT * FROM dispatches WHERE id = ?').get(old);
  assert.equal(row.end_reason, 'idle');
  assert.ok(row.ended_at >= row.start_at);
  assert.ok((await ok('GET', '/admin/activity', T.boss)).some((a) => a.text === 'Ended a trip of Bus two that never began'));

  // Half an hour over: only when something waits.
  const over = (await ok('POST', '/admin/trips', T.boss, { route_id: S.back, bus_id: bus.two, driver_id: U.driver2, start_at: Date.now() - 3 * HOUR, expected_end: Date.now() - 45 * MIN })).id;
  await wait(400);
  assert.equal((await tripOf(bus.two)).id, over);
  await rule({ level: 'off' });
  const p = await plan({ departure: at(3 * MIN).time, bus_id: bus.two, driver_id: U.driver2 });
  const run = await until('the next one starts', async () => { const r = await runOf(p); return r.state === 'started' && r; });
  assert.notEqual(run.tripId, over);
  await ok('POST', `/admin/trips/${run.tripId}/end`, T.boss);
  await rule({ level: 'stop' });
  await drop(p);
});

test('the page of a day: trips and plans together, the week, and what a driver drives next', async () => {
  const p = await plan({ name: 'Evening', departure: at(4 * HOUR).time, bus_id: bus.one, driver_id: U.driver1 }), q = await plan({ name: 'Open', departure: at(5 * HOUR).time });
  const first = at(4 * HOUR).date, day = await ok('GET', `/admin/day?date=${first}`, T.boss), mine = day.items.find((x) => x.planId === p);
  assert.deepEqual([mine.name, mine.busName, mine.driverName, mine.state, mine.problem], ['Evening', 'Bus one', 'driver1 person', 'waiting', null]);
  assert.ok(mine.to > mine.from);
  const later = await ok('GET', `/admin/day?date=${at(2 * 24 * HOUR).date}`, T.boss), far = later.items.filter((x) => [p, q].includes(x.planId));
  assert.deepEqual(far.map((x) => [x.state, x.runId, x.problem]), [['planned', null, null], ['planned', null, null]]);
  assert.equal(day.days.length, 7);
  assert.equal(day.days[3].trips, 2);
  assert.ok(day.days.some((d) => d.problems), 'the open one of today');
  assert.deepEqual((await ok('GET', '/driver/next', T.driver1)).map((x) => [x.name, x.busName]), [['Evening', 'Bus one']]);
  // It says that it comes from a schedule, who made it and on which days it runs.
  const [next] = await ok('GET', '/driver/next', T.driver1), boss = (await ok('GET', '/me', T.boss)).name;
  assert.deepEqual([next.scheduled, next.by, typeof next.days], [true, boss, 'string']);
  // A day ahead shows what the schedules have for it, before any trip is made of it.
  const ahead = await ok('GET', `/board?date=${at(2 * 24 * HOUR).date}`, T.boss);
  assert.deepEqual(ahead.planned.filter((x) => x.name === 'Evening').map((x) => [x.busName, x.by]), [['Bus one', boss]]);
  assert.deepEqual(ahead.trips, []);
  assert.deepEqual(await ok('GET', '/driver/next', T.driver2), []);
  // The next one can be behind a day off: a page that asks for a week sees it too.
  const week = await ok('GET', '/driver/next?days=7', T.driver1);
  assert.ok(week.length > 1 && week.every((x, i) => !i || x.from >= week[i - 1].from));
  assert.ok(week.at(-1).from > Date.now() + 2 * 24 * HOUR);
  await no(400, 'GET', '/driver/next?days=70', T.driver1);
  await no(400, 'GET', '/admin/day?date=nonsense', T.boss);
  await no(403, 'GET', '/admin/day', T.driver1);
  await no(403, 'GET', '/driver/next', T.boss);
  await drop(p, q);
});

test('a deactivated vehicle leaves its schedules open and drives no trip', async () => {
  const p = await plan({ name: 'Left behind', bus_id: bus.three, departure: at(20 * HOUR).time });
  await ok('PUT', `/admin/buses/${bus.three}/active`, T.boss, { active: false });
  const of = async () => (await planning()).plans.find((x) => x.id === p);
  assert.equal((await of()).busId, null);
  await no(400, 'PATCH', `/admin/plans/${p}`, T.boss, { bus_id: bus.three });
  await no(400, 'POST', '/admin/trips', T.boss, { route_id: S.route, bus_id: bus.three, driver_id: U.driver3 });
  await ok('PUT', `/admin/buses/${bus.three}/active`, T.boss, { active: true });
  await ok('PATCH', `/admin/plans/${p}`, T.boss, { bus_id: bus.three });
  const trip = (await ok('POST', '/admin/trips', T.boss, { route_id: S.route, bus_id: bus.three, driver_id: U.driver3 })).id;
  await no(409, 'PUT', `/admin/buses/${bus.three}/active`, T.boss, { active: false });
  await ok('POST', `/admin/trips/${trip}/end`, T.boss);
  await drop(p);
});
