// Transport types, the kinds of trip, seats and parcels. And that none of it is seen or changed from outside.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { io } from 'socket.io-client';
import Database from 'better-sqlite3';

const PORT = 3189, BASE = `http://localhost:${PORT}`;
let tmp, proc, env;
const T = {}, U = {}, type = {}, bus = {}, S = {};

async function call(method, p, token, body) {
  const res = await fetch(`${BASE}/api${p}`, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
}
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[0]} ${a[1]}: ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const no = async (status, ...a) => { const r = await call(...a); assert.equal(r.status, status, `${a[0]} ${a[1]}: ${JSON.stringify(r.data)}`); assert.notEqual(r.data?.error, 'Invalid input', `${a[1]}: ${r.data?.details}`); return r.data; };
const login = async (email) => (await call('POST', '/auth/login', null, { email, password: 'password123' })).data.token;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const listen = (token) => new Promise((resolve, reject) => {
  const s = io(BASE, { auth: { token }, transports: ['websocket'], reconnection: false }), heard = [];
  s.onAny((e, d) => heard.push([e, d]));
  s.on('connect', () => resolve({ s, heard }));
  s.on('connect_error', reject);
});
const person = async (key, role, extra = {}) => {
  U[key] = (await ok('POST', '/admin/users', T.boss, { name: `${key} person`, email: `${key}@demo.test`, password: 'password123', role, ...extra })).id;
  T[key] = await login(`${key}@demo.test`);
};
const trip = (d, token = T.boss) => call('POST', '/admin/trips', token, d);
const end = (id) => ok('POST', `/admin/trips/${id}/end`, T.boss);
const live = async (busId, token = T.boss) => (await ok('GET', '/buses', token)).find((b) => b.busId === busId);
const A = { name: 'Depot gate', lat: 23.90, lng: 90.30 }, B = { name: 'Karwan Bazar', lat: 23.75, lng: 90.39 };
const adhoc = () => [{ ...A, at: Date.now() }, { ...B, at: Date.now() + 3_600_000 }];
const box = (more = {}) => ({ item: 'Books', weight_kg: 40, sender_name: 'Store', receiver_name: 'Rahim', receiver_phone: '01711111111', pickup: 'Depot', dropoff: 'Karwan Bazar', ...more });

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'routewell-transport-'));
  env = { ...process.env, DB_FILE: path.join(tmp, 't.sqlite'), PORT: String(PORT), JWT_SECRET: 'test-secret', ROAD_URL: '' };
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
  T.rider = await login('rider@demo.test');
  S.route = (await ok('GET', '/routes', T.boss))[0].id;
  for (const [key, name] of [['north', 'North'], ['south', 'South']]) S[key] = (await ok('POST', '/admin/branches', T.boss, { name, code: key.toUpperCase() })).id;
  await person('driver1', 'driver');
  await person('driver2', 'driver');
  await person('rider2', 'rider');
  await person('desk', 'admin', { access: { level: 'dispatcher', branch_ids: [S.north] } });
  // Another customer, to try things from outside.
  T.owner = await login('owner@demo.test');
  await ok('POST', '/super/orgs', T.owner, { name: 'Other', base: { name: 'B', lat: 22.36, lng: 91.78 }, max_buses: 2, admin: { name: 'Other admin', email: 'admin@o.test', password: 'password123' } });
  T.other = await login('admin@o.test');
});
after(() => { proc?.kill(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('transport types: the usual ones, own ones, and who may change them', async () => {
  assert.deepEqual(await ok('GET', '/admin/types', T.boss), []);
  await ok('POST', '/admin/types/usual', T.boss);
  await no(409, 'POST', '/admin/types/usual', T.boss);
  const list = await ok('GET', '/admin/types', T.boss);
  assert.ok(['passenger', 'parcel', 'mixed'].every((c) => list.some((t) => t.category === c)));
  type.small = (await ok('POST', '/admin/types', T.boss, { name: 'Tiny bus', category: 'passenger', seats: 5, needs: ['seats'] })).id;
  type.van = (await ok('POST', '/admin/types', T.boss, { name: 'Van', category: 'parcel', load_kg: 100, needs: ['cod'] })).id;
  type.mix = (await ok('POST', '/admin/types', T.boss, { name: 'Mix', category: 'mixed', seats: 4, load_kg: 50, needs: [] })).id;
  type.draft = (await ok('POST', '/admin/types', T.boss, { name: 'Later', category: 'passenger', seats: 9, status: 'draft' })).id;
  await no(409, 'POST', '/admin/types', T.boss, { name: 'Van', category: 'parcel', load_kg: 1 });
  await no(400, 'POST', '/admin/types', T.boss, { name: 'No seats', category: 'passenger' });
  await no(400, 'POST', '/admin/types', T.boss, { name: 'No load', category: 'mixed', seats: 4 });
  assert.ok((await ok('GET', '/admin/types', T.desk)).length >= 4, 'a dispatcher reads them');
  await no(403, 'POST', '/admin/types', T.desk, { name: 'Mine', category: 'passenger', seats: 4 });
  await no(403, 'GET', '/admin/types', T.rider);
  assert.deepEqual(await ok('GET', '/admin/types', T.other), [], 'another customer has none of them');
  await no(404, 'PATCH', `/admin/types/${type.van}`, T.other, { name: 'taken' });
  await no(404, 'DELETE', `/admin/types/${type.van}`, T.other);

  for (const [key, id] of [['small', type.small], ['van', type.van], ['mix', type.mix], ['plain', null]]) bus[key] = (await ok('POST', '/admin/buses', T.boss, { name: `${key} bus`, plate: `P-${key}`, type_id: id })).id;
  await no(400, 'PATCH', `/admin/buses/${bus.plain}`, T.boss, { type_id: type.draft });
  await no(400, 'POST', '/admin/buses', T.other, { name: 'x', plate: 'X-1', type_id: type.van });
  assert.equal((await live(bus.small)).typeId, type.small);
  await no(409, 'DELETE', `/admin/types/${type.van}`, T.boss);
  await ok('DELETE', `/admin/types/${type.draft}`, T.boss);
});

test('the kind of trip must suit the vehicle, and a trip may have no route', async () => {
  const d = { route_id: S.route, driver_id: U.driver1 };
  assert.equal((await trip({ ...d, bus_id: bus.small, type: 'parcel' })).status, 400);
  assert.equal((await trip({ ...d, bus_id: bus.van, type: 'passenger' })).status, 400);
  assert.equal((await trip({ ...d, bus_id: bus.plain, type: 'parcel' })).status, 400);
  assert.equal((await trip({ ...d, bus_id: bus.small, seats: 6 })).status, 400, 'more seats than it has');
  assert.equal((await trip({ driver_id: U.driver1, route_id: null, bus_id: bus.small })).status, 400, 'no route needs its own stops');
  const old = await trip({ ...d, bus_id: bus.plain });
  assert.equal(old.status, 201, 'a bus without a type works as before');
  assert.deepEqual([(await live(bus.plain)).trip.type, (await live(bus.plain)).trip.seats], ['passenger', null]);
  await end(old.data.id);

  const plan = await ok('POST', '/admin/plan', T.boss, { route_id: null, points: [A, B] });
  assert.equal(plan.stops.length, 2);
  assert.ok(plan.meters > 10_000 && plan.stops[1].offset > 0);
  const { id } = (await trip({ route_id: null, driver_id: U.driver1, bus_id: bus.van, type: 'parcel', stops: adhoc() })).data;
  const row = (await ok('GET', '/board', T.boss)).trips.find((t) => t.id === id);
  assert.deepEqual([row.type, row.routeId, row.routeName, row.custom, row.stops.length], ['parcel', null, 'Depot gate → Karwan Bazar', false, 2]);
  // It is driven to its end like any other.
  for (const p of [A, { lat: 23.8, lng: 90.35 }, B]) { await ok('POST', '/driver/location', T.driver1, { ...p, accuracy: 5 }); await wait(600); }
  assert.equal((await live(bus.van)).trip, null, 'arrived');
  const day = new Date(), pad = (n) => String(n).padStart(2, '0');
  const log = await ok('GET', `/history?date=${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`, T.boss);
  assert.equal(log.find((t) => t.bus_id === bus.van).route_name, 'Depot gate → Karwan Bazar');
});

test('riders see neither parcel trips nor hired buses', async () => {
  const r = await listen(T.rider), a = await listen(T.boss);
  const { id } = (await trip({ route_id: null, driver_id: U.driver1, bus_id: bus.small, type: 'charter', stops: adhoc() })).data;
  await wait(200);
  assert.equal((await live(bus.small)).trip.type, 'charter');
  assert.equal(await live(bus.small, T.rider), undefined);
  assert.equal((await ok('GET', '/board', T.rider)).trips.some((t) => t.id === id), false);
  assert.equal(r.heard.filter(([e]) => e === 'buses:snapshot').at(-1)[1].some((b) => b.busId === bus.small), false);
  r.heard.length = a.heard.length = 0;
  await ok('POST', '/driver/location', T.driver1, { ...A, accuracy: 5 });
  await wait(200);
  assert.ok(a.heard.some(([e, d]) => e === 'bus:update' && d.busId === bus.small));
  assert.deepEqual(r.heard, []);
  await no(404, 'GET', `/trips/${id}/seats`, T.rider);
  await end(id);
  await wait(200);
  assert.ok(await live(bus.small, T.rider), 'after it the bus is theirs again');
  r.s.close(); a.s.close();
});

test('seats: book, board, move, absent, people without a booking', async () => {
  const { id } = (await trip({ route_id: S.route, driver_id: U.driver1, bus_id: bus.small, seats: 4 })).data;
  const map = (token = T.boss) => ok('GET', `/trips/${id}/seats`, token);
  assert.deepEqual((await map()).seats.map((s) => s.seat), ['1A', '1B', '1C', '1D', '1E']);
  assert.equal((await map()).free, 4);
  await ok('POST', `/trips/${id}/seat`, T.rider, { seat: '1A' });
  await no(409, 'POST', `/trips/${id}/seat`, T.rider, { seat: '1B' });
  await no(409, 'POST', `/trips/${id}/seat`, T.rider2, { seat: '1A' });
  await no(400, 'POST', `/trips/${id}/seat`, T.rider2, { seat: '9Z' });
  assert.equal((await ok('POST', `/trips/${id}/seat`, T.rider2, {})).seat, '1B', 'the first free one');
  const seen = await map(T.rider);
  assert.equal(seen.mine.seat, '1A');
  assert.equal(JSON.stringify(seen).includes('rider2'), false, 'a rider does not learn who sits where');
  assert.equal((await live(bus.small, T.rider)).trip.seats.free, 2);

  const one = (await map(T.driver1)).seats.find((s) => s.seat === '1A').booking;
  await no(404, 'PATCH', `/trips/${id}/seats/${one.id}`, T.driver2, { state: 'boarded' });
  await no(404, 'PATCH', `/trips/${id}/seats/${one.id}`, T.rider2, { state: 'boarded' });
  await ok('PATCH', `/trips/${id}/seats/${one.id}`, T.driver1, { state: 'boarded' });
  await no(409, 'DELETE', `/trips/${id}/seat`, T.rider);
  await no(409, 'PATCH', `/trips/${id}/seats/${one.id}`, T.boss, { seat: '1B' });
  await ok('PATCH', `/trips/${id}/seats/${one.id}`, T.boss, { seat: '1C' });
  await ok('POST', `/trips/${id}/walk-on`, T.driver1, { count: 1 });
  let m = await map();
  assert.deepEqual([m.boarded, m.reserved, m.walkOn, m.free], [1, 1, 1, 1]);
  await ok('POST', `/trips/${id}/seats`, T.boss, { seat: '1D', name: 'Guest' });
  await no(409, 'POST', `/trips/${id}/seats`, T.boss, { seat: '1A', name: 'One too many' });
  const two = (await map()).seats.find((s) => s.seat === '1B').booking;
  await ok('PATCH', `/trips/${id}/seats/${two.id}`, T.boss, { state: 'absent' });
  assert.equal((await map()).free, 1);
  await ok('PATCH', `/trips/${id}/seats/${two.id}`, T.boss, { state: 'boarded' }); // came after all
  assert.equal((await map()).free, 0);
  await ok('PATCH', `/trips/${id}/seats/${two.id}`, T.boss, { state: 'absent' });

  await no(409, 'PUT', `/admin/buses/${bus.small}/seats-out`, T.boss, { seats: ['1C'] });
  await no(400, 'PUT', `/admin/buses/${bus.small}/seats-out`, T.boss, { seats: ['7A'] });
  await no(403, 'PUT', `/admin/buses/${bus.small}/seats-out`, T.desk, { seats: ['1E'] });
  await ok('PUT', `/admin/buses/${bus.small}/seats-out`, T.boss, { seats: ['1E'] });
  await no(409, 'POST', `/trips/${id}/seat`, T.rider2, { seat: '1E' });

  const outside = [['GET', `/trips/${id}/seats`], ['POST', `/trips/${id}/seats`, { seat: '1A', name: 'x' }], ['PATCH', `/trips/${id}/seats/${one.id}`, { state: 'absent' }], ['DELETE', `/trips/${id}/seats/${one.id}`], ['POST', `/trips/${id}/walk-on`, { count: 0 }], ['PUT', `/admin/buses/${bus.small}/seats-out`, { seats: [] }]];
  for (const [method, p, body] of outside) await no(404, method, p, T.other, body);
  for (const [method, p, body] of outside.slice(0, 5)) await no(404, method, p, T.desk, body); // the trip is in no branch of theirs
  await end(id);
  await no(409, 'POST', `/trips/${id}/seat`, T.rider2, {});
  assert.equal((await trip({ route_id: S.route, driver_id: U.driver1, bus_id: bus.small, seats: 5 })).status, 400, 'one seat is out of service');
});

test('the phone of a rider on the bus ticks their seat; the driver has the last word', async () => {
  const { id } = (await trip({ route_id: S.route, driver_id: U.driver1, bus_id: bus.small, seats: 4 })).data;
  const seat = async (name) => { const m = await ok('GET', `/trips/${id}/seats`, T.driver1); return [...m.seats.map((s) => s.booking), ...m.absent].find((b) => b?.name.startsWith(name)); };
  await ok('POST', `/trips/${id}/seat`, T.rider2, { seat: '1B' });
  await ok('POST', '/driver/live', T.driver1, { sentAt: Date.now(), fix: { trip: id, ...A, lng: 90.30, ts: Date.now(), speed: 0, accuracy: 5 } });
  const here = { busId: bus.small, lat: A.lat, lng: A.lng, accuracy: 5 }, { s, heard } = await listen(T.driver1);
  await ok('POST', '/here/board', T.rider2, { busId: bus.small }); assert.equal((await seat('rider2')).state, 'boarded', 'they say so');
  await ok('POST', '/here/missed', T.rider2, { why: 'wrong' }); assert.equal((await seat('rider2')).state, 'reserved');
  await ok('POST', '/here/board', T.rider2, here); assert.equal((await seat('rider2')).state, 'boarded');
  await wait(100); assert.ok(heard.some(([, d]) => JSON.stringify(d).includes(`"rev"`)), 'the open page of the driver hears of it'); s.close();
  await ok('POST', '/here/missed', T.rider2); assert.equal((await seat('rider2')).state, 'reserved', 'not on it after all');
  await ok('POST', '/here/board', T.rider2, here); const b = await seat('rider2'); assert.equal(b.state, 'boarded');
  await ok('PATCH', `/trips/${id}/seats/${b.id}`, T.driver1, { state: 'absent' });
  await ok('POST', '/here/board', T.rider2, here); assert.equal((await seat('rider2')).state, 'absent', 'the driver said so after the tick');
  await ok('POST', '/here/missed', T.rider2); assert.equal((await seat('rider2')).state, 'absent');
  await ok('POST', '/here/board', T.rider, here); {
    const m = await ok('GET', `/trips/${id}/seats`, T.driver1); assert.deepEqual([m.boarded, m.walkOn, m.phones, m.free], [0, 0, 1, 3], 'without a booking there is nothing to tick, but one seat less is free');
    const { seats } = (await live(bus.small, T.rider)).trip; assert.deepEqual([seats.free, seats.aboard], [3, 1]);
    await ok('POST', `/trips/${id}/walk-on`, T.driver1, { count: 1 }); assert.equal((await ok('GET', `/trips/${id}/seats`, T.driver1)).free, 3, 'the driver counted the same person');
    await ok('POST', `/trips/${id}/walk-on`, T.driver1, { count: 0 });
  }
  await ok('POST', `/trips/${id}/seat`, T.rider, { seat: '1C' }); assert.equal((await ok('GET', `/trips/${id}/seats`, T.driver1)).boarded, 1, 'who books on the bus sits already');
  assert.equal((await ok('GET', `/trips/${id}/seats`, T.driver1)).free, 3);
  await ok('POST', '/here/missed', T.rider, { why: 'off' }); { const m = await ok('GET', `/trips/${id}/seats`, T.driver1); assert.deepEqual([m.boarded, m.free], [0, 4], 'got off: the seat is free'); }
  for (const t of [T.rider, T.rider2]) await ok('DELETE', '/here', t);
  await end(id);
});

test('a stop has its own place for the way back, across a divided road, and only then', async () => {
  const saved = (await ok('GET', '/routes', T.boss)).find((r) => r.id === S.route), back = [23.8101, 90.3002];
  const put = (stops) => ok('PUT', `/admin/routes/${S.route}`, T.boss, { name: saved.name, color: saved.color, ...((list) => ({ depot: list[0], stops: list.slice(1, -1) }))(stops.map((s) => ({ id: s.id, name: s.name, lat: s.lat, lng: s.lng, offset_min: s.offset_min, ...(s.back !== undefined && { back: s.back }) }))) });
  await put(saved.stops.map((s, i) => ({ ...s, back: i < 2 ? (i ? back : null) : null })));
  const now = (await ok('GET', '/routes', T.boss)).find((r) => r.id === S.route);
  assert.deepEqual(now.stops.map((s) => s.back ?? null), saved.stops.map((_s, i) => (i === 1 ? back : null)));
  const placeOn = async (direction) => {
    const { id } = (await trip({ route_id: S.route, driver_id: U.driver1, bus_id: bus.small, direction })).data;
    const t = (await ok('GET', '/board', T.boss)).trips.find((x) => x.id === id), s = t.stops.find((x) => x.name === saved.stops[1].name);
    await end(id);
    return [s.lat, s.lng];
  };
  assert.deepEqual(await placeOn('outgoing'), back);
  assert.deepEqual(await placeOn('incoming'), [saved.stops[1].lat, saved.stops[1].lng]);
  await put(saved.stops);
});

test('fewer seats on offer than the bus has: only the first ones can be taken', async () => {
  const { id } = (await trip({ route_id: S.route, driver_id: U.driver1, bus_id: bus.small, seats: 2 })).data;
  const m = await ok('GET', `/trips/${id}/seats`, T.rider);
  assert.deepEqual(m.seats.filter((s) => s.state === 'free').map((s) => s.seat), ['1A', '1B']);
  await no(409, 'POST', `/trips/${id}/seat`, T.rider, { seat: '1D' });
  await end(id);
});

test('a seat that breaks on the way is not free', async () => {
  await ok('PUT', `/admin/buses/${bus.small}/seats-out`, T.boss, { seats: [] });
  const { id } = (await trip({ route_id: S.route, driver_id: U.driver1, bus_id: bus.small })).data;
  await ok('PUT', `/admin/buses/${bus.small}/seats-out`, T.boss, { seats: ['1E'] });
  const m = await ok('GET', `/trips/${id}/seats`, T.boss);
  assert.deepEqual([m.offered, m.free, (await live(bus.small)).trip.seats.free], [4, 4, 4]);
  await end(id);
});

test('two riders press the last seat at the same time: one gets it', async () => {
  const { id } = (await trip({ route_id: S.route, driver_id: U.driver1, bus_id: bus.small, seats: 1 })).data;
  const both = await Promise.all([call('POST', `/trips/${id}/seat`, T.rider, { seat: '1A' }), call('POST', `/trips/${id}/seat`, T.rider2, { seat: '1B' })]);
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409]);
  await end(id);
});

test('a priority trip is booked by priority riders only, and only where booking is on', async () => {
  let id = (await trip({ route_id: S.route, driver_id: U.driver1, bus_id: bus.small, audience: 'priority' })).data.id;
  await no(403, 'POST', `/trips/${id}/seat`, T.rider, {});
  await end(id);
  id = (await trip({ route_id: S.route, driver_id: U.driver1, bus_id: bus.mix, type: 'mixed' })).data.id;
  await no(409, 'POST', `/trips/${id}/seat`, T.rider, {});
  assert.equal((await live(bus.mix)).trip.seats.free, 4, 'counted all the same');
  await end(id);
});

test('the driver fills seats from the grid, and the same tap twice does no harm', async () => {
  const { id } = (await trip({ route_id: S.route, driver_id: U.driver1, bus_id: bus.small, seats: 4 })).data;
  const tap = (seat, taken, who = T.driver1) => call('PUT', `/trips/${id}/seats/${seat}`, who, { taken });
  await tap('1B', true);
  const m = (await tap('1B', true)).data;
  assert.deepEqual([m.boarded, m.free, m.seats.find((s) => s.seat === '1B').state], [1, 3, 'boarded'], 'the answer is the whole map');
  assert.equal(m.rev, (await live(bus.small)).trip.rev, 'so the page knows that it need not ask again');
  const { id: booking } = await ok('POST', `/trips/${id}/seats`, T.boss, { seat: '1A', name: 'Karim' });
  assert.equal((await tap('1A', true)).status, 409, 'someone booked it');
  assert.equal((await tap('1A', false)).status, 409, 'and a tap does not throw them out');
  assert.equal((await tap('9Z', true)).status, 400);
  assert.equal((await tap('1C', true, T.driver2)).status, 404, 'not their trip');
  await ok('PATCH', `/trips/${id}/seats/${booking}`, T.driver1, { state: 'absent' });
  await tap('1A', true);
  const late = await ok('PATCH', `/trips/${id}/seats/${booking}`, T.driver1, { state: 'boarded' });
  assert.equal(late.seats.find((s) => s.booking?.name === 'Karim').seat, '1C', 'came late: the first seat that is still free');
  await ok('PATCH', `/trips/${id}/seats/${booking}`, T.driver1, { state: 'absent' }); await tap('1A', false);
  assert.equal((await ok('PATCH', `/trips/${id}/seats/${booking}`, T.driver1, { seat: '1A', state: 'boarded' })).boarded, 2);
  await tap('1C', true); await tap('1D', true);
  const full = await tap('1E', true);
  assert.deepEqual([full.status, full.data.code], [409, 'full']);
  assert.equal((await ok('POST', `/trips/${id}/walk-on`, T.driver1, { count: 1 })).walkOn, 1, 'one more stands');
  await tap('1B', false);
  assert.equal((await tap('1B', false)).data.boarded, 3);
  const sits = (await tap('1B', true)).data;
  assert.deepEqual([sits.boarded, sits.walkOn, sits.free], [4, 0, 0], 'the one who stood sits down');
  await end(id);
});

test('parcels: weight limit, cash, receiver code, delivered after arrival', async () => {
  const add = async (more) => (await ok('POST', '/admin/parcels', T.boss, box(more))).id;
  const [a, b, c] = [await add({ weight_kg: 60, cod_amount: 500, secure: true }), await add({ weight_kg: 50 }), await add({ weight_kg: 30 })];
  const { id } = (await trip({ route_id: null, driver_id: U.driver1, bus_id: bus.van, type: 'parcel', stops: adhoc() })).data;
  const row = async (x) => (await ok('GET', '/admin/parcels', T.boss)).find((p) => p.id === x);
  await ok('POST', `/admin/parcels/${a}/load`, T.boss, { trip_id: id });
  assert.match((await no(409, 'POST', `/admin/parcels/${b}/load`, T.boss, { trip_id: id })).error, /10 kg over/);
  const both = await Promise.all([b, c].map((x) => call('PATCH', `/admin/parcels/${x}`, T.boss, { weight_kg: 25 }).then(() => call('POST', `/admin/parcels/${x}/load`, T.boss, { trip_id: id }))));
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409], 'the limit holds for two at once');
  assert.deepEqual((await live(bus.van)).trip.load, { limit: 100, kg: 85, parcels: 2, delivered: 0 });
  await no(409, 'PATCH', `/admin/parcels/${a}`, T.boss, { weight_kg: 1 });
  await no(409, 'DELETE', `/admin/parcels/${a}`, T.boss);

  const mine = await ok('GET', '/driver/parcels', T.driver1);
  assert.equal(mine.length, 2);
  assert.equal(JSON.stringify(mine).includes((await row(a)).code), false, 'the driver is not told the code');
  assert.equal(mine.find((p) => p.id === a).needsCode, true);
  assert.deepEqual(await ok('GET', '/driver/parcels', T.driver2), []);
  await end(id); // arrived: parcels are handed over after it
  const { code } = await row(a);
  const give = { received_by: 'Rahim', code, cash_taken: true };
  await no(404, 'POST', `/driver/parcels/${a}/deliver`, T.driver2, give);
  assert.equal((await no(409, 'POST', `/driver/parcels/${a}/deliver`, T.driver1, { ...give, code: '0000' === code ? '1111' : '0000' })).code, 'wrong_code', 'the phone can say it in the language of the driver');
  await no(409, 'POST', `/driver/parcels/${a}/deliver`, T.driver1, { ...give, cash_taken: false });
  await ok('POST', `/driver/parcels/${a}/deliver`, T.driver1, give);
  await no(409, 'POST', `/driver/parcels/${a}/deliver`, T.driver1, give);
  const done = await row(a);
  assert.deepEqual([done.status, done.receivedBy, done.cashTaken], ['delivered', 'Rahim', 500]);

  const later = await ok('GET', '/driver/parcels', T.driver1);
  assert.deepEqual(later.filter((p) => p.status === 'delivered').map((p) => [p.id, p.cashTaken, p.now]), [[a, 500, false]], 'after the trip the driver still sees the cash they hold');
  assert.deepEqual((await ok('GET', '/driver/parcels', T.driver2)), []);

  const second = mine.find((p) => p.id !== a).id;
  await ok('POST', `/driver/parcels/${second}/failed`, T.driver1, { reason: 'Nobody home' });
  assert.deepEqual([(await row(second)).status, (await row(second)).note], ['failed', 'Nobody home']);
  await ok('POST', `/admin/parcels/${second}/unload`, T.boss);
  assert.equal((await row(second)).status, 'waiting');
  await ok('DELETE', `/admin/parcels/${second}`, T.boss);
});

