// The owner's panel: locked without its settings, open only to them, and approving a receipt starts the plan.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const running = [], dirs = [];
async function server(port, more = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bahonix-owner-'));
  const env = { ...process.env, DB_FILE: path.join(tmp, 't.sqlite'), PORT: String(port), JWT_SECRET: 'test-secret', ROAD_URL: '', OWNER_EMAIL: '', OWNER_PASSWORD: '', ...more };
  delete env.DATABASE_URL; delete env.SUPABASE_URL;
  execFileSync('node', ['src/seed.js'], { env, stdio: 'ignore' });
  running.push(spawn('node', ['src/index.js'], { env, stdio: 'ignore' })); dirs.push(tmp);
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(`http://localhost:${port}/readyz`)).ok) break; } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  return async (method, p, token, body) => {
    const res = await fetch(`http://localhost:${port}/api${p}`, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
    return { status: res.status, data: await res.json().catch(() => null) };
  };
}
after(() => { for (const p of running) p.kill(); for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

test('locked until the settings are there', async () => {
  const call = await server(3174, { OWNER_EMAIL: 'me@example.test', OWNER_PASSWORD: 'short' });
  assert.equal((await call('POST', '/owner/login', null, { email: 'me@example.test', password: 'short' })).data.code, 'locked');
  assert.equal((await call('GET', '/owner/overview')).status, 503);
});

test('only the owner gets in; an approval starts the plan and the trial stays whole', async () => {
  const call = await server(3175, { OWNER_EMAIL: 'me@example.test', OWNER_PASSWORD: 'a long test password' });
  assert.equal((await call('POST', '/owner/login', null, { email: 'me@example.test', password: 'wrong password' })).status, 401);
  const admin = (await call('POST', '/auth/login', null, { email: 'admin@demo.test', password: 'password123' })).data.token;
  assert.equal((await call('GET', '/owner/overview', admin)).status, 401, 'a customer’s login does not fit');
  const owner = (await call('POST', '/owner/login', null, { email: 'Me@example.test', password: 'a long test password' })).data.token;
  assert.equal((await call('GET', '/admin/billing', owner)).status, 401, 'and the owner’s fits no customer');

  const seen = (await call('GET', '/owner/overview', owner)).data, c = seen.customers[0];
  assert.equal(seen.totals.customers, 1);
  assert.equal(c.freeLeft, true);
  assert.ok(c.buses > 0 && c.people.driver > 0 && c.state === 'trial');
  const q = (await call('GET', `/owner/orgs/${c.id}/quote?plan=monthly&buses=20`, owner)).data;
  const bought = await call('POST', `/owner/orgs/${c.id}/activate`, owner, { plan: 'monthly', buses: 20, method: 'bkash', reference: 'ABC123', after: q.after, have: q.have });
  assert.equal(bought.status, 201, JSON.stringify(bought.data));
  assert.deepEqual([bought.data.state, bought.data.trialDaysLeft >= 10, bought.data.boughtDays], ['paid', true, 30]);
  assert.equal((await call('GET', '/admin/billing', admin)).data.boughtDays, 30);
  assert.equal((await call('POST', '/owner/requests/999/reject', owner, {})).status, 404);
  assert.ok((await call('GET', '/owner/overview', owner)).data.log.some((e) => e.what === 'activated'));
});

test('the owner can cancel free time: then only a bought plan opens the service', async () => {
  const call = await server(3263, { OWNER_EMAIL: 'me@example.test', OWNER_PASSWORD: 'a long test password' });
  const admin = (await call('POST', '/auth/login', null, { email: 'admin@demo.test', password: 'password123' })).data.token;
  const owner = (await call('POST', '/owner/login', null, { email: 'me@example.test', password: 'a long test password' })).data.token;
  const c = (await call('GET', '/owner/overview', owner)).data.customers[0];
  assert.equal((await call('POST', `/owner/orgs/${c.id}/end-trial`, admin)).status, 401, 'no customer can do this');

  assert.equal((await call('POST', `/owner/orgs/${c.id}/end-trial`, owner)).status, 200);
  assert.equal((await call('GET', '/buses', admin)).data.code, 'expired', 'at once, without days of grace');
  const after = (await call('GET', '/owner/overview', owner)).data;
  assert.deepEqual([after.customers[0].state, after.customers[0].freeLeft], ['expired', false]);
  assert.equal((await call('POST', `/owner/orgs/${c.id}/end-trial`, owner)).status, 409);

  const q = (await call('GET', `/owner/orgs/${c.id}/quote?plan=monthly&buses=20`, owner)).data;
  assert.equal((await call('POST', `/owner/orgs/${c.id}/activate`, owner, { plan: 'monthly', buses: 20, method: 'bkash', reference: 'XYZ1', after: q.after, have: q.have })).status, 201);
  assert.equal((await call('GET', '/buses', admin)).status, 200);
  assert.equal((await call('POST', `/owner/orgs/${c.id}/end-trial`, owner)).status, 409, 'what was bought is not cancelled this way');
});

test('a receipt says what was paid for, and the owner sees it', async () => {
  const call = await server(3264, { OWNER_EMAIL: 'me@example.test', OWNER_PASSWORD: 'a long test password' });
  const admin = (await call('POST', '/auth/login', null, { email: 'admin@demo.test', password: 'password123' })).data.token;
  const owner = (await call('POST', '/owner/login', null, { email: 'me@example.test', password: 'a long test password' })).data.token;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const send = (query) => fetch(`http://localhost:3264/api/files/receipt/org?${query}`, { method: 'POST', headers: { authorization: `Bearer ${admin}`, 'content-type': 'image/png' }, body: png });
  assert.equal((await send('title=BAD&plan=weekly&buses=2')).status, 400);
  assert.equal((await send('title=OLD1')).status, 201, 'older apps say nothing about the plan');
  assert.equal((await send('title=NEW1&plan=daily&buses=2&days=1')).status, 201);
  const [newest, older] = (await call('GET', '/owner/overview', owner)).data.requests;
  assert.deepEqual([newest.wish.plan, newest.wish.buses, newest.wish.days], ['daily', 2, 1]);
  assert.equal(newest.amount, 36, 'two vehicles, one day');
  assert.equal(older.wish, null);
});
