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
  ({ name: S.name, base_name: S.base } = db.prepare('SELECT name, base_name FROM organizations WHERE id = ?').get(S.org));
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

test('a passenger vehicle has seats: the driver with the link fills them, and the office sees it', async () => {
  const type = (await ok('POST', '/admin/types', T.boss, { name: 'Microbus X', category: 'passenger', seats: 6, needs: ['seats'] })).id;
  const { token } = await make({ type_id: type, branch_id: S.north });
  await no(409, 'GET', '/guest/seats', token);
  const { trip } = await start(token, 'DM 77-1');
  let map = await ok('GET', '/guest/seats', token);
  assert.deepEqual([map.tripId, map.seats.length, map.offered, map.free, map.booking], [trip, 6, 6, 6, false], 'nobody books a hired vehicle');
  assert.equal((await ok('GET', '/buses', T.rider)).some((b) => b.trip?.id === trip), false, 'riders still do not see it');

  map = await ok('PUT', '/guest/seats/1A', token, { taken: true });
  assert.deepEqual([map.boarded, map.free], [1, 5]);
  assert.equal((await ok('PUT', '/guest/seats/1A', token, { taken: true })).boarded, 1, 'sent twice is one person');
  assert.equal((await ok('POST', '/guest/walk-on', token, { count: 2 })).walkOn, 2);
  const seen = (await live(trip)).trip.seats;
  assert.deepEqual([seen.offered, seen.aboard, seen.free], [6, 3, 3]);
  const said = await sync(token, fix(trip, HERE));
  assert.deepEqual([said.live.seats.free, typeof said.live.rev], [3, 'number'], 'the page hears of every change');

  await ok('POST', `/trips/${trip}/seats`, T.desk, { seat: '2A', name: 'Mr. Salam' }); // the office says who comes
  map = await ok('GET', '/guest/seats', token);
  const salam = map.seats.find((s) => s.seat === '2A').booking;
  assert.equal(salam.name, 'Mr. Salam');
  assert.ok(map.rev > said.live.rev);
  await no(409, 'PUT', '/guest/seats/2A', token, { taken: false });
  assert.equal((await ok('PATCH', `/guest/seats/${salam.id}`, token, { state: 'boarded' })).boarded, 2);
  map = await ok('PATCH', `/guest/seats/${salam.id}`, token, { state: 'absent' });
  assert.deepEqual([map.boarded, map.absent.map((b) => b.name)], [1, ['Mr. Salam']]);
  assert.equal((await ok('PUT', '/guest/seats/1A', token, { taken: false })).boarded, 0, 'got off');

  await no(404, 'PUT', '/guest/seats/1A', 'x'.repeat(32), { taken: true });
  await endTrip(trip);
  await no(409, 'PUT', '/guest/seats/1A', token, { taken: true });
  // a parcel vehicle has none
  const pickup = await make(); await start(pickup.token, 'DM 77-2');
  assert.equal((await ok('GET', '/guest', pickup.token)).live.seats, null);
  await no(409, 'GET', '/guest/seats', pickup.token);
  await endTrip((await ok('GET', '/guest', pickup.token)).trip.id);
});