test('the receiver code cannot be guessed', async () => {
  const p = (await ok('POST', '/admin/parcels', T.boss, box({ secure: true }))).id;
  const { id } = (await trip({ route_id: null, driver_id: U.driver1, bus_id: bus.van, type: 'parcel', stops: adhoc() })).data;
  await ok('POST', `/admin/parcels/${p}/load`, T.boss, { trip_id: id });
  const { code } = (await ok('GET', '/admin/parcels', T.boss)).find((x) => x.id === p);
  const wrong = code === '1234' ? '4321' : '1234';
  await Promise.all(Array.from({ length: 5 }, () => no(409, 'POST', `/driver/parcels/${p}/deliver`, T.driver1, { received_by: 'x', code: wrong })));
  assert.match((await no(409, 'POST', `/driver/parcels/${p}/deliver`, T.driver1, { received_by: 'x', code })).error, /office/);
  await ok('POST', `/admin/parcels/${p}/deliver`, T.boss, { received_by: 'Rahim' });
  await end(id);
});

test('without the secure way the driver writes the amount, and a code is not asked', async () => {
  const add = async (more) => (await ok('POST', '/admin/parcels', T.boss, box({ weight_kg: 5, ...more }))).id;
  const row = async (x) => (await ok('GET', '/admin/parcels', T.boss)).find((p) => p.id === x);
  const plain = await add({ cod_amount: 500 }), free = await add({});
  await ok('PATCH', '/admin/org', T.boss, { secure_parcels: true });
  const usual = await add({}), not = await add({ secure: false });
  await ok('PATCH', '/admin/org', T.boss, { secure_parcels: false });
  assert.deepEqual([(await row(plain)).secure, (await row(usual)).secure, (await row(not)).secure], [false, true, false], 'the company says what is usual, each parcel can differ');
  assert.equal((await row(plain)).code, null, 'no code to tell anybody');
  assert.match((await row(usual)).code, /^\d{4}$/);
  const { id } = (await trip({ route_id: null, driver_id: U.driver1, bus_id: bus.van, type: 'parcel', stops: adhoc() })).data;
  for (const p of [plain, free, usual]) await ok('POST', `/admin/parcels/${p}/load`, T.boss, { trip_id: id });
  assert.deepEqual((await ok('GET', '/driver/parcels', T.driver1)).filter((p) => p.status === 'on_trip').map((p) => p.needsCode), [false, false, true]);
  await no(409, 'POST', `/driver/parcels/${plain}/deliver`, T.driver1, {});
  await ok('POST', `/driver/parcels/${plain}/deliver`, T.driver1, { cash: 450 });
  const done = await row(plain);
  assert.deepEqual([done.status, done.receivedBy, done.cod, done.cashTaken], ['delivered', done.receiverName, 500, 450]);
  await ok('POST', `/driver/parcels/${free}/deliver`, T.driver1, {});
  assert.equal((await row(free)).cashTaken, null);
  await no(409, 'POST', `/driver/parcels/${usual}/deliver`, T.driver1, {});
  await ok('POST', `/driver/parcels/${usual}/deliver`, T.driver1, { code: (await row(usual)).code });
  await end(id);
  await ok('DELETE', `/admin/parcels/${not}`, T.boss);
});

