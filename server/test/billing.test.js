// Money and access: what a payment buys, and what happens when nobody pays.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { addMonths, billingOf, nextPeriod } from '../src/billing.js';

const at = (y, m, d, h = 0) => new Date(y, m - 1, d, h).getTime();
const org = (x) => ({ price_per_bus: 400, max_buses: 5, trial_until: at(2027, 1, 31), paid_until: null, ...x });

test('trial, paid, grace, expired: exactly at midnight', () => {
  const o = org();
  assert.equal(billingOf(o, at(2027, 1, 30, 23)).state, 'trial');
  assert.equal(billingOf(o, at(2027, 1, 31)).state, 'grace');
  assert.equal(billingOf(o, at(2027, 2, 6, 23)).state, 'grace');
  assert.equal(billingOf(o, at(2027, 2, 7)).state, 'expired');
  assert.equal(billingOf(org({ paid_until: at(2027, 5, 1) }), at(2027, 4, 1)).state, 'paid');
  assert.equal(billingOf(o).monthly, 2000);
});

test('months end on a real date', () => {
  assert.equal(addMonths(at(2027, 1, 31), 1), at(2027, 2, 28));
  assert.equal(addMonths(at(2027, 11, 15), 3), at(2028, 2, 15));
  assert.equal(addMonths(at(2028, 2, 29), 12), at(2029, 2, 28));
});

test('paying early loses no day, days of grace are not free, a stopped customer pays from today', () => {
  const o = org({ trial_until: at(2027, 1, 10) });
  assert.deepEqual(nextPeriod(o, 1, at(2027, 1, 2, 15)), { from: at(2027, 1, 10), until: at(2027, 2, 10) });
  assert.deepEqual(nextPeriod(o, 1, at(2027, 1, 14, 15)), { from: at(2027, 1, 10), until: at(2027, 2, 10) });
  assert.deepEqual(nextPeriod(o, 1, at(2027, 3, 5, 15)), { from: at(2027, 3, 5), until: at(2027, 4, 5) });
});

const PORT = 3199, BASE = `http://localhost:${PORT}`;
let tmp, proc, file;
before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'routewell-billing-'));
  file = path.join(tmp, 't.sqlite');
  const env = { ...process.env, DB_FILE: file, PORT: String(PORT), JWT_SECRET: 'test-secret', ROAD_URL: '', PAY_TO: 'bKash 01700000000' };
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

test('from trial to stop to paid, over the API', async () => {
  const [owner, admin, driver, rider] = await Promise.all(['owner', 'admin', 'driver', 'rider'].map(login));
  const until = async () => (await call('GET', '/super/orgs', owner)).data.find((o) => o.id === 1).billing.until;
  const pay = async (body, after) => call('POST', '/super/orgs/1/payments', owner, { after: after ?? await until(), ...body });
  const money = { amount: 8000, months: 1, method: 'bkash', reference: 'trx1' };

  // Who may see and write what.
  for (const t of [admin, driver, rider]) {
    assert.equal((await call('POST', '/super/orgs/1/payments', t, money)).status, 403);
    assert.equal((await call('GET', '/super/orgs/1/payments', t)).status, 403);
  }
  for (const t of [driver, rider, owner]) assert.equal((await call('GET', '/admin/billing', t)).status, 403);
  assert.equal((await call('GET', '/me', rider)).data.billing, undefined);
  const trial = (await call('GET', '/admin/billing', admin)).data;
  assert.deepEqual([trial.state, trial.monthly, trial.payTo, trial.payments.length], ['trial', 8000, 'bKash 01700000000', 0]);
  assert.equal((await call('GET', '/me', admin)).data.billing.state, 'trial');

  assert.equal((await call('PATCH', '/super/orgs/1', owner, { price_per_bus: 500 })).status, 200);
  // The trial ran out long ago. The server reads the file again when a customer is added.
  const db = new (await import('better-sqlite3')).default(file);
  db.prepare('UPDATE organizations SET trial_until = ?').run(Date.now() - 30 * 864e5); db.close();
  assert.equal((await call('POST', '/super/orgs', owner, { name: 'Another', base: { name: 'B', lat: 1, lng: 1 }, admin: { name: 'Bo', email: 'bo@x.test', password: 'password123' } })).status, 201);
  for (const t of [admin, driver, rider]) assert.equal((await call('GET', '/buses', t)).data.code, 'expired');
  const due = (await call('GET', '/admin/billing', admin)).data;
  assert.deepEqual([due.state, due.monthly], ['expired', 10000], 'the admin can still see what to pay');

  assert.equal((await pay({ ...money, amount: 0 })).status, 400);
  assert.equal((await pay({ ...money, amount: 5, method: 'free' })).status, 400);
  const paid = await pay(money);
  assert.deepEqual([paid.status, paid.data.state], [201, 'paid']);
  for (const t of [admin, driver, rider]) assert.equal((await call('GET', '/buses', t)).status, 200, 'open again at once');
  assert.equal((await pay(money)).status, 409, 'one transaction id counts once');
  assert.equal((await call('PATCH', '/super/orgs/1', owner, { trial_days: 30 })).status, 409);

  const list = async () => (await call('GET', '/super/orgs/1/payments', owner)).data;
  assert.equal((await pay({ amount: 0, months: 2, method: 'free' })).status, 201);
  const [free, first] = await list();
  assert.equal(free.from, first.until, 'the next period follows the last');
  assert.equal((await call('DELETE', `/super/orgs/1/payments/${first.id}`, owner)).status, 409);
  assert.equal((await call('DELETE', `/super/orgs/1/payments/${free.id}`, owner)).data.until, first.until);
  assert.equal((await call('DELETE', `/super/orgs/1/payments/${first.id}`, owner)).data.state, 'expired');
  assert.equal((await call('GET', '/buses', rider)).data.code, 'expired');

  // Two clicks at the same moment.
  const shown = await until(), cash = { amount: 100, months: 1, method: 'cash' };
  const both = await Promise.all([pay(cash, shown), pay(cash, shown)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409]);
  assert.equal((await pay(cash, shown)).status, 409, 'and not a moment later either');
  assert.equal((await list()).length, 1);
});
