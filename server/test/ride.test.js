// A ride by its 6-digit code: one running trip, without an account, and nothing else.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 3172, BASE = `http://localhost:${PORT}`;
let tmp, proc;
before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bahonix-ride-'));
  const env = { ...process.env, DB_FILE: path.join(tmp, 't.sqlite'), PORT: String(PORT), JWT_SECRET: 'test-secret', ROAD_URL: '' };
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

test('the code opens one running trip, until it is switched off or the trip ends', async () => {
  const [admin, driver, rider] = await Promise.all(['admin', 'driver', 'rider'].map(login));
  const route = (await call('GET', '/routes', admin)).data[0], bus = (await call('GET', '/buses', admin)).data[0];
  const driverId = (await call('GET', '/me', driver)).data.id;
  const made = await call('POST', '/admin/trips', admin, { route_id: route.id, bus_id: bus.busId, driver_id: driverId });
  const trip = made.data.id ?? (await call('GET', '/buses', admin)).data.find((b) => b.busId === bus.busId).trip.id;

  assert.equal((await call('GET', `/trips/${trip}/code`, rider)).status, 403);
  const { code } = (await call('GET', `/trips/${trip}/code`, driver)).data;
  assert.match(code, /^\d{6}$/);
  assert.equal((await call('GET', `/trips/${trip}/code`, admin)).data.code, code, 'one code for the trip');
  assert.equal((await call('PUT', `/trips/${trip}/code`, driver, { on: false })).status, 403);

  const pass = await call('POST', '/ride', null, { code });
  assert.equal(pass.status, 200);
  const token = pass.data.token, seen = (await call('GET', '/ride?line=1', token)).data;
  assert.ok(seen.stops.length >= 2 && seen.line.length >= 2 && seen.vehicle);
  assert.equal(JSON.stringify(seen).match(/driver|rider|phone|demo\.test/i), null, 'nothing about people');
  for (const p of ['/me', '/buses', '/routes']) assert.equal((await call('GET', p, token)).status, 401, `the pass is no login: ${p}`);
  assert.equal((await call('GET', '/ride', admin)).status, 410, 'and a login is no pass');

  assert.equal((await call('PUT', `/trips/${trip}/code`, admin, { on: false })).data.off, true);
  assert.equal((await call('GET', '/ride', token)).status, 410);
  assert.equal((await call('POST', '/ride', null, { code })).status, 404);
  await call('PUT', `/trips/${trip}/code`, admin, { on: true });
  assert.equal((await call('GET', '/ride', token)).status, 200);

  assert.ok((await call('POST', `/admin/trips/${trip}/end`, admin)).status < 300);
  assert.equal((await call('GET', '/ride', token)).status, 410, 'over with the trip');
});

test('guessing is stopped', async () => {
  let last;
  for (let i = 0; i < 12; i++) last = await call('POST', '/ride', null, { code: String(100000 + i) });
  assert.deepEqual([last.status, last.data.code], [429, 'too_many']);
});