test('parcels stay inside their customer and branch', async () => {
  const north = (await ok('POST', '/admin/parcels', T.desk, box())).id; // one branch: it need not be named
  const south = (await ok('POST', '/admin/parcels', T.boss, box({ branch_id: S.south }))).id;
  assert.deepEqual((await ok('GET', '/admin/parcels', T.desk)).map((p) => p.id), [north]);
  assert.deepEqual(await ok('GET', '/admin/parcels', T.other), []);
  const van = (await ok('POST', '/admin/buses', T.boss, { name: 'North van', plate: 'N-VAN', type_id: type.van, branch_id: S.north })).id;
  const { id } = (await trip({ route_id: null, driver_id: U.driver2, bus_id: van, type: 'parcel', stops: adhoc() })).data;
  await no(409, 'POST', `/admin/parcels/${south}/load`, T.boss, { trip_id: id });
  for (const who of ['desk', 'other']) {
    for (const [m, p, b] of [['PATCH', '', { item: 'x' }], ['DELETE', ''], ['POST', '/load', { trip_id: id }], ['POST', '/unload'], ['POST', '/deliver', { received_by: 'x' }]]) await no(404, m, `/admin/parcels/${south}${p}`, T[who], b);
  }
  await no(400, 'POST', '/admin/parcels', T.desk, box({ branch_id: S.south }));
  await no(403, 'GET', '/admin/parcels', T.rider);
  const otherParcel = (await ok('POST', '/admin/parcels', T.other, box())).id;
  await no(400, 'POST', `/admin/parcels/${otherParcel}/load`, T.other, { trip_id: id });
  await ok('POST', `/admin/parcels/${north}/load`, T.desk, { trip_id: id });
  await end(id);
});

