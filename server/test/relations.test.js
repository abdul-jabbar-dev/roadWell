// How routes, vehicles, drivers, riders, parcels and trips belong together: rules, reasons, changes on the road, and who did what.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

const PORT = 3177, BASE = `http://localhost:${PORT}`, HOUR = 3_600_000;
let tmp, proc, db, env;
const T = {}, U = {}, S = {}, bus = {}, type = {};
async function call(method, p, token, body) {
  const res = await fetch(`${BASE}/api${p}`, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
}
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[0]} ${a[1]}: ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const no = async (status, ...a) => { const r = await call(...a); assert.equal(r.status, status, `${a[0]} ${a[1]}: ${JSON.stringify(r.data)}`); assert.notEqual(r.data?.error, 'Invalid input', `${a[1]}: ${r.data?.details}`); return r.data; };
const login = async (email) => (await call('POST', '/auth/login', null, { email, password: 'password123' })).data.token;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const person = async (key, role, extra = {}) => {
  U[key] = (await ok('POST', '/admin/users', T.boss, { name: `${key} person`, email: `${key}@demo.test`, password: 'password123', role, ...extra })).id;
  T[key] = await login(`${key}@demo.test`);
};
const start = async (b, d, more = {}) => (await ok('POST', '/admin/trips', T.boss, { route_id: S.route, bus_id: bus[b], driver_id: U[d], ...more })).id;
const end = (id) => call('POST', `/admin/trips/${id}/end`, T.boss);
const live = async (b, token = T.boss) => (await ok('GET', '/buses', token)).find((x) => x.busId === bus[b]);
const parcel = async (more = {}) => (await ok('POST', '/admin/parcels', T.boss, { item: 'Books', weight_kg: 40, sender_name: 'Store', receiver_name: 'Rahim', receiver_phone: '01711111111', pickup: 'Depot', dropoff: 'Mid', ...more })).id;
const parcelNow = async (id) => (await ok('GET', '/admin/parcels', T.boss)).find((p) => p.id === id);
const rules = (body) => ok('PUT', '/admin/rules', T.boss, body);
const routeRules = (body, route = S.route) => ok('PUT', `/admin/routes/${route}/rules`, T.boss, body);
const paper = (kind, owner, until) => db.prepare('INSERT INTO files (org_id,kind,bus_id,user_id,name,type,size,title,until_at,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
  .run(S.org, kind, kind === 'bus_paper' ? owner : null, kind === 'person_paper' ? owner : null, `x${Math.random()}`, 'image/png', 1, 'Fitness', until, Date.now());
const said = async (q = '') => (await ok('GET', `/admin/activity${q}`, T.boss)).map((a) => a.text);

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'routewell-relations-'));
  env = { ...process.env, DB_FILE: path.join(tmp, 't.sqlite'), FILES_DIR: path.join(tmp, 'files'), PORT: String(PORT), JWT_SECRET: 'test-secret', ROAD_URL: '' };
  for (const k of ['DATABASE_URL', 'SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'S3_ENDPOINT']) delete env[k];
  execFileSync('node', ['src/seed.js'], { env, stdio: 'ignore' });
  await run();
  db = new Database(env.DB_FILE);
  T.boss = await login('admin@demo.test');
  T.owner = await login('owner@demo.test');
  S.org = db.prepare("SELECT org_id FROM users WHERE email = 'admin@demo.test'").get().org_id;
  db.prepare('UPDATE organizations SET max_buses = 50').run();
  for (const [key, name] of [['north', 'North'], ['south', 'South']]) S[key] = (await ok('POST', '/admin/branches', T.boss, { name, code: key.toUpperCase() })).id;
  const way = { depot: { name: 'Depot', lat: 23.93, lng: 90.38 }, stops: [{ name: 'Mid', lat: 23.9, lng: 90.35 }] };
  S.route = (await ok('POST', '/admin/routes', T.boss, { name: 'North line', branch_id: S.north, ...way })).id;
  S.other = (await ok('POST', '/admin/routes', T.boss, { name: 'South line', branch_id: S.south, ...way })).id;
  S.stop = (await ok('GET', '/routes', T.boss)).find((r) => r.id === S.route).stops[1].id;
  for (const [key, d] of Object.entries({
    big: { name: 'Big', category: 'mixed', seats: 12, load_kg: 200, needs: ['seats', 'cod'] }, small: { name: 'Small', category: 'mixed', seats: 2, load_kg: 50, needs: ['seats'] }, coach: { name: 'Coach', category: 'passenger', seats: 12, needs: ['seats'] },
  })) type[key] = (await ok('POST', '/admin/types', T.boss, d)).id;
  for (const [key, t, branch] of [['one', 'big', S.north], ['two', 'big', S.north], ['tiny', 'small', S.north], ['coach', 'coach', S.north], ['far', 'big', S.south]]) bus[key] = (await ok('POST', '/admin/buses', T.boss, { name: `Bus ${key}`, plate: `P-${key}`, type_id: type[t], branch_id: branch })).id;
  for (const k of ['driver1', 'driver2', 'driver3']) await person(k, 'driver', { branch_id: S.north });
  for (const k of ['rider1', 'rider2', 'rider3']) await person(k, 'rider', { branch_id: S.north });
  await person('desk', 'admin', { access: { level: 'dispatcher', branch_ids: [S.north] } });
  await person('southdesk', 'admin', { access: { level: 'branch', branch_ids: [S.south] } });
  await ok('POST', '/super/orgs', T.owner, { name: 'Other', base: { name: 'B', lat: 22.36, lng: 91.78 }, max_buses: 2, admin: { name: 'Other admin', email: 'admin@o.test', password: 'password123' } });
  T.other = await login('admin@o.test');
});
async function run() {
  proc = spawn('node', ['src/index.js'], { env, stdio: ['ignore', 'ignore', 'inherit'] });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`${BASE}/readyz`)).ok) return; } catch { /* retry */ } await wait(100); }
  assert.fail('server did not start');
}
after(() => { db?.close(); proc?.kill(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('the office sets the rules: off, warn or stop', async () => {
  const now = await ok('GET', '/admin/rules', T.boss);
  assert.deepEqual([now.vehicle_paper.level, now.rest.level, now.route.level], ['warn', 'off', 'stop']);
  await no(403, 'PUT', '/admin/rules', T.desk, { rest: { level: 'stop' } });
  assert.equal((await call('PUT', '/admin/rules', T.boss, { nonsense: { level: 'stop' } })).status, 400);
  assert.equal((await call('PUT', '/admin/rules', T.boss, { rest: { level: 'stop', value: -1 } })).status, 400);
  await rules({ rest: { level: 'warn', value: 45 } });
  assert.deepEqual((await ok('GET', '/admin/rules', T.boss)).rest, { level: 'warn', value: 45 });
  assert.equal((await ok('GET', '/admin/rules', T.other)).rest.level, 'off', 'another customer has its own');
  await rules({ rest: { level: 'off' } });
});

test('a check says beforehand what stands against a trip, and the trip follows the same rules', async () => {
  const check = (more = {}, token = T.boss) => ok('POST', '/admin/trips/check', token, { route_id: S.route, ...more });
  const of = (list, id) => list.find((x) => x.id === id);
  let c = await check();
  assert.equal(of(c.buses, bus.one).level, 'ok');
  assert.deepEqual([of(c.buses, bus.far).level, of(c.buses, bus.far).why.length], ['warn', 1], 'from another branch');
  assert.equal(of((await check({ type: 'parcel' })).buses, bus.coach).level, 'stop');
  assert.equal((await check({}, T.desk)).buses.some((b) => b.id === bus.far), false, 'a dispatcher sees the vehicles of the own branch');

  paper('bus_paper', bus.one, Date.now() - 1000);
  c = await check({ bus_id: bus.one, driver_id: U.driver1 });
  assert.deepEqual(c.checks.map((x) => [x.rule, x.level]), [['vehicle_paper', 'warn']]);
  assert.match(c.checks[0].text, /Fitness/);
  await end(await start('one', 'driver1')); // a warning does not stop it
  assert.ok((await said(`?kind=bus&id=${bus.one}`)).some((t) => /Fitness/.test(t)), 'but it is written down');
  await rules({ vehicle_paper: { level: 'stop' } });
  assert.match((await no(409, 'POST', '/admin/trips', T.boss, { route_id: S.route, bus_id: bus.one, driver_id: U.driver1 })).error, /Fitness/);
  await no(409, 'POST', '/driver/trips', T.driver1, { route_id: S.route, bus_id: bus.one, direction: 'incoming' });
  paper('bus_paper', bus.one, Date.now() + 1e10); // the new one counts
  await rules({ vehicle_paper: { level: 'warn' }, rest: { level: 'stop', value: 30 } });
  c = await check({ driver_id: U.driver1 });
  assert.deepEqual(c.checks.map((x) => [x.rule, x.level]), [['rest', 'stop']]);
  assert.equal(of(c.drivers, U.driver2).level, 'ok');
  await rules({ rest: { level: 'off' }, hours: { level: 'stop', value: 1 } });
  db.prepare('INSERT INTO dispatches (org_id,route_id,bus_id,driver_id,created_at,start_at,expected_end,ended_at) VALUES (?,?,?,?,?,?,?,?)').run(S.org, S.route, bus.two, U.driver3, Date.now() - 5 * HOUR, Date.now() - 5 * HOUR, Date.now() - 3 * HOUR, Date.now() - 3 * HOUR);
  assert.equal(of((await check()).drivers, U.driver3).level, 'stop');
  await rules({ hours: { level: 'off' } });
});

test('a route says what may drive on it', async () => {
  await no(400, 'PUT', `/admin/routes/${S.route}/rules`, T.boss, { types: [99999] });
  await no(400, 'PUT', `/admin/routes/${S.route}/rules`, T.boss, { drivers: [U.rider1] });
  await no(403, 'PUT', `/admin/routes/${S.route}/rules`, T.desk, { types: null });
  await no(404, 'PUT', `/admin/routes/${S.route}/rules`, T.southdesk, { types: null });
  await no(404, 'PUT', `/admin/routes/${S.route}/rules`, T.other, { types: null });
  await routeRules({ kinds: ['mixed', 'passenger'], types: [type.big], drivers: [U.driver1] });
  const go = (b, d, more) => call('POST', '/admin/trips', T.boss, { route_id: S.route, bus_id: bus[b], driver_id: U[d], ...more });
  assert.match((await go('coach', 'driver1')).data.error, /Coach/);
  assert.match((await go('one', 'driver2')).data.error, /driver2/);
  assert.match((await go('one', 'driver1', { type: 'parcel' })).data.error, /North line/);
  await rules({ route: { level: 'warn' } });
  const r = await go('coach', 'driver2');
  assert.equal(r.status, 201);
  await end(r.data.id);
  await rules({ route: { level: 'stop' } });
  const seen = (await ok('GET', '/routes', T.rider1)).find((x) => x.id === S.route);
  assert.deepEqual([seen.rules, seen.bill], [undefined, undefined], 'riders are not told the rules or the price');
  await routeRules({ kinds: null, types: null, drivers: null });
});

test('regular riders and parcels of a route get on by themselves', async () => {
  const put = (who, body, token = T.boss, route = S.route) => call('PUT', `/admin/routes/${route}/riders/${who}`, token, body);
  assert.equal((await put(U.rider1, { stop_id: S.stop })).status, 200);
  assert.equal((await put(U.rider2, { direction: 'outgoing' })).status, 200);
  assert.equal((await put(U.driver1, {})).status, 404, 'a driver is no rider');
  assert.equal((await put(U.rider3, { stop_id: 99999 })).status, 400);
  assert.equal((await put(U.rider3, {}, T.other)).status, 404);
  assert.equal((await put(U.rider3, {}, T.southdesk)).status, 404);
  const here = await parcel({ route_id: S.route, direction: 'incoming' }), back = await parcel({ route_id: S.route, direction: 'outgoing' }), heavy = await parcel({ route_id: S.route, weight_kg: 500 }), loose = await parcel();
  await no(400, 'POST', '/admin/parcels', T.boss, { item: 'x', weight_kg: 1, sender_name: 'a', receiver_name: 'b', receiver_phone: '01711111111', pickup: 'c', dropoff: 'd', route_id: 99999 });

  const quiet = await start('one', 'driver1', { type: 'mixed' });
  assert.deepEqual([(await live('one')).trip.seats.free, (await parcelNow(here)).status], [12, 'waiting'], 'only when the route says so');
  await end(quiet);
  await routeRules({ auto_seats: true, auto_parcels: true, members_only: true });
  const made = await ok('POST', '/admin/trips', T.boss, { route_id: S.route, bus_id: bus.one, driver_id: U.driver1, type: 'mixed' });
  assert.deepEqual([made.filled.seats, made.filled.parcels, made.filled.left.length], [1, 1, 1]);
  assert.match(made.filled.left[0], /heavy/);
  const map = await ok('GET', `/trips/${made.id}/seats`, T.boss), mine = map.seats.find((s) => s.booking);
  assert.deepEqual([mine.booking.name, mine.booking.stop], ['rider1 person', 'Mid']);
  assert.deepEqual([(await parcelNow(here)).tripId, (await parcelNow(back)).status, (await parcelNow(heavy)).status, (await parcelNow(loose)).status], [made.id, 'waiting', 'waiting', 'waiting']);
  await no(403, 'POST', `/trips/${made.id}/seat`, T.rider3, {});
  await ok('POST', `/trips/${made.id}/seat`, T.rider2, {});
  await end(made.id);
  await ok('POST', `/admin/parcels/${here}/unload`, T.boss);
  await ok('DELETE', `/admin/routes/${S.route}/riders/${U.rider2}`, T.boss);
  assert.deepEqual((await ok('GET', `/admin/routes/${S.route}/riders`, T.boss)).map((r) => [r.id, r.stopId]), [[U.rider1, S.stop]]);
  await routeRules({ auto_seats: false, auto_parcels: false, members_only: false });
  for (const id of [here, back, heavy, loose]) await ok('DELETE', `/admin/parcels/${id}`, T.boss);
});

test('another vehicle or driver takes over a running trip, with everyone and everything on it', async () => {
  const id = await start('one', 'driver1', { type: 'mixed' });
  const at = (d, lat, lng) => ok('POST', '/driver/location', T[d], { lat, lng, accuracy: 5 });
  await at('driver1', 23.93, 90.38); await wait(550); await at('driver1', 23.9, 90.35);
  assert.ok((await live('one')).passed.includes(S.stop));
  for (const n of ['A', 'B', 'C']) await ok('POST', `/trips/${id}/seats`, T.boss, { name: n, ...(n === 'C' && { seat: '3B' }) });
  const box = await parcel({ cod_amount: 100 });
  await ok('POST', `/admin/parcels/${box}/load`, T.boss, { trip_id: id });

  const swap = (body, token = T.boss) => call('PATCH', `/admin/trips/${id}`, token, body);
  assert.match((await swap({ bus_id: bus.tiny })).data.error, /3 .*2/, 'three people, two seats');
  assert.equal((await swap({ bus_id: bus.coach })).status, 400, 'a coach takes no parcels');
  assert.equal((await swap({ bus_id: bus.two }, T.other)).status, 404);
  assert.equal((await swap({ bus_id: bus.two }, T.southdesk)).status, 404);
  assert.equal((await swap({ bus_id: bus.two }, T.driver1)).status, 403);
  await ok('PATCH', `/admin/buses/${bus.one}`, T.boss, { status: 'broken' });
  await ok('PUT', `/admin/buses/${bus.two}/seats-out`, T.boss, { seats: ['3B'] });
  assert.equal((await swap({ bus_id: bus.two, reason: 'Engine', notice: true })).status, 200);

  const now = await live('two');
  assert.deepEqual([now.trip.id, now.trip.driverName, now.trip.seats.offered, now.trip.seats.free, now.trip.load.parcels], [id, 'driver1 person', 11, 8, 1]);
  assert.ok(now.passed.includes(S.stop), 'the stops already passed stay passed');
  assert.ok(Math.abs(now.lat - 23.9) < 0.001, 'until the new bus shares its position, the trip is where it stopped');
  assert.deepEqual([(await live('one')).trip, (await live('one')).status], [null, 'broken']);
  const seats = (await ok('GET', `/trips/${id}/seats`, T.boss)).seats;
  assert.deepEqual(seats.filter((s) => s.booking).map((s) => s.booking.name).sort(), ['A', 'B', 'C']);
  assert.equal(seats.find((s) => s.seat === '3B').state, 'out', 'who sat on a broken seat got another');
  assert.ok((await ok('GET', '/board', T.rider1)).notices.some((n) => /Bus two/.test(n.text) && /Engine/.test(n.text)));
  assert.equal((await ok('GET', '/driver/parcels', T.driver1)).length, 1);

  assert.equal((await swap({ driver_id: U.driver2 })).status, 200);
  assert.equal((await call('POST', '/driver/live', T.driver1, { sentAt: Date.now(), fix: { trip: id, lat: 23.88, lng: 90.33, ts: Date.now() } })).data.trip, null, 'the first driver is off this trip');
  assert.equal((await call('POST', '/driver/location', T.driver2, { lat: 23.89, lng: 90.34, accuracy: 5 })).data.trip, id);
  assert.equal((await ok('GET', '/driver/parcels', T.driver2)).length, 1, 'the parcels go with the trip');
  assert.equal((await swap({ driver_id: U.driver2 })).status, 400, 'nothing to change');
  const other = await start('tiny', 'driver3');
  assert.equal((await swap({ driver_id: U.driver3 })).status, 409);
  assert.equal((await swap({ bus_id: bus.tiny })).status, 409);
  await end(other);

  await wait(100);
  proc.kill(); await wait(300); await run(); // after a restart nothing is lost
  assert.ok((await live('two')).passed.includes(S.stop));
  const legs = (await ok('GET', `/admin/links/trip/${id}`, T.boss));
  assert.ok(legs.facts.some(([k]) => k === 'Before that'), 'the trip tells who drove it before');
  await end(id);
  assert.equal((await swap({ driver_id: U.driver1 })).status, 409, 'over');
  await ok('PATCH', `/admin/buses/${bus.one}`, T.boss, { status: null });
  await ok('PUT', `/admin/buses/${bus.two}/seats-out`, T.boss, { seats: [] });
  S.done = id; S.box = box;
});

test('riders and parcels move to another trip, also from one that is over', async () => {
  const to = await start('tiny', 'driver3', { type: 'mixed' });
  const move = (body, from = S.done, token = T.boss) => call('POST', `/admin/trips/${from}/move`, token, body);
  assert.equal((await move({ to: S.done })).status, 400);
  assert.equal((await move({ to }, S.done, T.southdesk)).status, 404);
  assert.equal((await move({ to }, S.done, T.other)).status, 404);
  const r = await move({ to });
  assert.deepEqual([r.status, r.data.seats, r.data.parcels], [200, 2, 0]);
  assert.equal(r.data.left.length, 2, 'one person has no seat, and this vehicle takes no cash');
  assert.ok(r.data.left.some((t) => /seat/i.test(t)) && r.data.left.some((t) => /cash/i.test(t)));
  assert.equal((await live('tiny')).trip.seats.free, 0);
  assert.equal((await parcelNow(S.box)).tripId, S.done, 'what does not fit stays where it is');
  const big = await start('one', 'driver1', { type: 'mixed' });
  const rest = await move({ to: big });
  assert.deepEqual([rest.data.seats, rest.data.parcels, rest.data.left], [1, 1, []]);
  assert.equal((await parcelNow(S.box)).tripId, big);
  assert.equal((await move({ to: big, seats: [], parcels: [] }, to)).data.seats, 0, 'nobody chosen, nobody moved');
  const ids = (await ok('GET', `/trips/${to}/seats`, T.boss)).seats.filter((s) => s.booking).map((s) => s.booking.id);
  assert.equal((await move({ to: big, seats: [ids[0]], parcels: [] }, to)).data.seats, 1);
  assert.equal((await live('tiny')).trip.seats.free, 1);

  const near = await parcel({ weight_kg: 60, dropoff: 'Mid, near the bank' });
  const list = await ok('GET', `/admin/parcels/${near}/trips`, T.boss);
  assert.deepEqual(list.map((t) => [t.tripId, t.ok]), [[big, true], [to, false]], 'the trip that fits comes first');
  assert.deepEqual([list[0].passes, /heavy/i.test(list[1].why)], ['Mid', true]);
  await no(404, 'GET', `/admin/parcels/${near}/trips`, T.other);
  await end(big); await end(to);
});

test('everything shows what it is connected to, and what goes when it is deleted', async () => {
  await ok('PATCH', `/admin/buses/${bus.one}`, T.boss, { default_route_id: S.route, default_driver_id: U.driver1 });
  await ok('POST', '/admin/plans', T.boss, { name: 'Morning', route_id: S.route, bus_id: bus.one, days: '0123456', departure: '03:00' });
  const link = (kind, id, token = T.boss) => ok('GET', `/admin/links/${kind}/${id}`, token);
  const has = (l, kind, id) => l.groups.some((g) => g.items.some((x) => x.kind === kind && x.id === id));
  const route = await link('route', S.route);
  assert.equal(route.name, 'North line');
  assert.ok(has(route, 'bus', bus.one) && has(route, 'person', U.rider1) && has(route, 'trip', S.done));
  assert.ok(route.onDelete.some((t) => /trip/.test(t)) && route.onDelete.some((t) => /schedule/.test(t)));
  const b = await link('bus', bus.one);
  assert.ok(has(b, 'route', S.route) && has(b, 'person', U.driver1) && has(b, 'type', type.big));
  assert.ok(has(await link('person', U.driver1), 'bus', bus.one));
  assert.ok(has(await link('person', U.rider1), 'route', S.route));
  const trip = await link('trip', S.done);
  assert.ok(has(trip, 'route', S.route) && has(trip, 'bus', bus.two) && has(trip, 'person', U.driver2));
  assert.ok(has(await link('parcel', S.box), 'trip', (await parcelNow(S.box)).tripId));
  assert.ok(has(await link('type', type.big), 'bus', bus.one));
  for (const [kind, id] of [['route', S.route], ['bus', bus.one], ['person', U.driver1], ['trip', S.done], ['parcel', S.box], ['type', type.big]]) {
    await no(404, 'GET', `/admin/links/${kind}/${id}`, T.other);
    await no(403, 'GET', `/admin/links/${kind}/${id}`, T.rider1);
    if (kind !== 'type') await no(404, 'GET', `/admin/links/${kind}/${id}`, T.southdesk);
  }
  await no(404, 'GET', '/admin/links/users/1', T.boss);
  await no(404, 'GET', `/admin/links/person/${U.desk}`, T.desk); // the team is the company admin's business
});

test('who changed what', async () => {
  const lines = await ok('GET', '/admin/activity', T.boss);
  assert.ok(lines.length > 20);
  assert.ok(lines.every((l, i) => !i || l.id < lines[i - 1].id), 'newest first');
  const swap = lines.find((l) => /Bus one.*Bus two/.test(l.text));
  assert.ok(/Engine/.test(swap.text) && swap.by && swap.items.some((x) => x.kind === 'trip' && x.id === S.done));
  assert.ok((await said(`?kind=bus&id=${bus.one}`)).some((t) => /Usual route.*North line/.test(t)), 'a change says from what to what');
  const page = await ok('GET', `/admin/activity?before=${lines[4].id}`, T.boss);
  assert.equal(page[0].id, lines[5].id);
  assert.deepEqual(await ok('GET', '/admin/activity', T.other), []);
  assert.deepEqual(await ok('GET', `/admin/activity?kind=bus&id=${bus.one}`, T.other), []);
  const south = await ok('GET', '/admin/activity', T.southdesk);
  assert.ok(south.length && south.every((l) => l.branchId === S.south), 'a branch reads its own');
  await no(403, 'GET', '/admin/activity', T.rider1);
  assert.equal(lines.some((l) => l.text.includes('01711111111') || l.text.includes('password')), false, 'no phone numbers or passwords');
});

test('a list of connections counts only what is there', async () => {
  const x = await ok('GET', `/admin/links/bus/${bus.tiny}`, T.boss);
  const full = x.groups.filter((g) => !/trips$/.test(g.title));
  assert.ok(full.length);
  for (const g of full) assert.equal(g.total, g.items.length, g.title);
});
