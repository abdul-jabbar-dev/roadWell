// The contact with a driver on the road: the office hears at once when it breaks, and can call out to the driver.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { io } from 'socket.io-client';

const PORT = 3176, BASE = `http://localhost:${PORT}`, SILENT = 2500;
let tmp, proc;
const T = {}, S = {}, open = [];
async function call(method, p, token, body) {
  const res = await fetch(`${BASE}/api${p}`, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
}
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[0]} ${a[1]}: ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const no = async (status, ...a) => { const r = await call(...a); assert.equal(r.status, status, `${a[0]} ${a[1]}: ${JSON.stringify(r.data)}`); return r.data; };
const login = async (email) => (await call('POST', '/auth/login', null, { email, password: 'password123' })).data.token;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, fn, ms = 4000) => { const end = Date.now() + ms; for (;;) { const x = await fn(); if (x) return x; if (Date.now() > end) assert.fail(`never: ${what}`); await wait(50); } };
/** A connection that writes down all it hears. `ack`: what the page of a driver does by itself. */
const listen = (token, ack = true) => new Promise((resolve, reject) => {
  const s = io(BASE, { auth: { token }, transports: ['websocket'], reconnection: false, forceNew: true }), heard = [];
  open.push(s);
  s.onAny((e, d, reply) => { heard.push([e, d]); if (ack && typeof reply === 'function') reply(); });
  s.on('connect', () => resolve({ s, heard, of: (e) => heard.filter(([x]) => x === e).map(([, d]) => d) }));
  s.on('connect_error', reject);
});
/** A connection that asks for the updates of vehicles together, as the web page does. */
const batched = (token) => new Promise((resolve, reject) => {
  const s = io(BASE, { auth: { token, batch: 1 }, transports: ['websocket'], reconnection: false, forceNew: true }), heard = [];
  open.push(s);
  s.onAny((e, d, reply) => { heard.push([e, d]); if (typeof reply === 'function') reply(); });
  s.on('connect', () => resolve({ s, heard, of: (e) => heard.filter(([x]) => x === e).map(([, d]) => d) }));
  s.on('connect_error', reject);
});
const drive = (s, lat = 23.9) => new Promise((r) => { s.emit('driver:location', { lat, lng: 90.4, accuracy: 5, speed: 5, ts: Date.now() }, r); });
const linkOf = async (bus, token = T.boss) => (await ok('GET', '/buses', token)).find((b) => b.busId === bus)?.link?.kind ?? null;
const linksHeard = (l, bus) => l.of('bus:update').filter((b) => b.busId === bus).map((b) => b.link?.kind ?? null);

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'routewell-contact-'));
  const env = { ...process.env, DB_FILE: path.join(tmp, 't.sqlite'), FILES_DIR: path.join(tmp, 'files'), PORT: String(PORT), JWT_SECRET: 'test-secret', ROAD_URL: '', SILENT_MS: String(SILENT) };
  for (const k of ['DATABASE_URL', 'SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'S3_ENDPOINT']) delete env[k];
  execFileSync('node', ['src/seed.js'], { env, stdio: 'ignore' });
  proc = spawn('node', ['src/index.js'], { env, stdio: ['ignore', 'ignore', 'inherit'] });
  await until('server', () => fetch(`${BASE}/readyz`).then((r) => r.ok, () => false), 10_000);
  const db = new Database(env.DB_FILE);
  db.prepare('UPDATE organizations SET max_buses = 20').run();
  db.close();
  T.boss = await login('admin@demo.test');
  T.owner = await login('owner@demo.test');
  for (const name of ['north', 'south']) S[name] = (await ok('POST', '/admin/branches', T.boss, { name, code: name.toUpperCase() })).id;
  S.type = (await ok('POST', '/admin/types', T.boss, { name: 'Van X', category: 'parcel', load_kg: 900 })).id;
  const person = async (key, role, extra) => { const { id } = await ok('POST', '/admin/users', T.boss, { name: `${key} person`, email: `${key}7@demo.test`, password: 'password123', role, ...extra }); T[key] = await login(`${key}7@demo.test`); return id; };
  await person('desk', 'admin', { access: { level: 'dispatcher', branch_ids: [S.north] } });
  await person('southdesk', 'admin', { access: { level: 'branch', branch_ids: [S.south] } });
  await person('watcher', 'admin', { access: { level: 'dispatcher', branch_ids: [S.south], track_all: true } });
  await person('rider', 'rider', { branch_id: S.north });
  for (const n of [1, 2]) {
    const driver = await person(`driver${n}`, 'driver', { branch_id: S.north });
    S[`bus${n}`] = (await ok('POST', '/admin/buses', T.boss, { name: `Bus N${n}`, plate: `N-${n}`, branch_id: S.north })).id;
    const at = Date.now();
    S[`trip${n}`] = (await ok('POST', '/admin/trips', T.boss, { route_id: null, driver_id: driver, bus_id: S[`bus${n}`], type: 'passenger', stops: [{ name: 'A', lat: 23.9, lng: 90.4, at }, { name: 'B', lat: 23.7, lng: 90.4, at: at + 3_600_000 }] })).id;
  }
  await ok('POST', '/super/orgs', T.owner, { name: 'Other', base: { name: 'B', lat: 22.36, lng: 91.78 }, max_buses: 2, admin: { name: 'Other admin', email: 'admin@o.test', password: 'password123' } });
  T.other = await login('admin@o.test');
});
after(() => { for (const s of open) s.close(); proc?.kill(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('a trip that has not started is not missed', async () => {
  const d = await listen(T.driver1);
  d.s.emit('driver:gps_lost');
  d.s.close();
  await wait(SILENT + 1000);
  assert.equal(await linkOf(S.bus1), null);
});

test('a lost connection is told at once to the office of the branch, and is over with the next position', async () => {
  const desk = await listen(T.desk), south = await listen(T.southdesk), other = await listen(T.other);
  const d = await listen(T.driver1);
  assert.deepEqual(await drive(d.s), { ok: true });
  d.s.close();
  await until('disconnected', () => linksHeard(desk, S.bus1).includes('net'), SILENT + 1500);
  assert.equal(desk.of('bus:update').at(-1).online, true, 'the position itself is still fresh');
  assert.ok(desk.of('bus:update').at(-1).link.ms >= 0);
  assert.deepEqual([linksHeard(south, S.bus1), linksHeard(other, S.bus1)], [[], []]);
  const again = await listen(T.driver1);
  await drive(again.s);
  await until('back', () => linksHeard(desk, S.bus1).at(-1) === null);
  S.d1 = again;
});

test('a page that is loaded again is no alarm', async () => {
  const desk = await listen(T.desk);
  S.d1.s.close();
  S.d1 = await listen(T.driver1);
  await wait(1100);
  await drive(S.d1.s);
  await wait(2500);
  assert.ok(!linksHeard(desk, S.bus1).includes('net'));
});

test('no location: told by the phone, or noticed when it is connected but silent', async () => {
  const desk = await listen(T.desk);
  await drive(S.d1.s);
  S.d1.s.emit('driver:gps_lost');
  S.d1.s.emit('driver:gps_lost');
  await until('no location', () => linksHeard(desk, S.bus1).at(-1) === 'gps', 1000);
  assert.equal(linksHeard(desk, S.bus1).filter((k) => k === 'gps').length, 1, 'said once');
  await wait(1000);
  await drive(S.d1.s);
  await until('found', () => linksHeard(desk, S.bus1).at(-1) === null, 1000);
  await until('silent', () => linksHeard(desk, S.bus1).at(-1) === 'gps', SILENT + 2000);
  await drive(S.d1.s);
});

test('a phone app sends over HTTP: silence is a lost connection, and a break is not', async () => {
  const pos = () => ok('POST', '/driver/location', T.driver2, { lat: 23.9, lng: 90.4, accuracy: 5, speed: 5, ts: Date.now() });
  await pos();
  const socket = await listen(T.driver2); // the app shows the map with it, and drops it in the background
  socket.s.close();
  await wait(1200);
  await pos();
  await wait(1200);
  assert.equal(await linkOf(S.bus2), null, 'its socket says nothing about its positions');
  await until('silent', async () => (await linkOf(S.bus2)) === 'net', SILENT + 2000);
  await ok('POST', '/driver/sync', T.driver2, { sentAt: Date.now(), items: [{ k: 'pause', trip: S.trip2, ts: Date.now() + 1 }] });
  assert.equal(await linkOf(S.bus2), null);
});

test('message: reaches the driver, who confirms it, and the office sees both', async () => {
  const boss = await listen(T.boss), rider = await listen(T.rider), other = await listen(T.other);
  await ok('POST', `/admin/trips/${S.trip1}/messages`, T.desk, { text: '  অফিসে ফোন করুন ' });
  const m = await until('message', () => S.d1.of('driver:message')[0]);
  assert.deepEqual([m.trip, m.kind, m.text], [S.trip1, 'text', 'অফিসে ফোন করুন']);
  const list = () => ok('GET', `/admin/trips/${S.trip1}/messages`, T.boss);
  const [seenBy] = await until('delivered', async () => { const l = await list(); return l[0]?.deliveredAt && l; });
  assert.deepEqual([seenBy.by, seenBy.seenAt], ['desk person', null]);
  S.d1.s.emit('driver:seen', m.id);
  await until('seen', async () => (await list())[0].seenAt);
  await until('told', () => boss.of('messages').length >= 2);
  assert.ok(boss.of('messages').every((x) => JSON.stringify(x) === JSON.stringify({ trip: S.trip1 })), 'no words in what everybody hears');
  for (const x of [rider, other, boss]) assert.equal(x.of('driver:message').length, 0);
  assert.deepEqual([rider.of('messages'), other.of('messages')], [[], []]);
});

test('message to a phone without internet waits for it, and only the newest poke counts', async () => {
  S.d1.s.close();
  await ok('POST', `/admin/trips/${S.trip1}/messages`, T.desk, {});
  await ok('POST', `/admin/trips/${S.trip1}/messages`, T.desk, {});
  await ok('POST', `/admin/trips/${S.trip1}/messages`, T.desk, { text: 'Turn on the location' });
  assert.ok((await ok('GET', `/admin/trips/${S.trip1}/messages`, T.desk)).slice(1).every((m) => !m.deliveredAt));
  S.d1 = await listen(T.driver1);
  await wait(300);
  assert.deepEqual(S.d1.of('driver:message').map((m) => m.kind), ['poke', 'text']);
  S.d1.s.close();
  S.d1 = await listen(T.driver1);
  await wait(300);
  assert.equal(S.d1.of('driver:message').length, 2, 'not confirmed yet, so it comes again');
  const other = await listen(T.driver2);
  other.s.emit('driver:seen', S.d1.of('driver:message')[0].id);
  await wait(200);
  assert.equal((await ok('GET', `/admin/trips/${S.trip1}/messages`, T.desk)).filter((m) => m.seenAt).length, 1, 'only the driver it is for confirms');
});

test('the app of a driver, with its screen off, gets them with the answer to its positions', async () => {
  S.d1.s.close();
  await ok('POST', `/admin/trips/${S.trip1}/messages`, T.desk, { text: 'Take the other road' });
  const sync = (more) => ok('POST', '/driver/sync', T.driver1, { sentAt: Date.now(), items: [], ...more });
  const got = (await sync({ seen: [] })).messages, m = got.find((x) => x.text === 'Take the other road');
  assert.ok(m);
  assert.ok((await sync({ seen: [] })).messages.some((x) => x.id === m.id), 'not confirmed yet, so it comes again');
  assert.ok(!(await sync({ seen: got.map((x) => x.id) })).messages.some((x) => x.id === m.id));
  assert.ok((await ok('GET', `/admin/trips/${S.trip1}/messages`, T.desk)).find((x) => x.id === m.id).seenAt);
  assert.equal((await call('POST', '/driver/sync', T.driver1, { sentAt: Date.now(), items: [], seen: ['x'] })).status, 400);
  // The app of today tells each thing once, and a request without news says nothing about messages.
  const list = () => ok('GET', `/admin/trips/${S.trip1}/messages`, T.desk), of = async (id) => (await list()).find((x) => x.id === id);
  assert.ok(!('messages' in await sync()), 'nothing new, nothing said');
  const { id } = await ok('POST', `/admin/trips/${S.trip1}/messages`, T.desk, { text: 'Come back' });
  assert.deepEqual((await sync()).messages.map((x) => x.id), [id]);
  assert.deepEqual((await sync()).messages.map((x) => x.id), [id], 'the answer may have been lost');
  assert.equal((await of(id)).deliveredAt, null);
  assert.ok(!('messages' in await sync({ got: [id] })), 'it arrived, so it does not come again');
  assert.ok((await of(id)).deliveredAt); assert.equal((await of(id)).seenAt, null);
  assert.ok(!('messages' in await sync()));
  assert.deepEqual((await sync({ seen: [] })).messages.map((x) => x.id), [id], 'an app that was closed asks again');
  assert.deepEqual((await sync({ seen: [id] })).messages, []); assert.ok((await of(id)).seenAt);
  S.d1 = await listen(T.driver1); // the tests after this one drive on
});

test('who may not: other branches, other organizations, riders and drivers', async () => {
  const p = `/admin/trips/${S.trip1}/messages`;
  for (const who of ['southdesk', 'watcher', 'other']) for (const method of ['POST', 'GET']) await no(404, method, p, T[who], method === 'POST' ? { text: 'Hi' } : undefined);
  for (const who of ['rider', 'driver1']) await no(403, 'POST', p, T[who], { text: 'Hi' });
  await no(400, 'POST', p, T.desk, { text: 'x'.repeat(201) });
  await no(404, 'POST', '/admin/trips/999999/messages', T.desk, {});
});

test('a driver from outside: the same, with every answer to the phone', async () => {
  const desk = await listen(T.desk);
  const { id, token } = await ok('POST', '/admin/instant', T.boss, { type_id: S.type, branch_id: S.north });
  assert.ok(id);
  const { trip } = await ok('POST', '/guest/start', token, { name: 'Karim', phone: '01711000000', plate: 'OUT-1', position: { lat: 23.7, lng: 90.4 } });
  const sync = (more = {}, ...items) => ok('POST', '/guest/sync', token, { sentAt: Date.now(), items, ...more });
  const at = () => ({ k: 'fix', trip, lat: 23.7, lng: 90.4, speed: 3, ts: Date.now() });
  const first = await sync({}, at());
  assert.deepEqual(first.messages, []);
  const { busId: bus } = await until('on the map', () => desk.of('bus:update').find((b) => b.trip?.id === trip));
  await sync({ gps: false });
  await until('no location', () => linksHeard(desk, bus).at(-1) === 'gps', 1000);
  await ok('POST', `/admin/trips/${trip}/messages`, T.desk, { text: 'Turn on the location' });
  const { messages: [m] } = await sync({ gps: false });
  assert.equal(m.text, 'Turn on the location');
  assert.deepEqual((await sync({ seen: [m.id] }, at())).messages, []);
  assert.ok((await ok('GET', `/admin/trips/${trip}/messages`, T.desk))[0].seenAt);
  await until('location again', () => linksHeard(desk, bus).at(-1) === null, 1000); // the socket may be a moment behind the answer
  await until('silent', () => linksHeard(desk, bus).at(-1) === 'net', SILENT + 2000);
  await sync();
  assert.equal(await linkOf(bus), 'gps', 'the phone is there again, but its position is not');
  await ok('POST', `/admin/trips/${trip}/end`, T.boss);
  await no(404, 'GET', `/admin/trips/${trip}/messages`, T.desk);
});

test('other drivers and riders hear a movement now and then, and anything else at once; the way driven is kept', async () => {
  await drive(S.d1.s); // so that an alarm of before is over
  await wait(950);
  const boss = await listen(T.boss), rider = await listen(T.rider), other = await listen(T.driver2), own = await listen(T.driver1);
  for (let i = 0; i < 5; i++) { await drive(S.d1.s, 23.9 - i * 0.002); await wait(950); }
  const count = (l) => linksHeard(l, S.bus1).length;
  assert.equal(count(boss), 5);
  assert.equal(count(own), 5, 'their own vehicle');
  assert.ok(count(rider) >= 2 && count(rider) <= 3, `rider heard ${count(rider)}`);
  assert.equal(count(other), 1);
  await ok('POST', '/driver/report', T.driver1, { kind: 'jam' });
  await until('told', () => [rider, other].every((l) => l.of('bus:update').at(-1).report?.kind === 'jam'), 500);
  const path = await ok('GET', `/admin/trips/${S.trip1}/path`, T.boss);
  assert.ok(path.points.length >= 5, `${path.points.length} points`);
});

test('SOS: the office of the branch hears it at once, others never, and the driver learns that it was seen', async () => {
  const desk = await listen(T.desk), south = await listen(T.southdesk), other = await listen(T.other), rider = await listen(T.rider), colleague = await listen(T.driver2);
  const d = await listen(T.driver1);
  await drive(d.s);
  const calls = (l) => l.of('sos').at(-1) ?? [];
  await ok('POST', '/driver/sos', T.driver1);
  await until('office', () => calls(desk).length === 1, 1000);
  assert.deepEqual([calls(desk)[0].busId, calls(desk)[0].tripId], [S.bus1, S.trip1]);
  assert.ok(calls(desk)[0].driverName && calls(desk)[0].at);
  const at = calls(desk)[0].at;
  await ok('POST', '/driver/sos', T.driver1); // pressed again: one call, from the first time
  const late = await listen(T.boss);
  await until('a page opened afterwards', () => calls(late).length === 1, 1000);
  assert.equal(calls(desk)[0].at, at);
  for (const [who, l] of [['another branch', south], ['another organization', other], ['a rider', rider], ['a colleague', colleague]]) assert.equal(calls(l).length, 0, who);
  await no(404, 'DELETE', `/admin/buses/${S.bus1}/sos`, T.southdesk);
  await no(403, 'DELETE', `/admin/buses/${S.bus1}/sos`, T.driver2);
  await ok('DELETE', `/admin/buses/${S.bus1}/sos`, T.desk);
  await until('closed', () => calls(desk).length === 0, 1000);
  await until('the driver is told', () => d.of('driver:message').some((m) => m.kind === 'sos'), 1000);
  await no(404, 'DELETE', `/admin/buses/${S.bus1}/sos`, T.desk);
});

test('SOS: a driver with a link can call, and the call stays when the trip is ended', async () => {
  const desk = await listen(T.desk);
  const { token } = await ok('POST', '/admin/instant', T.boss, { type_id: S.type, branch_id: S.north });
  await no(409, 'POST', '/guest/sos', token);
  const { trip } = await ok('POST', '/guest/start', token, { name: 'Rahim', phone: '01711000001', plate: 'OUT-2', position: { lat: 23.7, lng: 90.4 } });
  await ok('POST', '/guest/sos', token);
  const call = () => (desk.of('sos').at(-1) ?? []).find((c) => c.tripId === trip);
  await until('office', () => call()?.driverPhone === '01711000001', 1000);
  await ok('POST', `/admin/trips/${trip}/end`, T.boss);
  assert.ok(call(), 'still there');
  await ok('DELETE', `/admin/buses/${call().busId}/sos`, T.desk);
  await until('closed', () => !call(), 1000);
});

test('a trip that is over is not missed', async () => {
  const desk = await listen(T.desk);
  await drive(S.d1.s);
  await ok('POST', '/driver/stop', T.driver1, {});
  S.d1.s.close();
  await wait(SILENT + 1000);
  assert.ok(!linksHeard(desk, S.bus1).includes('net'));
  await no(404, 'POST', `/admin/trips/${S.trip1}/messages`, T.desk, {});
});

test('a page that asks for it gets the movements of all vehicles together, each vehicle once with its newest state', async () => {
  const office = await batched(T.boss), branch = await batched(T.desk), stranger = await batched(T.other), plain = await listen(T.boss);
  const one = await batched(T.driver1), two = await listen(T.driver2);
  await wait(1200);
  for (const l of [office, branch, stranger, plain, one]) l.heard.length = 0;
  await drive(one.s, 23.9001); await drive(two.s, 23.9002);
  await until('batch', () => office.of('bus:updates').flat().some((b) => b.busId === S.bus2), 2000);
  await wait(700);
  const got = office.of('bus:updates').flat();
  assert.equal(office.of('bus:update').length, 0, 'nothing one by one');
  assert.ok(office.of('bus:updates').length <= 2, `in ${office.of('bus:updates').length} messages`);
  // The same state as a page that is told one by one. (The GPS filter may smooth a few metres away.)
  for (const bus of [S.bus1, S.bus2]) assert.equal(got.filter((b) => b.busId === bus).at(-1).lat, plain.of('bus:update').filter((b) => b.busId === bus).at(-1).lat);
  assert.ok(branch.of('bus:updates').flat().some((b) => b.busId === S.bus1), 'a branch gets its own vehicles the same way');
  assert.equal(stranger.of('bus:updates').length + stranger.of('bus:update').length, 0, 'another organization hears nothing');
  assert.ok(plain.of('bus:update').length >= 2 && !plain.of('bus:updates').length, 'the phone app is told as before');
  assert.equal(one.of('bus:update').at(-1).busId, S.bus1, 'a driver hears of their own vehicle at once');
});

test('a new connection is told how long ago something changed, so that a page that just loaded does not load it all again', async () => {
  const hello = () => new Promise((resolve) => {
    const s = io(BASE, { auth: { token: T.boss }, transports: ['websocket'], reconnection: false, forceNew: true });
    open.push(s);
    s.on('config:now', (version, ago) => resolve({ version, ago }));
  });
  await ok('POST', '/admin/types', T.boss, { name: 'Van Y', category: 'parcel', load_kg: 100 });
  const fresh = await hello();
  assert.ok(fresh.ago >= 0 && fresh.ago < 3000, `just changed: ${fresh.ago}`);
  await wait(1500);
  const later = await hello();
  assert.equal(later.version, fresh.version);
  assert.ok(later.ago >= 1500, `${later.ago}`);
});

test('the list of trips: who calls for help comes first, then who drives; how far each one is and what is left', async () => {
  const people = {}, made = {};
  for (const n of [5, 6, 7]) {
    const { id } = await ok('POST', '/admin/users', T.boss, { name: `list ${n}`, email: `list${n}@demo.test`, password: 'password123', role: 'driver', branch_id: S.south });
    people[n] = await login(`list${n}@demo.test`);
    const bus = (await ok('POST', '/admin/buses', T.boss, { name: `Bus L${n}`, plate: `L-${n}`, branch_id: S.south })).id, at = Date.now();
    made[n] = { bus, trip: (await ok('POST', '/admin/trips', T.boss, { route_id: null, driver_id: id, bus_id: bus, type: 'passenger', stops: [{ name: 'A', lat: 23.9, lng: 90.4, at }, { name: 'B', lat: 23.7, lng: 90.4, at: at + 3_600_000 }] })).id };
  }
  const list = async (more = '') => (await ok('GET', `/admin/trips/list?week=1&branch=${S.south}${more}`, T.southdesk));
  const of = (l, n) => l.trips.find((t) => t.id === made[n].trip);
  const start = await list();
  assert.deepEqual([start.trips.length, start.counts.waiting, of(start, 5).share, of(start, 5).left, of(start, 5).from, of(start, 5).to], [3, 3, 0, null, 'A', 'B'], 'ready, not started');

  const send = (n, lat, ts) => ok('POST', '/driver/location', people[n], { lat, lng: 90.4, accuracy: 5, speed: 8, ts });
  await send(7, 23.9, Date.now());
  await wait(30);
  await send(6, 23.9, Date.now());
  const going = await list();
  assert.deepEqual(going.trips.map((t) => t.state), ['active', 'active', 'waiting']);
  assert.equal(going.trips.at(-1).id, made[5].trip, 'who has not left yet is last');
  assert.ok(of(going, 7).share < 0.05, 'at its start');
  assert.ok(of(going, 7).left > 0);
  assert.equal(of(await list(), 7).share, of(going, 7).share, 'the same within the minute');

  await ok('POST', '/driver/sos', people[7], {});
  await ok('POST', '/driver/sos', people[5], {});
  const alarm = await list();
  assert.deepEqual(new Set(alarm.trips.slice(0, 2).map((t) => t.id)), new Set([made[5].trip, made[7].trip]));
  assert.deepEqual([alarm.counts.sos, alarm.counts.active, alarm.counts.waiting], [2, 1, undefined]);
  await ok('DELETE', `/admin/buses/${made[7].bus}/sos`, T.southdesk);
  await ok('DELETE', `/admin/buses/${made[5].bus}/sos`, T.southdesk);
  assert.equal((await list()).counts.sos, undefined);
  assert.equal((await ok('GET', '/admin/trips/list', T.desk)).trips.some((t) => Object.values(made).some((m) => m.trip === t.id)), false, 'nothing of another branch');

  await ok('POST', `/admin/trips/${made[6].trip}/end`, T.boss);
  const after = await until('closed', async () => { const l = await list('&closed=5'); return l.counts.closed === 1 && l; });
  assert.deepEqual([after.closed[0].id, after.closed[0].from, after.closed[0].to, after.closed[0].endReason], [made[6].trip, 'A', 'B', 'admin']);

  await send(5, 23.8, Date.now());
  const half = of(await list(), 5);
  assert.ok(Math.abs(half.share - 0.5) < 0.02, `halfway: ${half.share}`);
  assert.deepEqual(start.trips[0].passed, {}, 'nothing passed before it begins');
  assert.deepEqual(half.passed, {}, 'it joined halfway: nobody knows when it was at the first stop');
  await send(7, 23.897, Date.now());
  const [left] = Object.values(of(await list(), 7).passed);
  assert.ok(Date.now() - left < 60_000, `when it left its first stop: ${left}`);
});