test('a parcel vehicle takes parcels: the office loads them, and the driver with the link hands them over, also after the end', async () => {
  const type = (await ok('POST', '/admin/types', T.boss, { name: 'Pickup cash', category: 'parcel', load_kg: 100, needs: ['cod'] })).id;
  const parcel = async (more) => (await ok('POST', '/admin/parcels', T.desk, { item: 'Books', weight_kg: 10, sender_name: 'Store', receiver_name: 'Rahim', receiver_phone: '01711111111', pickup: 'Depot', dropoff: 'Mirpur', ...more })).id;
  const { token } = await make({ type_id: type, branch_id: S.north });
  await no(409, 'GET', '/guest/parcels', token);
  const { trip } = await start(token, 'DM 88-1');
  let page = await ok('GET', '/guest', token);
  assert.deepEqual([page.parcels, page.live.seats], [true, null]);
  assert.deepEqual([(await live(trip)).trip.type, (await live(trip)).trip.load.limit], ['parcel', 100]);
  assert.equal((await ok('GET', '/buses', T.rider)).some((b) => b.trip?.id === trip), false);
  assert.deepEqual(await ok('GET', '/guest/parcels', token), []);

  const paid = await parcel({ cod_amount: 500 }), away = await parcel(), later = await parcel({ secure: true });
  assert.ok((await ok('GET', `/admin/parcels/${paid}/trips`, T.desk)).some((t) => t.tripId === trip && t.ok), 'the office can choose this trip');
  const before = (await ok('GET', '/guest', token)).live.rev;
  for (const p of [paid, away, later]) await ok('POST', `/admin/parcels/${p}/load`, T.desk, { trip_id: trip });
  assert.ok((await sync(token, fix(trip, HERE))).live.rev > before, 'the page hears that there is something new');
  const list = await ok('GET', '/guest/parcels', token);
  assert.deepEqual(list.map((p) => [p.id, p.cod, p.needsCode, p.now]), [[paid, 500, false, true], [away, 0, false, true], [later, 0, true, true]]);
  assert.ok(list.every((p) => !('code' in p)), 'the code is the receiver’s');

  await no(409, 'POST', `/guest/parcels/${paid}/deliver`, token, {});
  await ok('POST', `/guest/parcels/${paid}/deliver`, token, { cash: 450 });
  await ok('POST', `/guest/parcels/${away}/failed`, token, { reason: 'Nobody home' });
  const other = await make({ type_id: type, branch_id: S.north });
  const otherTrip = (await start(other.token, 'DM 88-2')).trip;
  assert.deepEqual(await ok('GET', '/guest/parcels', other.token), []);
  await no(404, 'POST', `/guest/parcels/${later}/failed`, other.token, { reason: 'x' });
  await endTrip(trip);
  await no(409, 'POST', `/guest/parcels/${later}/deliver`, token, { code: 'nope' });
  const code = (await ok('GET', '/admin/parcels', T.desk)).find((p) => p.id === later).code;
  await ok('POST', `/guest/parcels/${later}/deliver`, token, { code });
  const row = (await ok('GET', `/history?date=${new Date().toLocaleDateString('en-CA')}`, T.desk)).find((t) => t.trip_id === trip);
  assert.deepEqual(row.parcels, { total: 3, delivered: 2, failed: 1, open: 0, kg: 30, cash: 450, differ: 0 });
  assert.equal(row.riders, null);
  await endTrip(otherTrip);
  await ok('POST', `/admin/parcels/${away}/unload`, T.desk);

  // One for people and parcels has both.
  const both = await make({ type_id: (await ok('POST', '/admin/types', T.boss, { name: 'Both', category: 'mixed', seats: 4, load_kg: 50, needs: ['seats', 'cod'] })).id });
  const two = await start(both.token, 'DM 88-3');
  page = await ok('GET', '/guest', both.token);
  assert.deepEqual([page.parcels, page.live.seats.offered, (await ok('GET', '/guest/seats', both.token)).booking], [true, 4, false]);
  await endTrip(two.trip);
});

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(400, 7)]);
const raw = async (method, p, token, body) => { const r = await fetch(`${BASE}/api${p}`, { method, headers: { authorization: `Bearer ${token}`, ...(body && { 'content-type': 'image/jpeg' }) }, body }); return { status: r.status, bytes: Buffer.from(await r.arrayBuffer()) }; };
const goodsPictures = () => db.prepare("SELECT COUNT(*) AS n FROM files WHERE kind = 'goods'").get().n;
const parcelRow = async (id, token = T.desk) => (await ok('GET', '/admin/parcels', token)).find((p) => p.id === id);
const counts = (p) => p.items.map((i) => [i.name, i.qty, i.unit, i.loaded, i.received]);

