import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 3196, BASE = `http://localhost:${PORT}`;
let tmp, proc;

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'unibus-here-'));
  const env = { ...process.env, DB_FILE: path.join(tmp, 't.sqlite'), PORT: String(PORT), JWT_SECRET: 'test-secret', ROAD_URL: '' };
  delete env.DATABASE_URL; delete env.SUPABASE_URL;
  execFileSync('node', ['src/seed.js'], { env, stdio: 'ignore' });
  proc = spawn('node', ['src/index.js'], { env, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`${BASE}/healthz`)).ok) return; } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start');
});
after(() => { proc?.kill(); fs.rmSync(tmp, { recursive: true, force: true }); });

const call = async (p, token, method = 'GET', body) => {
  const res = await fetch(`${BASE}/api${p}`, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const login = async (email) => (await call('/auth/login', null, 'POST', { email, password: 'password123' })).body;

test('a rider who asks to wait is listed by name and ID, e-mail only for the driver', async () => {
  const st = await login('rider@demo.test'), dr = await login('driver@demo.test');
  const r = await call('/here', st.token, 'POST', { lat: 23.8, lng: 90.3, waiting: true, profile: { name: 'Test Rider', memberId: '2630cse50466', priority: false } });
  assert.equal(r.status, 200);
  assert.equal(r.body.state, 'waiting');

  const pub = (await call('/riders', st.token)).body;
  assert.equal(pub.waiting.count, 1);
  assert.deepEqual(pub.waiting.people[0], { name: 'Test Rider', memberId: '2630CSE50466', priority: false });
  assert.equal(JSON.stringify(pub).includes('@'), false, 'no e-mail for riders');

  const seen = (await call('/riders', dr.token)).body;
  assert.equal(seen.people[0].email, 'rider@demo.test');
});

test('watching without waiting is invisible; stopping removes the person; "missed" is harmless off a bus', async () => {
  const st = await login('rider@demo.test'), dr = await login('driver@demo.test');
  await call('/here', st.token, 'POST', { lat: 23.8, lng: 90.3, waiting: false });
  assert.equal((await call('/riders', st.token)).body.waiting.count, 0);
  assert.equal((await call('/riders', dr.token)).body.people.length, 0);
  assert.equal((await call('/here/missed', st.token, 'POST')).body.ok, false);
  await call('/here', st.token, 'POST', { lat: 23.8, lng: 90.3, waiting: true });
  assert.equal((await call('/riders', st.token)).body.waiting.count, 1);
  await call('/here', st.token, 'DELETE');
  assert.equal((await call('/riders', st.token)).body.waiting.count, 0);
});

test('only riders may use /here', async () => {
  const dr = await login('driver@demo.test');
  assert.equal((await call('/here', dr.token, 'POST', { lat: 23.8, lng: 90.3 })).status, 403);
});

test('the type (rider or priority) is set by an admin only, and shows in /me and in the waiting list', async () => {
  const st = await login('rider@demo.test'), ad = await login('admin@demo.test');
  assert.equal((await call('/me', st.token)).body.priority, false);
  const { body: users } = await call('/admin/users', ad.token);
  const id = users.find((u) => u.email === 'rider@demo.test').id;
  assert.equal((await call(`/admin/users/${id}`, st.token, 'PATCH', { priority: true })).status, 403, 'a rider cannot change it');
  assert.equal((await call(`/admin/users/${id}`, ad.token, 'PATCH', { priority: true })).status, 200);
  assert.equal((await call('/me', st.token)).body.priority, true);
  // The phone cannot claim otherwise: the server uses the admin's choice.
  await call('/here', st.token, 'POST', { lat: 23.8, lng: 90.3, waiting: true, profile: { priority: false } });
  assert.equal((await call('/riders', st.token)).body.waiting.people[0].priority, true);
  await call('/here', st.token, 'DELETE');
  await call(`/admin/users/${id}`, ad.token, 'PATCH', { priority: false });
});

test('a rider must give an ID, priority a phone number; the ID is unique; the picture is https only', async () => {
  const st = await login('rider@demo.test'), ad = await login('admin@demo.test');
  assert.equal((await call('/me', st.token)).body.memberId, null);
  assert.equal((await call('/me', st.token, 'PATCH', {})).status, 400, 'a rider without an ID is not complete');
  assert.equal((await call('/me', st.token, 'PATCH', { memberId: 'ab' })).status, 400);
  assert.equal((await call('/me', st.token, 'PATCH', { memberId: '2630cse50466', avatarUrl: 'http://x.test/a.jpg' })).status, 400, 'https only');
  const ok = await call('/me', st.token, 'PATCH', { memberId: '2630cse50466', avatarUrl: 'https://example.test/me.jpg' });
  assert.equal(ok.status, 200);
  const me = (await call('/me', st.token)).body;
  assert.equal(me.memberId, '2630CSE50466');
  assert.equal(me.avatarUrl, 'https://example.test/me.jpg');
  assert.equal((await call('/me', st.token, 'PATCH', { phone: '01712345678' })).status, 200, 'the ID stays when only the phone changes');
  assert.equal((await call('/me', st.token)).body.memberId, '2630CSE50466');
  assert.equal((await call('/me', st.token, 'PATCH', { avatarUrl: '' })).status, 200);
  assert.equal((await call('/me', st.token)).body.avatarUrl, null, 'an empty address removes the picture');

  // The same ID cannot be claimed by another account.
  const other = (await call('/auth/register', null, 'POST', { name: 'Other Rider', email: 'other@demo.test', password: 'password123' })).body;
  assert.equal((await call('/join', other.token, 'POST', { code: 'demo2345' })).status, 200);
  await call(`/admin/users/${other.user.id}`, ad.token, 'PATCH', { status: 'active' });
  assert.equal((await call('/me', other.token, 'PATCH', { memberId: '2630CSE50466' })).status, 409);

  // Priority: the phone number is what must be given.
  const users = (await call('/admin/users', ad.token)).body;
  await call(`/admin/users/${users.find((u) => u.email === 'other@demo.test').id}`, ad.token, 'PATCH', { priority: true });
  assert.equal((await call('/me', other.token, 'PATCH', {})).status, 400);
  assert.equal((await call('/me', other.token, 'PATCH', { phone: '01812345678' })).status, 200);

  // Drivers see the phone and picture of people at the stop; everyone else sees only name and ID.
  const dr = await login('driver@demo.test');
  await call('/me', st.token, 'PATCH', { avatarUrl: 'https://example.test/me.jpg' });
  await call('/here', st.token, 'POST', { lat: 23.8, lng: 90.3, waiting: true });
  const seen = (await call('/riders', dr.token)).body.people[0];
  assert.equal(seen.avatarUrl, 'https://example.test/me.jpg');
  assert.equal(seen.phone, '01712345678');
  assert.equal(seen.memberId, '2630CSE50466');
  const pub = (await call('/riders', st.token)).body;
  assert.equal(JSON.stringify(pub).includes('01712345678'), false, 'no phone for riders');
  assert.equal(JSON.stringify(pub).includes('example.test'), false, 'no picture address for riders');
  await call('/here', st.token, 'DELETE');
});

test('"I am on this bus" by hand: only a bus that is on a trip, and never by a driver', async () => {
  const st = await login('rider@demo.test'), dr = await login('driver@demo.test'), ad = await login('admin@demo.test');
  const buses = (await call('/buses', st.token)).body, idle = buses.find((b) => !b.trip);
  assert.equal((await call('/here/board', dr.token, 'POST', { busId: idle.busId })).status, 403);
  assert.equal((await call('/here/board', st.token, 'POST', { busId: idle.busId })).body.code, 'not_there'); assert.equal((await call('/here/board', st.token, 'POST', {})).status, 400);
  const route = (await call('/routes', ad.token)).body[0], driver = (await call('/admin/users', ad.token)).body.find((u) => u.email === 'driver@demo.test');
  const trip = (await call('/admin/trips', ad.token, 'POST', { route_id: route.id, bus_id: idle.busId, driver_id: driver.id, direction: 'incoming' })).body;
  const [a] = route.stops, fix = (lat, lng) => ({ sentAt: Date.now(), fix: { trip: trip.id, lat, lng, speed: 5, heading: 0, accuracy: 6, ts: Date.now() } });
  assert.equal((await call('/driver/live', dr.token, 'POST', fix(a.lat, a.lng))).status, 200);
  assert.equal((await call('/here/board', st.token, 'POST', { busId: idle.busId, lat: a.lat + 0.1, lng: a.lng })).status, 409, 'eleven kilometres away');
  const on = (await call('/here/board', st.token, 'POST', { busId: idle.busId, lat: a.lat, lng: a.lng, accuracy: 10 })).body;
  assert.deepEqual([on.state, on.busId, on.tripId, on.sure], ['onboard', idle.busId, trip.id, true]);
  const now = (await call('/here', st.token)).body; assert.deepEqual([now.state, now.tripId, now.busName], ['onboard', trip.id, idle.name]);
  assert.equal((await call('/riders', dr.token)).body.onboard[idle.busId].count, 1);
  assert.equal((await call('/here/missed', st.token, 'POST')).body.ok, true); assert.equal((await call('/here', st.token)).body.state, 'waiting');
});
