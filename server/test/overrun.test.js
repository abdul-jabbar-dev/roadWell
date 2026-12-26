// A day plan runs 24 hours a day from when it starts; a trip on the road when it ends has 12 hours more, and nothing new.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { billingOf, nextPeriod, tripsMayFinish } from '../src/billing.js';

const HOUR = 3_600_000, DAY = 24 * HOUR;
const org = (x) => ({ max_buses: 5, trial_until: 0, paid_until: null, periods: [], ...x });

test('a day bought after a stop is 24 hours from that moment; a month starts with the day', () => {
  const now = new Date(2027, 2, 5, 23, 10).getTime();
  assert.deepEqual(nextPeriod(org(), 1, now, 'daily'), { from: now, until: now + DAY });
  assert.equal(nextPeriod(org(), 30, now, 'monthly').from, new Date(2027, 2, 5).getTime());
});

test('the hours to finish a trip: after the end, for 12 hours', () => {
  const end = new Date(2027, 2, 1, 15).getTime();
  const o = org({ paid_until: end, periods: [{ kind: 'period', plan: 'daily', days: 1, buses: 1, price_per_bus: 540, from_at: end - DAY, until_at: end }] });
  assert.equal(billingOf(o, end).state, 'expired');
  assert.deepEqual([-1, 0, 12 * HOUR - 1, 12 * HOUR].map((d) => tripsMayFinish(o, end + d)), [false, true, true, false]);
});

const running = [], dirs = [];
after(() => { for (const p of running) p.kill(); for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

test('the driver on the road still gets in but starts nothing; after 12 hours the trip ends by itself', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bahonix-overrun-')), file = path.join(tmp, 't.sqlite'), port = 3262;
  const env = { ...process.env, DB_FILE: file, PORT: String(port), JWT_SECRET: 'test-secret', ROAD_URL: '', EXPIRY_SWEEP_MS: '200', SECOND_LOOK_MS: '600000' };
  delete env.DATABASE_URL; delete env.SUPABASE_URL;
  execFileSync('node', ['src/seed.js'], { env, stdio: 'ignore' });
  dirs.push(tmp);
  const Database = (await import('better-sqlite3')).default;
  const call = async (method, p, token, body) => {
    const res = await fetch(`http://localhost:${port}/api${p}`, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  const start = async () => {
    const server = spawn('node', ['src/index.js'], { env, stdio: 'ignore' });
    running.push(server);
    for (let i = 0; i < 80; i++) {
      try { if ((await fetch(`http://localhost:${port}/readyz`)).ok) break; } catch { /* retry */ }
      await new Promise((r) => setTimeout(r, 100));
    }
    return server;
  };
  const login = async (who) => (await call('POST', '/auth/login', null, { email: `${who}@demo.test`, password: 'password123' })).data.token;
  /** Stops the server, says when the trial ended, and starts it again: it reads that when it starts. */
  const endedAgo = async (server, ms) => {
    server.kill(); await new Promise((r) => server.once('exit', r));
    const db = new Database(file); db.prepare('UPDATE organizations SET trial_until = ?').run(Date.now() - ms); db.close();
    return start();
  };

  let server = await start();
  const admin = await login('admin');
  const route = (await call('GET', '/routes', admin)).data[0], bus = (await call('GET', '/buses', admin)).data[0];
  const trip = { route_id: route.id, direction: 'outgoing', bus_id: bus.busId, driver_id: bus.driverId };
  assert.equal((await call('POST', '/admin/trips', admin, trip)).status, 201);

  // A trial has 7 days of grace after it: 7 days and an hour ago, the service stopped an hour ago.
  server = await endedAgo(server, 7 * DAY + HOUR);
  const driver = await login('driver'), rider = await login('rider');
  assert.equal((await call('GET', '/buses', driver)).status, 200);
  assert.equal((await call('GET', '/buses', rider)).status, 200);
  assert.equal((await call('GET', '/buses', admin)).data.code, 'expired');
  assert.equal((await call('POST', '/admin/trips', admin, trip)).status, 403);

  server = await endedAgo(server, 9 * DAY);
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal((await call('GET', '/buses', driver)).data.code, 'expired');
  const db = new Database(file, { readonly: true });
  assert.equal(db.prepare('SELECT end_reason FROM dispatches ORDER BY id DESC LIMIT 1').get().end_reason, 'expired');
  db.close();
});
