// A customer starts by itself: one account becomes the first admin of a new organization with a free trial.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

const PORT = 3194, BASE = `http://localhost:${PORT}`;
let tmp, proc, n = 0;

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'routewell-signup-'));
  const env = { ...process.env, DB_FILE: path.join(tmp, 't.sqlite'), PORT: String(PORT), JWT_SECRET: 'test-secret', ROAD_URL: '' };
  delete env.DATABASE_URL; delete env.SUPABASE_URL;
  execFileSync('node', ['src/seed.js'], { env, stdio: 'ignore' });
  proc = spawn('node', ['src/index.js'], { env, stdio: 'ignore' });
  let up = false;
  for (let i = 0; i < 50 && !up; i++) {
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
const login = async (email) => (await call('POST', '/auth/login', null, { email, password: 'password123' })).data.token;
const person = async () => (await call('POST', '/auth/register', null, { name: 'New Person', email: `p${++n}@x.test`, password: 'password123' })).data.token;
const org = (phone, name = 'New Company') => ({ name, phone, base: { name: 'Head office', lat: 23.8, lng: 90.4 } });
const orgs = async () => (await call('GET', '/super/orgs', await login('owner@demo.test'))).data;

test('starting an organization: a 30 day trial, its first admin, and nothing of anybody else', async () => {
  const token = await person();
  const made = await call('POST', '/orgs', token, org('01711-000001'));
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const me = (await call('GET', '/me', token)).data;
  assert.equal(me.role, 'admin');
  assert.equal(me.blocked, null);
  assert.equal(me.org.id, made.data.id);
  assert.equal(me.billing.state, 'trial');
  assert.ok([30, 31].includes(me.billing.daysLeft), String(me.billing.daysLeft));
  assert.deepEqual((await call('GET', '/buses', token)).data, []);
  assert.equal((await call('GET', '/admin/users', token)).data.length, 1);
  assert.equal((await orgs()).find((o) => o.id === made.data.id).trialPhone, '01711000001');
  // The code works for its riders.
  assert.equal((await call('POST', '/join', await person(), { code: made.data.joinCode })).status, 200);
});

test('one phone number gets one free trial, however it is written', async () => {
  assert.equal((await call('POST', '/orgs', await person(), org('01711000002'))).status, 201);
  for (const same of ['01711000002', '+880 1711-000002', '8801711000002']) {
    assert.equal((await call('POST', '/orgs', await person(), org(same))).status, 409, same);
  }
  const token = await person();
  assert.equal((await call('POST', '/orgs', token, org('01711000002'))).status, 409);
  assert.equal((await call('GET', '/me', token)).data.blocked.code, 'join_required', 'refused, and nothing changed');
  assert.equal((await call('POST', '/orgs', token, org('01711000003'))).status, 201);
});

test('mistakes in the form do not lock anybody out', async () => {
  const token = await person();
  for (const phone of ['', '123', '01211000004', 'not a phone']) assert.equal((await call('POST', '/orgs', token, org(phone))).status, 400, phone);
  assert.equal((await call('POST', '/orgs', token, org('01711000004'))).status, 201);
});

test('sending the form several times at once makes one organization', async () => {
  const token = await person();
  const before = (await orgs()).length;
  const sent = await Promise.all(['01711000005', '01711000006', '01711000007', '01711000005'].map((p) => call('POST', '/orgs', token, org(p))));
  assert.equal(sent.filter((r) => r.status === 201).length, 1, JSON.stringify(sent.map((r) => r.status)));
  const all = await orgs();
  assert.equal(all.length, before + 1);
  assert.ok(all.every((o) => o.users > 0), 'none is without an admin');
});

test('members, drivers and we ourselves cannot; somebody who waits elsewhere can', async () => {
  for (const [email, status] of [['rider@demo.test', 409], ['driver@demo.test', 403], ['admin@demo.test', 403], ['owner@demo.test', 403]]) {
    assert.equal((await call('POST', '/orgs', await login(email), org('01711000008'))).status, status, email);
  }
  assert.equal((await call('POST', '/orgs', null, org('01711000008'))).status, 401);
  const token = await person();
  assert.equal((await call('POST', '/join', token, { code: 'DEMO2345' })).status, 200);
  assert.equal((await call('POST', '/orgs', token, org('01711000008'))).status, 201);
  const demo = await login('admin@demo.test');
  assert.equal((await call('GET', '/admin/users', demo)).data.some((u) => u.status === 'pending'), false, 'the old request is gone');
});

test('a database file from before self sign-up is updated, and keeps its customers', () => {
  const file = path.join(tmp, 'old.sqlite');
  const old = new Database(file);
  old.exec("CREATE TABLE organizations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, join_code TEXT NOT NULL UNIQUE, base_name TEXT NOT NULL, base_lat REAL NOT NULL, base_lng REAL NOT NULL, status TEXT NOT NULL DEFAULT 'active', max_buses INTEGER NOT NULL DEFAULT 5, price_per_bus INTEGER NOT NULL DEFAULT 400, trial_until INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL); INSERT INTO organizations (name,join_code,base_name,base_lat,base_lng,created_at) VALUES ('Old','OLD23456','B',1,1,1)");
  old.close();
  const env = { ...process.env, DB_FILE: file };
  delete env.DATABASE_URL;
  const out = execFileSync('node', ['-e', "import('./src/db.js').then(async (d) => console.log(JSON.stringify(await d.get('SELECT name, trial_phone FROM organizations'))))"], { env, encoding: 'utf8' });
  assert.deepEqual(JSON.parse(out), { name: 'Old', trial_phone: null });
});
