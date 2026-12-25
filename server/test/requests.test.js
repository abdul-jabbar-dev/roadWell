// A rider asks for a trip, the office answers; yes makes a run that starts like any schedule.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 3173, BASE = `http://localhost:${PORT}`;
let tmp, proc;
before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bahonix-requests-'));
  const env = { ...process.env, DB_FILE: path.join(tmp, 't.sqlite'), PORT: String(PORT), JWT_SECRET: 'test-secret', ROAD_URL: '', TZ: 'Asia/Dhaka' };
  delete env.DATABASE_URL; delete env.SUPABASE_URL;
  execFileSync('node', ['src/seed.js'], { env, stdio: 'ignore' });
  proc = spawn('node', ['src/index.js'], { env, stdio: 'ignore' });
  let up = false;
  for (let i = 0; i < 80 && !up; i++) {
    try { up = (await fetch(`${BASE}/readyz`)).ok; } catch { /* retry */ }
    if (!up) await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(up, 'server did not start');
});
after(() => { proc?.kill(); fs.rmSync(tmp, { recursive: true, force: true }); });
async function call(method, p, token, body) {
  const res = await fetch(`${BASE}/api${p}`, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
}
const login = async (who) => (await call('POST', '/auth/login', null, { email: `${who}@demo.test`, password: 'password123' })).data.token;

test('asked, answered, and kept', async () => {
  const [admin, driver, rider] = await Promise.all(['admin', 'driver', 'rider'].map(login));
  const soon = Date.now() + 5 * 3_600_000, ask = (more) => call('POST', '/requests', rider, { places: 'Airport, then Uttara', start_at: soon, vehicle: 'Micro', note: '6 people', ...more });
  assert.equal((await ask({ start_at: Date.now() - 1000 })).data.code, 'bad_time');
  const first = (await ask()).data.id, second = (await ask()).data.id;
  for (const t of [driver, admin]) assert.equal((await call('POST', '/requests', t, { places: 'ab', start_at: soon })).status, 403);
  for (const t of [rider, driver]) assert.equal((await call('GET', '/admin/requests', t)).status, 403);

  const route = (await call('GET', '/routes', admin)).data[0], bus = (await call('GET', '/buses', admin)).data[0];
  const driverId = (await call('GET', '/me', driver)).data.id;
  assert.equal((await call('POST', `/admin/requests/${first}/yes`, admin, { bus_id: bus.busId, driver_id: driverId })).data.code, 'no_route', 'no route, no trip');
  const yes = await call('POST', `/admin/requests/${first}/yes`, admin, { bus_id: bus.busId, driver_id: driverId, route_id: route.id });
  assert.equal(yes.status, 200, JSON.stringify(yes.data));
  assert.equal((await call('POST', `/admin/requests/${first}/yes`, admin, { bus_id: bus.busId, driver_id: driverId, route_id: route.id })).status, 404, 'answered once');
  assert.equal((await call('POST', `/admin/requests/${second}/no`, admin, { reason: 'No vehicle' })).status, 200);

  const list = (await call('GET', '/admin/requests', admin)).data, one = list.find((x) => x.id === first);
  assert.deepEqual([one.state, one.route, one.rider.length > 0, one.granted], ['yes', route.name, true, 1]);
  assert.ok(one.asked >= 2);
  const mine = (await call('GET', '/requests', rider)).data.requests;
  assert.deepEqual([mine.find((x) => x.id === second).state, mine.find((x) => x.id === second).reason], ['no', 'No vehicle']);
  const plans = (await call('GET', '/admin/planning', admin)).data.plans;
  assert.ok(plans.some((p) => p.name.startsWith('Request:')), 'it is a schedule of that day');
});

test('a rider takes back a waiting request, and not too many wait at once', async () => {
  const rider = await login('rider'), ask = () => call('POST', '/requests', rider, { places: 'Somewhere', start_at: Date.now() + 86_400_000 });
  const made = [];
  for (let i = 0; i < 5; i++) made.push((await ask()).data.id);
  assert.equal((await ask()).data.code, 'too_many');
  assert.equal((await call('DELETE', `/requests/${made[0]}`, rider)).status, 200);
  assert.equal((await ask()).status, 201);
});