test('the link can carry an order: the driver counts it when loading, and the receiver counts it again', async () => {
  const type = (await ok('POST', '/admin/types', T.boss, { name: 'Pickup goods', category: 'parcel', load_kg: 100, needs: ['cod'] })).id;
  const items = [{ name: 'White thread', qty: 10, unit: 'carton' }, { name: 'Rice', qty: 2.5, unit: 'sack' }], order = { items, weight_kg: 60, receiver_name: 'Rahim', receiver_phone: '01711111111', dropoff: 'Mirpur 10' };
  const ask = (more, instant = {}) => ['POST', '/admin/instant', T.boss, { type_id: type, branch_id: S.north, ...instant, order: { ...order, ...more } }];
  await no(400, ...ask({ weight_kg: 101 })); // more than the vehicle may carry
  await no(400, ...ask({ dropoff: '' })); // nobody knows where to
  assert.equal((await call(...ask({ items: [] }))).status, 400);
  await no(400, ...ask({}, { type_id: (await ok('POST', '/admin/types', T.boss, { name: 'People only', category: 'passenger', seats: 4 })).id }));
  await no(400, ...ask({ cod_amount: 5 }, { type_id: S.type })); // this type takes no cash

  const { token, parcel, id } = await ok(...ask({}));
  assert.deepEqual([parcel.item, parcel.status, parcel.forLink, parcel.senderName, parcel.dropoff, parcel.loadedAt], ['White thread, Rice', 'waiting', true, S.name, 'Mirpur 10', null]);
  assert.deepEqual(counts(parcel), [['White thread', 10, 'carton', null, null], ['Rice', 2.5, 'sack', null, null]]);
  assert.deepEqual((await row(id)).carries, [{ id: parcel.id, item: parcel.item }]);
  const [thread, rice] = parcel.items;
  assert.equal((await raw('POST', `/admin/parcels/${parcel.id}/items/${thread.id}/photo`, T.desk, Buffer.from('no picture'))).status, 400);
  assert.equal((await raw('POST', `/admin/parcels/${parcel.id}/items/${thread.id}/photo`, T.southdesk, JPEG)).status, 404);
  for (let n = 0; n < 2; n++) assert.equal((await raw('POST', `/admin/parcels/${parcel.id}/items/${thread.id}/photo`, T.desk, JPEG)).status, 201);
  assert.equal(goodsPictures(), 1, 'a better picture takes the place of the first');

  const before = await ok('GET', '/guest', token);
  assert.deepEqual(before.order, [{ pickup: S.base, dropoff: 'Mirpur 10', weightKg: 60, items }], 'the driver sees what it is about before the start, and nobody’s phone number');
  const { trip } = await start(token, 'DM 90-1');
  assert.equal((await ok('GET', '/guest', token)).order, undefined);
  let [mine] = await ok('GET', '/guest/parcels', token);
  assert.deepEqual([mine.id, mine.status, mine.items.length, (await live(trip)).trip.load.kg], [parcel.id, 'on_trip', 2, 60]);
  const picture = await raw('GET', `/guest/parcels/${parcel.id}/pictures/${mine.items[0].photo}`, token);
  assert.deepEqual([picture.status, picture.bytes.equals(JPEG)], [200, true]);

  // Loading: eight cartons instead of ten.
  await no(409, 'POST', `/guest/parcels/${parcel.id}/deliver`, token, { items: [{ id: thread.id, n: 10 }, { id: rice.id, n: 2.5 }] }); // count them first
  await no(400, 'POST', `/guest/parcels/${parcel.id}/count`, token, { items: [{ id: thread.id, n: 8 }] }); // and all of them
  assert.equal((await raw('POST', `/guest/parcels/${parcel.id}/photo/load`, token, JPEG)).status, 409, 'nothing was counted yet');
  await ok('POST', `/guest/parcels/${parcel.id}/count`, token, { items: [{ id: thread.id, n: 8 }, { id: rice.id, n: 2.5 }], note: 'Two are wet' });
  assert.equal((await raw('POST', `/guest/parcels/${parcel.id}/photo/load`, token, JPEG)).status, 201);
  let seen = await parcelRow(parcel.id);
  assert.deepEqual([counts(seen), seen.loadNote, seen.differs, seen.loadedAt > 0], [[['White thread', 10, 'carton', 8, null], ['Rice', 2.5, 'sack', 2.5, null]], 'Two are wet', 'open', true]);
  assert.equal((await raw('GET', `/admin/parcels/${parcel.id}/pictures/${seen.loadPhoto}`, T.desk)).status, 200);
  assert.deepEqual((await ok('GET', '/admin/parcels/differing', T.desk)).map((p) => p.id), [parcel.id], 'the office is told');
  assert.deepEqual(await ok('GET', '/admin/parcels/differing', T.southdesk), []);
  await no(404, 'POST', `/admin/parcels/${parcel.id}/seen`, T.southdesk);
  await ok('POST', `/admin/parcels/${parcel.id}/seen`, T.desk);
  assert.deepEqual([(await ok('GET', '/admin/parcels/differing', T.desk)).length, (await parcelRow(parcel.id)).differs], [0, 'seen']);

  // Hand-over: what the receiver got is held against what was loaded, not against the order.
  await no(409, 'POST', `/guest/parcels/${parcel.id}/deliver`, token, {}); // the receiver counts too
  await ok('POST', `/guest/parcels/${parcel.id}/deliver`, token, { items: [{ id: thread.id, n: 7 }, { id: rice.id, n: 2.5 }], note: 'One is missing' });
  assert.equal((await raw('POST', `/guest/parcels/${parcel.id}/photo/handover`, token, JPEG)).status, 201);
  seen = await parcelRow(parcel.id);
  assert.deepEqual([seen.status, counts(seen)[0], seen.gotNote, seen.differs, seen.gotPhoto > 0], ['delivered', ['White thread', 10, 'carton', 8, 7], 'One is missing', 'open', true]);
  const log = (await ok('GET', '/admin/activity', T.desk)).map((a) => a.text);
  assert.ok(log.some((x) => /White thread 8 of 10 cartons/.test(x)) && log.some((x) => /White thread 7 of 8 cartons/.test(x)), log.slice(0, 6).join('\n'));
  assert.ok((await ok('GET', `/admin/links/parcel/${parcel.id}`, T.desk)).groups.some((g) => g.title === 'Goods' && g.items.some((i) => i.more.includes('received 7'))));
  await endTrip(trip);
  const report = (await ok('GET', `/history?date=${new Date().toLocaleDateString('en-CA')}`, T.desk)).find((t) => t.trip_id === trip);
  assert.deepEqual(report.parcels, { total: 1, delivered: 1, failed: 0, open: 0, kg: 60, cash: 0, differ: 1 });

  // The pictures go 90 days after the delivery, however old they are.
  const cleanUp = () => execFileSync('node', ['--input-type=module', '-e', "const { forgetOldPictures } = await import('./src/goods.js'); await forgetOldPictures(); process.exit();"], { env });
  db.prepare("UPDATE files SET created_at = 1 WHERE kind = 'goods'").run();
  cleanUp();
  assert.equal(goodsPictures(), 3);

  // Another driver has nothing to do with it.
  const other = await make({ type_id: type, branch_id: S.north }), second = (await start(other.token, 'DM 90-2')).trip;
  for (const [m, p, body] of [['GET', `/pictures/${thread.photo ?? seen.items[0].photo}`], ['POST', '/count', { items: [{ id: thread.id, n: 1 }] }], ['POST', '/photo/handover', JPEG]]) assert.equal((await (body === JPEG ? raw(m, `/guest/parcels/${parcel.id}${p}`, other.token, body) : call(m, `/guest/parcels/${parcel.id}${p}`, other.token, body))).status, 404, p);
  await endTrip(second);
  db.prepare('UPDATE parcels SET done_at = 1 WHERE id = ?').run(parcel.id);
  cleanUp();
  assert.equal(goodsPictures(), 0);
});