test('the report of a day says what every trip carried', async () => {
  const today = new Date().toLocaleDateString('en-CA');
  const report = async (id, token = T.boss) => (await ok('GET', `/history?date=${today}`, token)).find((t) => t.trip_id === id);
  // Everybody got on a while ago: only a seat that is freed again at once was a slip of the finger.
  const longAgo = () => { const db = new Database(env.DB_FILE, { timeout: 5000 }); db.prepare("UPDATE trip_seats SET boarded_at = boarded_at - 600000 WHERE state = 'boarded'").run(); db.close(); };

  const ride = (await trip({ route_id: S.route, driver_id: U.driver1, bus_id: bus.small })).data.id;
  const tap = (seat, taken) => ok('PUT', `/trips/${ride}/seats/${seat}`, T.driver1, { taken });
  for (const s of ['1A', '1B', '1C']) await tap(s, true);
  await tap('1C', false); // the wrong seat
  await ok('POST', `/trips/${ride}/walk-on`, T.driver1, { count: 2 });
  await ok('POST', `/trips/${ride}/walk-on`, T.driver1, { count: 1 }); // one too many
  longAgo();
  await tap('1A', false); // got off on the way
  await tap('1A', true); // and somebody else sits there
  const guest = (await ok('POST', `/trips/${ride}/seats`, T.boss, { name: 'Mr. Salam' })).id;
  await ok('PATCH', `/trips/${ride}/seats/${guest}`, T.driver1, { state: 'absent' });
  let row = await report(ride);
  assert.ok(row, 'a trip is in the report before its first position too');
  assert.deepEqual([row.no_gps, row.ended, row.bus_name, row.driver_name, row.stops], [true, null, 'small bus', 'driver1 person', []]);
  assert.deepEqual(row.riders, { carried: 4, gotOff: 1, absent: 1, seats: 4 }, 'one of its five seats is broken');
  assert.equal(row.parcels, null);
  await ok('POST', '/driver/location', T.driver1, { ...A, accuracy: 5 });
  await end(ride);
  await wait(200);
  row = await report(ride);
  assert.deepEqual([!!row.no_gps, row.riders.carried, !!row.ended], [false, 4, true]);
  assert.equal((await ok('GET', `/history?date=${today}`, T.boss)).filter((t) => t.trip_id === ride).length, 1, 'once, not twice');
  assert.equal((await report(ride, T.driver1)).riders.carried, 4);
  assert.equal(await report(ride, T.driver2), undefined);
  assert.equal(await report(ride, T.other), undefined);

  const van = (await trip({ route_id: null, driver_id: U.driver2, bus_id: bus.van, type: 'parcel', stops: adhoc() })).data.id;
  const [paid, refused, left] = [await ok('POST', '/admin/parcels', T.boss, box({ weight_kg: 10, cod_amount: 500 })), await ok('POST', '/admin/parcels', T.boss, box({ weight_kg: 20.5 })), await ok('POST', '/admin/parcels', T.boss, box({ weight_kg: 5 }))].map((p) => p.id);
  for (const p of [paid, refused, left]) await ok('POST', `/admin/parcels/${p}/load`, T.boss, { trip_id: van });
  await ok('POST', `/driver/parcels/${paid}/deliver`, T.driver2, { cash_taken: true });
  await ok('POST', `/driver/parcels/${refused}/failed`, T.driver2, { reason: 'Nobody at home' });
  assert.deepEqual((await report(van)).parcels, { total: 3, delivered: 1, failed: 1, open: 1, kg: 35.5, cash: 500, differ: 0 });
  await end(van);
  for (const p of [refused, left]) await ok('POST', `/admin/parcels/${p}/unload`, T.boss); // back in the store: the trip still had them
  row = await report(van);
  assert.deepEqual([row.riders, row.parcels], [null, { total: 3, delivered: 1, failed: 2, open: 0, kg: 35.5, cash: 500, differ: 0 }]);
});

