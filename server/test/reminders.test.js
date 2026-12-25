// Notifications: each thing once, to the right person, on their device only, and nothing when it has solved itself.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import ece from 'http_ece';

const run = promisify(execFile); // unlike execFileSync it lets our service of the browser answer meanwhile
const PORT = 3192, BASE = `http://localhost:${PORT}`, PUSH = 'http://localhost:3180/', MIN = 60_000, HOUR = 60 * MIN;
let tmp, proc, db, env, service, R;
const T = {}, U = {}, S = {}, bus = {}, devices = {}, got = []; // got: what the service of the browser received, read as the device reads it
let answer = () => 201;
async function call(method, p, token, body) {
  const res = await fetch(`${BASE}/api${p}`, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
}
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[0]} ${a[1]}: ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const no = async (status, ...a) => { const r = await call(...a); assert.equal(r.status, status, `${a[0]} ${a[1]}: ${JSON.stringify(r.data)}`); return r.data; };
const login = async (email) => (await call('POST', '/auth/login', null, { email, password: 'password123' })).data.token;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, fn) => { for (let i = 0; i < 80; i++) { const x = await fn(); if (x) return x; await wait(50); } assert.fail(`never: ${what}`); };
const two = (n) => String(n).padStart(2, '0'), at = (ms) => { const d = new Date(Date.now() + ms); return `${two(d.getHours())}:${two(d.getMinutes())}`; };
const to = (name) => got.filter((m) => m.device === name);
const heard = (name, n = 1) => until(`${name} hears ${n}`, () => to(name).length >= n && to(name));
const quiet = async () => { await wait(600); const l = got.length; await wait(500); assert.equal(got.length, l, 'nothing more is said'); };
/** A phone that allows notifications: its own keys, and an address at the service of its browser. */
async function device(name, who, lang) {
  const key = crypto.createECDH('prime256v1'), auth = crypto.randomBytes(16);
  key.generateKeys();
  devices[name] = { key, auth, endpoint: `${PUSH}${name}` };
  await ok('PUT', '/push', T[who], { endpoint: devices[name].endpoint, keys: { p256dh: key.getPublicKey('base64url'), auth: auth.toString('base64url') }, lang });
}
async function start() {
  proc = spawn('node', ['src/index.js'], { env, stdio: 'ignore' });
  let up = false;
  for (let i = 0; i < 50 && !up; i++) { try { up = (await fetch(`${BASE}/readyz`)).ok; } catch { /* retry */ } if (!up) await wait(100); }
  assert.ok(up, 'server did not start');
}
const trip = async (more) => (await ok('POST', '/admin/trips', T.boss, { route_id: S.route, bus_id: bus.one, driver_id: U.driver1, ...more })).id;
const end = (id) => ok('POST', `/admin/trips/${id}/end`, T.boss);

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'routewell-remind-'));
  env = { ...process.env, DB_FILE: path.join(tmp, 't.sqlite'), FILES_DIR: path.join(tmp, 'files'), PORT: String(PORT), JWT_SECRET: 'test-secret', ROAD_URL: '', PLAN_TICK_MS: '150', REMIND_MS: '120', PUSH_AGAIN_MS: '100', PUSH_TEST_URL: PUSH };
  for (const k of ['DATABASE_URL', 'SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'S3_ENDPOINT']) delete env[k];
  service = http.createServer((req, res) => {
    const parts = [];
    req.on('data', (d) => parts.push(d)).on('end', () => {
      const name = req.url.slice(1), d = devices[name], status = answer(name);
      res.writeHead(status).end();
      if (status !== 201) return got.push({ device: 'refused', name, status });
      got.push({ device: name, headers: req.headers, ...JSON.parse(ece.decrypt(Buffer.concat(parts), { version: 'aes128gcm', privateKey: d.key, authSecret: d.auth.toString('base64url') })) });
    });
  }).listen(3180);
  execFileSync('node', ['src/seed.js'], { env, stdio: 'ignore' });
  await start();
  db = new Database(env.DB_FILE);
  T.boss = await login('admin@demo.test');
  const way = { depot: { name: 'Depot', lat: 23.93, lng: 90.38 }, stops: [{ name: 'Mid', lat: 23.9, lng: 90.35 }] };
  S.branch = (await ok('POST', '/admin/branches', T.boss, { name: 'North', code: 'NORTH' })).id;
  S.other = (await ok('POST', '/admin/branches', T.boss, { name: 'South', code: 'SOUTH' })).id;
  S.route = (await ok('POST', '/admin/routes', T.boss, { name: 'North line', branch_id: S.branch, ...way })).id;
  for (const k of ['one', 'two']) bus[k] = (await ok('POST', '/admin/buses', T.boss, { name: `Bus ${k}`, plate: `P-${k}`, branch_id: S.branch })).id;
  for (const [k, role, more] of [['driver1', 'driver', { branch_id: S.branch }], ['driver2', 'driver', { branch_id: S.branch }], ['rider1', 'rider', { branch_id: S.branch }], ['north', 'admin', { access: { level: 'dispatcher', branch_ids: [S.branch] } }], ['south', 'admin', { access: { level: 'dispatcher', branch_ids: [S.other] } }]]) {
    U[k] = (await ok('POST', '/admin/users', T.boss, { name: `${k} person`, email: `${k}@demo.test`, password: 'password123', role, ...more })).id;
    T[k] = await login(`${k}@demo.test`);
  }
  Object.assign(process.env, { DB_FILE: path.join(tmp, 'pure.sqlite'), ROAD_URL: '' });
  for (const k of ['DATABASE_URL', 'SUPABASE_URL']) delete process.env[k];
  R = await import('../src/schedule.js');
});
after(() => { db?.close(); proc?.kill(); service?.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('when the office hears of a run: hours before, the evening before instead of at night', () => {
  const on = (day, h, m = 0) => new Date(2026, 11, day, h, m).getTime(), told = (start) => { const d = new Date(R.tellFrom(start)); return [d.getDate(), d.getHours()]; };
  assert.deepEqual(told(on(10, 17)), [10, 14]);
  assert.deepEqual(told(on(10, 10)), [10, 7]);
  assert.deepEqual(told(on(10, 7)), [9, 21], 'at 4 in the morning everybody sleeps');
  assert.deepEqual(told(on(10, 1, 30)), [9, 21]);
  assert.equal(R.mayTell(on(9, 20, 59), on(10, 7)), false);
  assert.equal(R.mayTell(on(9, 21), on(10, 7)), true);
  assert.equal(R.mayTell(on(9, 23), on(10, 7)), false, 'it came up at night: that can wait');
  assert.equal(R.mayTell(on(10, 6), on(10, 7)), true, 'but not longer than an hour before');
});

test('a device: only of a known service, of one person, and gone at the logout', async () => {
  const { key } = await ok('GET', '/push/key', T.driver1);
  assert.equal(Buffer.from(key, 'base64url').length, 65);
  assert.equal((await ok('GET', '/push/key', T.boss)).key, key, 'always the same');
  const good = { keys: { p256dh: crypto.randomBytes(65).toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') } };
  for (const endpoint of ['http://169.254.169.254/latest', 'https://example.com/x', 'https://fcm.googleapis.com.evil.test/x', 'https://user@fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', 'nonsense']) await no(400, 'PUT', '/push', T.driver1, { endpoint, ...good });
  await no(401, 'PUT', '/push', null, { endpoint: `${PUSH}x`, ...good });
  await ok('PUT', '/push', T.driver1, { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', ...good });
  await ok('PUT', '/push', T.driver2, { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', ...good }); // the next person on the same phone
  assert.deepEqual(db.prepare('SELECT user_id FROM push_subs').all(), [{ user_id: U.driver2 }]);
  await ok('DELETE', '/push', T.driver1, { endpoint: 'https://fcm.googleapis.com/fcm/send/abc' });
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM push_subs').get().n, 1, 'nobody removes that of somebody else');
  await ok('DELETE', '/push', T.driver2, { endpoint: 'https://fcm.googleapis.com/fcm/send/abc' });
  for (let i = 0; i < 7; i++) await ok('PUT', '/push', T.driver1, { endpoint: `https://fcm.googleapis.com/fcm/send/${i}`, ...good });
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM push_subs').get().n, 5);
  db.prepare('DELETE FROM push_subs').run();
});

test('the driver: once before the trip, once when it has not begun, and a word when it is not theirs any more', async () => {
  await device('d1', 'driver1', 'bn');
  await device('d2', 'driver2', 'en');
  const later = await trip({ start_at: Date.now() + 45 * MIN });
  await quiet();
  assert.equal(got.length, 0, 'too early');
  await end(later);

  const soon = await trip({ start_at: Date.now() + 20 * MIN });
  const [m] = await heard('d1');
  assert.match(m.title, /^আপনার ট্রিপ .*-এ$/);
  assert.match(m.body, /Bus one, North line/);
  assert.deepEqual([m.tag, m.url, m.headers.urgency, m.headers.topic], ['trip', '/', 'high', 'trip']);
  assert.ok(m.headers.ttl > 1000 && m.headers.ttl <= 3000, 'and it is thrown away when it is too late');
  await quiet();
  await ok('PATCH', `/admin/trips/${soon}`, T.boss, { driver_id: U.driver2 });
  assert.match((await heard('d2'))[0].title, /^Your trip leaves at /);
  assert.match((await heard('d1', 2))[1].title, /আপনার আর নেই$/);
  await quiet();
  await end(soon);
  assert.match((await heard('d2', 2))[1].title, /is not yours any more$/);

  got.length = 0;
  const id = await trip({ driver_id: U.driver2, start_at: Date.now() - 10 * MIN });
  await heard('d2');
  db.prepare('UPDATE dispatches SET created_at = ? WHERE id = ?').run(Date.now() - 6 * MIN, id);
  await ok('POST', '/admin/holidays', T.boss, { date: '2030-01-01', name: 'x' }); // the server reads its trips again
  await ok('PATCH', `/admin/buses/${bus.two}`, T.boss, { name: 'Bus two' });
  assert.equal((await heard('d2', 2))[1].title, 'Your trip has not started');
  await quiet();
  await end(id); // it never began, so they must know that nobody waits for them
  await heard('d2', 3);
  await quiet();
  got.length = 0;
});

test('nothing for a driver who drives already, or who began by himself', async () => {
  await ok('POST', '/driver/trips', T.driver1, { route_id: S.route, bus_id: bus.one, direction: 'incoming' });
  await quiet();
  assert.equal(got.length, 0);
  await end((await ok('GET', '/buses', T.boss)).find((b) => b.busId === bus.one).trip.id);
  await quiet();
  assert.equal(got.length, 0);
});

test('the office: one notification for everything that is missing, to those whose branch it is, and not again after a restart', async () => {
  await device('boss', 'boss');
  await device('north', 'north');
  await device('south', 'south');
  const plan = async (name, more) => (await ok('POST', '/admin/plans', T.boss, { name, route_id: S.route, days: '0123456', departure: at(50 * MIN), ...more })).id;
  const open = await plan('No driver', { bus_id: bus.one });
  const [m] = await heard('boss');
  assert.match(m.title, /^No driver, \d/);
  assert.deepEqual([m.body, m.tag], ['It has no driver', 'office']);
  assert.equal((await heard('north')).length, 1);
  await quiet();
  assert.equal(to('south').length, 0, 'another branch');
  proc.kill();
  await wait(300);
  await start();
  await quiet();
  assert.deepEqual([to('boss').length, to('north').length], [1, 1], 'it was said');
  // Chosen, taken away again: they have heard of this run.
  const { runs } = await ok('GET', '/admin/planning', T.boss), run = runs.find((r) => r.planId === open).id;
  await ok('PATCH', `/admin/runs/${run}`, T.boss, { driver_id: U.driver2 });
  await ok('PATCH', `/admin/runs/${run}`, T.boss, { driver_id: null });
  await quiet();
  assert.equal(to('boss').length, 1);
  await ok('DELETE', `/admin/plans/${open}`, T.boss);
  got.length = 0;
});

test('a late trip tells the office about the run behind it; a run that is only next in line says nothing', async () => {
  await ok('PUT', '/admin/rules', T.boss, { overlap: { level: 'off' } });
  const { id } = await ok('POST', '/admin/trips', T.boss, { route_id: S.route, bus_id: bus.one, driver_id: U.driver2, expected_end: Date.now() + 90 * MIN }), body = { route_id: S.route, days: '0123456', bus_id: bus.one, driver_id: U.driver1 };
  const p = (await ok('POST', '/admin/plans', T.boss, { ...body, name: 'Behind', departure: at(40 * MIN), direction: 'outgoing' })).id;
  assert.match((await heard('boss'))[0].body, /^Its bus comes back from the trip before it at about /);
  const q = (await ok('POST', '/admin/plans', T.boss, { ...body, name: 'Much later', departure: at(4 * HOUR), direction: 'outgoing' })).id;
  await quiet();
  assert.equal(to('boss').length, 1);
  await end(id);
  for (const x of [p, q]) await ok('DELETE', `/admin/plans/${x}`, T.boss);
  await ok('PUT', '/admin/rules', T.boss, { overlap: { level: 'stop' } });
  await wait(300);
  got.length = 0;
});

test('the rider: one alert when it is time to leave, for the direction they asked for, then quiet', async () => {
  await device('r1', 'rider1');
  const id = await trip(), stops = (await ok('GET', '/board', T.boss)).trips.find((t) => t.id === id).stops, mid = stops[1];
  const stop = (more) => ({ endpoint: devices.r1.endpoint, stop_id: mid.id, walk: 5, ...more });
  await no(404, 'PUT', '/push/stop', T.rider1, stop({ stop_id: 999_999 }));
  await no(403, 'PUT', '/push/stop', T.driver1, stop());
  await no(404, 'PUT', '/push/stop', T.rider1, stop({ endpoint: `${PUSH}nobody` }));
  await ok('PUT', '/push/stop', T.rider1, stop({ direction: 'outgoing' }));
  const drive = (f) => ok('POST', '/driver/location', T.driver1, { lat: stops[0].lat + (mid.lat - stops[0].lat) * f, lng: stops[0].lng + (mid.lng - stops[0].lng) * f, speed: 8 });
  const eta = async () => (await ok('GET', '/buses', T.boss)).find((b) => b.busId === bus.one).etas.find((e) => e.stopId === mid.id).seconds;
  await drive(0.05);
  assert.ok(await eta() > 7 * 60, 'far away');
  await quiet();
  await wait(600);
  await drive(0.58);
  const left = await eta();
  assert.ok(left <= 7 * 60 && left >= 5 * 60 - 45, `time to leave: ${left}`);
  await quiet();
  assert.equal(to('r1').length, 0, 'the other direction');
  await ok('PUT', '/push/stop', T.rider1, stop({ direction: 'incoming' }));
  const [m] = await heard('r1');
  assert.deepEqual([m.title, m.tag], ['Leave now for your bus', 'stop']);
  assert.match(m.body, /^Bus one reaches Mid in \d+ min$/);
  await ok('PUT', '/push/stop', T.rider1, stop({ direction: 'incoming' }));
  await quiet();
  assert.equal(to('r1').length, 1);
  await end(id);
});

test('a phone that is gone is forgotten; one that does not answer is tried once more, and stops nobody else', async () => {
  got.length = 0;
  let tries = 0;
  answer = (name) => (name === 'd1' ? 410 : name === 'd2' ? (++tries > 1 ? 201 : 503) : 201);
  const a = await trip({ start_at: Date.now() + 5 * MIN }), b = await trip({ bus_id: bus.two, driver_id: U.driver2, start_at: Date.now() + 5 * MIN });
  await heard('d2');
  assert.equal(tries, 2);
  await until('forgotten', () => !db.prepare('SELECT 1 FROM push_subs WHERE endpoint = ?').get(devices.d1.endpoint));
  answer = () => 201;
  await end(a);
  await end(b);
});

test('the end of the plan: two days before, once, in the daytime, and only to who can renew', async () => {
  got.length = 0;
  const day = (add, hour) => new Date(new Date().setDate(new Date().getDate() + add)).setHours(hour, 0, 0, 0);
  const old = db.prepare('SELECT trial_until FROM organizations WHERE id = 1').get().trial_until;
  db.prepare('UPDATE organizations SET trial_until = ? WHERE id = 1').run(day(20, 0));
  await device('chief', 'boss', 'en');
  await device('desk', 'north', 'en');
  // A second server that looks at these hours, so that the test does not depend on the time of day.
  const look = (...hours) => run('node', ['--input-type=module', '-e', `await import('./src/api.js'); const { remind } = await import('./src/reminders.js'); for (const t of ${JSON.stringify(hours)}) await remind(t); process.exit(0);`], { env });
  const about = () => got.filter((m) => m.tag === 'plan').map((m) => [m.device, m.title]);
  await look(day(17, 12), day(18, 8));
  assert.deepEqual(about(), []);
  await look(day(18, 10), day(18, 11));
  await until('told', () => about().length > 1);
  assert.deepEqual(about().sort(), [['boss', 'Your plan ends in 2 days'], ['chief', 'Your plan ends in 2 days']]);
  db.prepare('UPDATE organizations SET trial_until = ? WHERE id = 1').run(old);
});