test('an order outlives its link, and its list is changed, moved and counted anew', async () => {
  const items = [{ name: 'Chairs', qty: 4, unit: 'piece' }, { name: 'Tables', qty: 1, unit: 'piece' }];
  const { id, parcel } = await make({ branch_id: S.north, to: { name: 'Savar shop', ...THERE }, order: { items, weight_kg: 90, receiver_name: 'Karim' } });
  assert.deepEqual([parcel.dropoff, parcel.receiverPhone], ['Savar shop', ''], 'where the trip goes, when nothing else is said');
  assert.equal((await raw('POST', `/admin/parcels/${parcel.id}/items/${parcel.items[1].id}/photo`, T.desk, JPEG)).status, 201);
  const had = goodsPictures();
  await ok('DELETE', `/admin/instant/${id}`, T.boss);
  assert.deepEqual([(await parcelRow(parcel.id)).status, (await parcelRow(parcel.id)).forLink], ['waiting', false], 'it waits for another trip');
  await ok('PATCH', `/admin/parcels/${parcel.id}`, T.desk, { items: [{ id: parcel.items[0].id, name: 'Chairs', qty: 6, unit: 'piece' }, { name: 'Lamps', qty: 3, unit: 'piece' }] });
  let now = await parcelRow(parcel.id);
  assert.deepEqual([now.item, counts(now).map((x) => x.slice(0, 2)), now.items[0].id, goodsPictures()], ['Chairs, Lamps', [['Chairs', 6], ['Lamps', 3]], parcel.items[0].id, had - 1]);
  await no(400, 'PATCH', `/admin/parcels/${parcel.id}`, T.desk, { items: [{ id: 999999, name: 'Not ours', qty: 1, unit: 'piece' }] });

  const one = await make({ branch_id: S.north }), two = await make({ branch_id: S.north });
  const first = (await start(one.token, 'DM 91-1')).trip, second = (await start(two.token, 'DM 91-2')).trip;
  assert.deepEqual(await ok('GET', '/guest/parcels', one.token), [], 'a link brings only its own order');
  await ok('POST', `/admin/parcels/${parcel.id}/load`, T.desk, { trip_id: first });
  const all = (n) => ({ items: now.items.map((i) => ({ id: i.id, n: i.qty + n })) });
  await ok('POST', `/guest/parcels/${parcel.id}/count`, one.token, all(1));
  assert.equal((await parcelRow(parcel.id)).differs, 'open', 'more than ordered is a difference too');
  await ok('POST', `/guest/parcels/${parcel.id}/count`, one.token, all(0)); // counted wrong the first time
  assert.equal((await parcelRow(parcel.id)).differs, null);
  await ok('POST', `/admin/trips/${first}/move`, T.boss, { to: second });
  now = await parcelRow(parcel.id);
  assert.deepEqual([now.tripId, now.loadedAt, counts(now)[0][3]], [second, null, null], 'the next driver counts for themselves');
  await ok('POST', `/admin/parcels/${parcel.id}/deliver`, T.desk, { received_by: 'Karim' }); // the office may finish it without a count
  assert.deepEqual([(await parcelRow(parcel.id)).status, counts(await parcelRow(parcel.id))[0][4]], ['delivered', null]);
  await endTrip(first); await endTrip(second);

  // A plain parcel takes a list too, and loses its pictures with it.
  const plain = (await ok('POST', '/admin/parcels', T.desk, { items: [{ name: 'Books', qty: 12, unit: 'piece' }], weight_kg: 5, sender_name: 'Store', receiver_name: 'Rahim', receiver_phone: '01711111111', pickup: 'Depot', dropoff: 'Mirpur' })).id;
  await no(400, 'POST', '/admin/parcels', T.desk, { weight_kg: 5, sender_name: 'Store', receiver_name: 'Rahim', receiver_phone: '01711111111', pickup: 'Depot', dropoff: 'Mirpur' });
  const line = (await parcelRow(plain)).items[0].id, kept = goodsPictures();
  assert.equal((await raw('POST', `/admin/parcels/${plain}/items/${line}/photo`, T.desk, JPEG)).status, 201);
  await ok('DELETE', `/admin/parcels/${plain}`, T.desk);
  assert.equal(goodsPictures(), kept);
});