test('a database file from before gets the new columns and keeps its trips', async () => {
  const file = path.join(tmp, 'old.sqlite'), db = new Database(file);
  const old = fs.readFileSync(new URL('./old-dispatches.sql', import.meta.url), 'utf8');
  db.exec(old);
  db.exec(`CREATE TABLE trip_costs (id INTEGER PRIMARY KEY AUTOINCREMENT, org_id INTEGER NOT NULL, bus_id INTEGER NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('allowance','toll','maintenance','other')), amount INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, created_by INTEGER, created_at INTEGER NOT NULL);
    INSERT INTO trip_costs (id,org_id,bus_id,kind,amount,at,created_at) VALUES (3,1,1,'toll',40,1,1);`);
  db.close();
  execFileSync('node', ['--input-type=module', '-e', "import('./src/db.js')"], { env: { ...env, DB_FILE: file } });
  const now = new Database(file);
  assert.deepEqual(now.prepare('SELECT id, route_id, trip_type FROM dispatches').all(), [{ id: 7, route_id: 1, trip_type: 'passenger' }]);
  now.exec("INSERT INTO files (org_id,kind,name,type,size,created_at) VALUES (1,'goods','x','image/jpeg',1,1)");
  assert.equal(now.pragma('table_info(parcels)').some((c) => c.name === 'instant_id'), true);
  now.exec("INSERT INTO trip_costs (org_id,bus_id,kind,amount,at,created_at) VALUES (1,1,'case',5,1,1)"); // a kind that came later
  assert.deepEqual(now.prepare('SELECT id, kind, amount FROM trip_costs').all(), [{ id: 3, kind: 'toll', amount: 40 }, { id: 4, kind: 'case', amount: 5 }]);
  assert.equal(now.pragma('table_info(dispatches)').find((c) => c.name === 'route_id').notnull, 0);
  assert.throws(() => now.prepare('INSERT INTO dispatches (org_id,route_id,bus_id,driver_id,created_at,start_at,expected_end) VALUES (1,1,1,1,1,1,1)').run(), /UNIQUE/, 'one trip per bus still holds');
  now.close();
});