test('the driver with the link writes down tolls too, when the company works with costs', async () => {
  const { token } = await make({ branch_id: S.north });
  await no(409, 'GET', '/guest/costs', token);
  const { trip } = await start(token, 'DM 99-1');
  assert.equal((await ok('GET', '/guest', token)).costs, false);
  await no(403, 'POST', '/guest/costs', token, { kind: 'toll', amount: 60 });
  await ok('PATCH', '/admin/org', T.boss, { costs: true });
  assert.equal((await ok('GET', '/guest', token)).costs, true);
  const { key } = await ok('POST', '/guest/costs', token, { kind: 'toll', amount: 60 });
  const picture = await fetch(`${BASE}/api/guest/costs/${key}/photo`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'image/jpeg' }, body: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 7)]) });
  assert.equal(picture.status, 201);
  await endTrip(trip);
  await ok('POST', '/guest/costs', token, { kind: 'case', amount: 500 }); // remembered after the end
  assert.deepEqual((await ok('GET', '/guest/costs', token)).map((c) => [c.kind, c.photo]), [['case', false], ['toll', true]]);
  const row = (await ok('GET', `/history?date=${new Date().toLocaleDateString('en-CA')}`, T.boss)).find((t) => t.trip_id === trip);
  assert.deepEqual(row.spent, { total: 560, toll: 60, case: 500 });
  assert.deepEqual((await ok('GET', '/guest/bills', token)).trips.map((t) => [t.id, t.total]), [[trip, 560]]);
  assert.equal((await ok('GET', `/admin/trips/${trip}/bill`, T.boss)).total, 560);
  const other = await make(), second = (await start(other.token, 'DM 99-2')).trip;
  assert.deepEqual(await ok('GET', '/guest/costs', other.token), []);
  await no(404, 'DELETE', `/guest/costs/${key}`, other.token);
  await endTrip(second);
  await ok('DELETE', `/guest/costs/${key}`, token);
  await ok('PATCH', '/admin/org', T.boss, { costs: false });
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
