// Money and access: what a payment buys, and what happens when nobody pays.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { addDays, billingOf, busLimit, endsSoon, nextPeriod, oneBranch, priceList, quote, quoteMore } from '../src/billing.js';

const at = (y, m, d, h = 0) => new Date(y, m - 1, d, h).getTime();
const org = (x) => ({ max_buses: 5, trial_until: at(2027, 1, 31), paid_until: null, periods: [], ...x });
/** A customer who bought this from the 1st of March. */
const bought = (plan, days, buses, price, more = []) => {
  const from_at = at(2027, 3, 1), until_at = addDays(from_at, days);
  return org({ paid_until: until_at, periods: [{ kind: 'period', plan, days, buses, price_per_bus: price * 30, from_at, until_at }, ...more.map(([day, n]) => ({ kind: 'add', plan, days, buses: n, price_per_bus: price * 30, from_at: at(2027, 3, day, 12), until_at }))] });
};
const NOW = at(2027, 1, 10, 15);
const cost = (plan, days, buses, o = org()) => { const q = quote(o, { plan, days, buses }, { now: NOW }); return q.amount ?? q.code; };

test('trial, paid, grace, expired: exactly at midnight', () => {
  const o = org();
  assert.equal(billingOf(o, at(2027, 1, 30, 23)).state, 'trial');
  assert.equal(billingOf(o, at(2027, 1, 31)).state, 'grace');
  assert.equal(billingOf(o, at(2027, 2, 6, 23)).state, 'grace');
  assert.equal(billingOf(o, at(2027, 2, 7)).state, 'expired');
  assert.equal(billingOf(o).monthly, 2400);
  const month = bought('monthly', 30, 5, 16), days = bought('daily', 3, 5, 18);
  assert.deepEqual([[30, 23], [31, 0]].map(([d, h]) => billingOf(month, at(2027, 3, d, h)).state), ['paid', 'grace']);
  assert.deepEqual([[3, 23], [4, 0]].map(([d, h]) => billingOf(days, at(2027, 3, d, h)).state), ['paid', 'expired'], 'one day bought is not a week of service');
});

test('the price: per bus and day, by the length', () => {
  assert.equal(cost('daily', 1, 1), 18);
  assert.equal(cost('daily', 7, 10), 1260);
  assert.equal(cost('daily', 8, 10), 1360);
  assert.equal(cost('daily', 10, 10), 1700);
  assert.equal(cost('daily', 29, 15), 7395);
  assert.equal(cost('monthly', undefined, 10), 4800);
  assert.equal(cost('monthly', 3, 50), 24000, 'a month is a month, whatever was asked');
});

test('the limits of each plan', () => {
  assert.equal(cost('daily', 30, 1), 'days');
  assert.equal(cost('daily', 0, 1), 'days');
  assert.equal(cost('daily', 1.5, 1), 'days');
  assert.equal(cost('daily', 5, 16), 'too_many_buses');
  assert.equal(cost('monthly', 30, 51), 'too_many_buses');
  assert.equal(cost('monthly', 30, 0), 'buses');
  assert.equal(cost('enterprise', 30, 60), 'contact');
  assert.equal(cost('enterprise', 30, 50, org({ price_per_day: 15 })), 'buses');
  assert.equal(cost('enterprise', 30, 60, org({ price_per_day: 15 })), 27000);
  assert.equal(cost('gold', 30, 5), 'plan');
  assert.equal(quote(org(), { plan: 'daily', days: 6, buses: 1 }, { now: NOW, branches: 2 }).code, 'branches');
  assert.equal(quote(org(), { plan: 'daily', days: 7, buses: 1 }, { now: NOW, branches: 2 }).amount, 126);
  assert.deepEqual([6, 7].map((d) => oneBranch(bought('daily', d, 2, 18), at(2027, 3, 2))), [true, false]);
  assert.equal(busLimit(bought('enterprise', 30, 60, 15), at(2027, 3, 2)), Infinity);
});

test('a bus added later pays for the days that are left, today included', () => {
  const o = bought('monthly', 30, 10, 16), more = (buses, now, x = o) => { const q = quoteMore(x, { buses }, { now }); return q.amount ?? q.code; };
  assert.equal(more(2, at(2027, 3, 1, 9)), 960);
  assert.equal(more(2, at(2027, 3, 16, 9)), 480);
  assert.equal(more(1, at(2027, 3, 30, 23)), 16);
  assert.equal(more(41, at(2027, 3, 2)), 'too_many_buses');
  assert.equal(more(1, at(2027, 4, 1)), 'no_plan', 'the plan has ended');
  assert.equal(more(1, NOW, org()), 'no_plan', 'a trial has nothing to add to');
  const with2 = bought('monthly', 30, 10, 16, [[16, 2]]);
  assert.deepEqual([15, 17].map((d) => billingOf(with2, at(2027, 3, d)).maxBuses), [10, 12]);
});

test('a new plan has room for every active vehicle, or some are deactivated first', () => {
  const buy = (buses, plan = 'monthly', o = org({ price_per_day: 12 })) => { const q = quote(o, { plan, buses, days: 30 }, { now: NOW, vehicles: 21 }); return q.amount ?? q.code; };
  assert.deepEqual([buy(20), buy(21), buy(51, 'enterprise')], ['too_few_buses', 21 * 480, 51 * 30 * 12]);
});

test('the reminder comes two days before the end', () => {
  const o = bought('monthly', 30, 5, 16), short = bought('daily', 2, 5, 18);
  assert.equal(endsSoon(o, at(2027, 3, 28, 23)), null);
  assert.equal(endsSoon(o, at(2027, 3, 29, 9)).daysLeft, 2);
  assert.equal(endsSoon(o, at(2027, 3, 31, 9)), null, 'grace has its own words');
  assert.equal(endsSoon(short, at(2027, 3, 1, 9)), null, 'bought just now');
});

test('paying early loses no day, days of grace are not free, a stopped customer pays from today', () => {
  const o = org({ trial_until: at(2027, 1, 10) });
  assert.deepEqual(nextPeriod(o, 30, at(2027, 1, 2, 15)), { from: at(2027, 1, 10), until: at(2027, 2, 9) });
  assert.deepEqual(nextPeriod(o, 30, at(2027, 1, 14, 15)), { from: at(2027, 1, 10), until: at(2027, 2, 9) });
  assert.deepEqual(nextPeriod(o, 30, at(2027, 3, 5, 15)), { from: at(2027, 3, 5), until: at(2027, 4, 4) });
  const buy = (days) => quote(o, { plan: 'daily', days, buses: 1 }, { now: at(2027, 1, 14, 15) });
  assert.deepEqual([buy(4).code, buy(5).amount], ['days', 90], 'nobody buys a plan that is over already');
});

test('the offer and the trial are settings, and the offer has a floor', () => {
  const read = (env) => JSON.parse(execFileSync('node', ['--input-type=module', '-e', "const b = await import('./src/billing.js'); console.log(JSON.stringify([b.priceList().plans.monthly.offer, b.PRICE_PER_BUS, b.TRIAL_DAYS, b.quote({ trial_until: Date.now() + 1e9 }, { plan: 'monthly', buses: 10 }).amount]))"], { env: { ...process.env, ...env } }));
  assert.deepEqual(read({ MONTHLY_OFFER: '20', TRIAL_DAYS: '14' }), [20, 460, 14, 4600]);
  assert.deepEqual(read({ MONTHLY_OFFER: '400', TRIAL_DAYS: 'x' }), [30, 450, 10, 4500]);
  assert.equal(priceList().pricePerBus, 480);
});

const PORT = 3199, BASE = `http://localhost:${PORT}`;
let tmp, proc, file, mail;
const mails = []; // what the owner's email script was sent
before(async () => {
  mail = http.createServer((req, res) => { let body = ''; req.on('data', (c) => { body += c; }); req.on('end', () => { mails.push(JSON.parse(body)); res.end('ok'); }); });
  await new Promise((r) => mail.listen(0, r));
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'routewell-billing-'));
  file = path.join(tmp, 't.sqlite');
  const env = { ...process.env, DB_FILE: file, PORT: String(PORT), JWT_SECRET: 'test-secret', ROAD_URL: '', PAY_TO: 'bKash 01700000000', PAYMENT_WEBHOOK_URL: `http://127.0.0.1:${mail.address().port}` };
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
after(() => { proc?.kill(); mail?.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
async function call(method, p, token, body) {
  const res = await fetch(`${BASE}/api${p}`, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
}
const login = async (who) => (await call('POST', '/auth/login', null, { email: `${who}@demo.test`, password: 'password123' })).data.token;

test('from trial to stop to paid, over the API', async () => {
  const [owner, admin, driver, rider] = await Promise.all(['owner', 'admin', 'driver', 'rider'].map(login));
  const ours = async () => (await call('GET', '/super/orgs', owner)).data.find((o) => o.id === 1);
  const until = async () => (await ours()).billing.until;
  const pay = async (body, after) => call('POST', '/super/orgs/1/payments', owner, { after: after ?? await until(), ...body });
  const month = { plan: 'monthly', buses: 20, method: 'bkash', reference: 'trx1' };

  // Who may see and write what.
  for (const t of [admin, driver, rider]) {
    assert.equal((await call('POST', '/super/orgs/1/payments', t, month)).status, 403);
    assert.equal((await call('GET', '/super/orgs/1/payments', t)).status, 403);
    assert.equal((await call('GET', '/super/orgs/1/quote?plan=monthly&buses=1', t)).status, 403);
  }
  for (const t of [driver, rider, owner]) for (const p of ['/admin/billing', '/admin/billing/quote?plan=monthly&buses=1']) assert.equal((await call('GET', p, t)).status, 403);
  assert.equal((await call('GET', '/me', rider)).data.billing, undefined);
  const config = (await call('GET', '/config')).data;
  assert.deepEqual([config.pricePerBus, config.trialDays, config.plans.daily.rates[0].price], [480, 10, 18], 'the price list, without a login');
  const trial = (await call('GET', '/admin/billing', admin)).data;
  assert.deepEqual([trial.state, trial.monthly, trial.payTo, trial.payments.length, trial.plans.monthly.maxBuses], ['trial', 9600, 'bKash 01700000000', 0, 50]);
  assert.equal((await call('GET', '/me', admin)).data.billing.state, 'trial');
  assert.equal((await call('GET', '/admin/billing/quote?plan=daily&days=10&buses=10', admin)).data.amount, 1700);
  assert.equal((await call('GET', '/admin/billing/quote?plan=daily&days=10&buses=16', admin)).data.code, 'too_many_buses');
  assert.equal((await call('GET', '/admin/billing/quote?plan=daily&days=x&buses=1', admin)).status, 400);

  // The trial ran out long ago. The server reads the file again when a customer is added.
  const db = new (await import('better-sqlite3')).default(file), DAY = 864e5;
  const again = async (name) => assert.equal((await call('POST', '/super/orgs', owner, { name, base: { name: 'B', lat: 1, lng: 1 }, admin: { name: 'Bo', email: `${name}@x.test`, password: 'password123' } })).status, 201);
  db.prepare('UPDATE organizations SET trial_until = ?').run(Date.now() - 30 * DAY);
  await again('Another');
  for (const t of [admin, driver, rider]) assert.equal((await call('GET', '/buses', t)).data.code, 'expired');
  assert.equal((await call('GET', '/admin/billing', admin)).data.state, 'expired', 'the admin can still see what to pay');

  const sent = await pay({ ...month, amount: 1, price: 1, pricePerBus: 1, days: 300 });
  assert.deepEqual([sent.status, sent.data.state, sent.data.plan, sent.data.maxBuses], [201, 'paid', 'monthly', 20]);
  const list = async () => (await call('GET', '/super/orgs/1/payments', owner)).data;
  assert.deepEqual([(await list())[0].amount, (await list())[0].days, (await list())[0].lines.length], [9600, 30, 1], 'a price from outside is never used');
  for (const t of [admin, driver, rider]) assert.equal((await call('GET', '/buses', t)).status, 200, 'open again at once');
  assert.equal((await pay(month)).status, 409, 'one transaction id counts once');
  assert.equal((await call('PATCH', '/super/orgs/1', owner, { trial_days: 30 })).status, 409);
  assert.equal((await call('PATCH', '/super/orgs/1', owner, { max_buses: 40 })).status, 409, 'more buses are paid for');

  // More buses for the rest of the month; a second click does not add them twice.
  const end = await until(), add = { kind: 'add', buses: 5, have: 20, method: 'cash' };
  const twice = await Promise.all([pay(add, end), pay(add, end)]);
  assert.deepEqual(twice.map((r) => r.status).sort(), [201, 409]);
  assert.equal((await ours()).maxBuses, 25);
  assert.equal((await call('GET', '/admin/org', admin)).data.maxBuses, 25);
  assert.equal((await list())[0].amount, 5 * 30 * 16);

  // The next period follows the last, and only the latest can go.
  assert.equal((await pay({ plan: 'daily', days: 9, buses: 3, method: 'free' })).status, 201);
  const [free, more, first] = await list();
  assert.deepEqual([free.from, free.amount, (await ours()).maxBuses], [first.until, 0, 25]);
  assert.equal((await call('DELETE', `/super/orgs/1/payments/${first.id}`, owner)).status, 409);
  for (const p of [free, more]) assert.equal((await call('DELETE', `/super/orgs/1/payments/${p.id}`, owner)).data.until, first.until);

  for (const p of await list()) await call('DELETE', `/super/orgs/1/payments/${p.id}`, owner);
  assert.equal((await call('GET', '/buses', rider)).data.code, 'expired');

  // Two clicks at the same moment.
  const shown = await until(), cash = { plan: 'daily', days: 3, buses: 2, method: 'cash' };
  const both = await Promise.all([pay(cash, shown), pay(cash, shown)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409]);
  assert.equal((await pay(cash, shown)).status, 409, 'and not a moment later either');
  assert.equal((await list()).length, 1);

  // Under seven days: one branch.
  const branch = (n) => call('POST', '/admin/branches', admin, { name: `Place ${n}`, code: `PL-${n}` });
  const one = await branch(1);
  assert.deepEqual([one.status, (await branch(2)).data.code], [201, 'branch_limit']);
  assert.equal((await call('PATCH', `/admin/branches/${one.data.id}`, admin, { status: 'paused' })).status, 200);
  const two = await branch(3);
  assert.equal(two.status, 201);
  assert.equal((await call('PATCH', `/admin/branches/${one.data.id}`, admin, { status: 'active' })).data.code, 'branch_limit');
  // More buses than the plan has cannot be registered.
  const have = (await call('GET', '/admin/org', admin)).data.buses, tries = [];
  for (let i = have; i <= 2; i++) tries.push((await call('POST', '/admin/buses', admin, { name: 'Over', plate: `OV-${i}` })).status);
  assert.deepEqual([tries.at(-1), tries.slice(0, -1).every((x) => x === 201)], [402, true]);

  // Every place is taken: another vehicle comes in only for one that goes, once a day.
  const newBus = (plate) => call('POST', '/admin/buses', admin, { name: 'More', plate }), all = async () => (await call('GET', '/admin/vehicles', admin)).data;
  const active = (id, on) => call('PUT', `/admin/buses/${id}/active`, admin, { active: on });
  const [busA, busB] = (await all()).filter((b) => !b.off);
  assert.equal((await active(busA.id, false)).status, 200);
  assert.equal((await active(busA.id, false)).status, 200, 'twice is no matter');
  assert.deepEqual([(await call('GET', '/buses', admin)).data.some((b) => b.busId === busA.id), (await all()).find((b) => b.id === busA.id).off], [false, true]);
  assert.match((await newBus(busA.plate)).data.error, /deactivated/);
  const rush = await Promise.all([newBus('SW-1'), newBus('SW-2')]);
  assert.deepEqual(rush.map((r) => r.status).sort(), [201, 402]);
  assert.equal((await active(busA.id, true)).data.code, 'bus_limit');
  assert.equal((await active(busB.id, false)).status, 200);
  assert.equal((await newBus('SW-3')).data.code, 'swap_used');
  assert.equal((await active(busB.id, true)).data.code, 'swap_used', 'to activate is to add');
  db.prepare('UPDATE organizations SET swapped_at = swapped_at - ?').run(DAY);
  assert.equal((await active(busB.id, true)).status, 200, 'and the next day again');
  // To delete is to deactivate. A vehicle that has driven cannot simply become another one; a wrong letter of a new one is no swap.
  const newest = rush.find((r) => r.status === 201).data.id, plate = (id, text) => call('PATCH', `/admin/buses/${id}`, admin, { plate: text });
  assert.equal((await plate(newest, 'SW-9')).status, 200);
  db.prepare("INSERT INTO dispatches (org_id,bus_id,driver_id,route_id,direction,created_at,start_at,expected_end,ended_at) SELECT 1, ?, (SELECT id FROM users WHERE org_id = 1 AND role = 'driver'), (SELECT id FROM routes WHERE org_id = 1), 'incoming', 1, 1, 2, 2").run(newest);
  assert.equal((await plate(newest, 'sw 9')).status, 200, 'the same plate');
  assert.equal((await plate(newest, 'OTHER-1')).data.code, 'swap_used');
  assert.equal((await call('DELETE', `/admin/buses/${newest}`, admin)).status, 204);
  assert.equal((await newBus('SW-4')).data.code, 'swap_used');
  // More buses in the plan are new places at once.
  const b = (await ours()).billing;
  assert.equal((await pay({ kind: 'add', buses: 2, have: b.maxBuses, method: 'cash' })).status, 201);
  assert.deepEqual([(await newBus('SW-4')).status, (await newBus('SW-5')).status], [201, 201]);
  assert.equal((await call('GET', '/admin/billing/quote?plan=monthly&buses=1', admin)).data.code, 'too_few_buses');

  // The plan has ended: the company admin can still deactivate, to buy a smaller one.
  db.prepare('UPDATE payments SET from_at = from_at - ?, until_at = until_at - ?').run(40 * DAY, 40 * DAY);
  await again('fourth');
  assert.equal((await call('GET', '/buses', admin)).data.code, 'expired');
  for (const v of (await all()).filter((x) => !x.off).slice(1)) assert.equal((await active(v.id, false)).status, 200);
  assert.equal((await call('GET', '/admin/billing/quote?plan=monthly&buses=1', admin)).data.amount, 480);
  for (const t of [driver, rider]) assert.equal((await call('GET', '/admin/vehicles', t)).status, 403);
  db.close();
});

test('one company has one account: by phone and by trade licence', async () => {
  const owner = await login('owner'), T = {};
  const make = (key, more) => call('POST', '/super/orgs', owner, { name: `Firm ${key}`, base: { name: 'B', lat: 1, lng: 1 }, admin: { name: 'Bo', email: `${key}@firm.test`, password: 'password123' }, ...more });
  T.a = await make('a', { phone: '01711000091', trade_license: 'TRAD/DNCC-0091/2027' });
  assert.equal(T.a.status, 201);
  assert.equal((await make('b', { phone: '+880 1711-000091' })).data.code, 'phone_taken');
  assert.equal((await make('b', { trade_license: 'trad dncc ০০৯১ 2027' })).data.code, 'license_taken');
  T.b = await make('b', { phone: '01711000092' });
  assert.equal(T.b.status, 201, 'the refused one left nothing behind');
  assert.equal((await call('PATCH', `/super/orgs/${T.b.data.id}`, owner, { trade_license: 'TRAD-DNCC-0091-2027' })).status, 409);
  const { token } = (await call('POST', '/auth/register', null, { name: 'Ria', email: 'ria@x.test', password: 'password123' })).data;
  const start = (more) => call('POST', '/orgs', token, { name: 'Ria Lines', phone: '01711000093', base: { name: 'B', lat: 23.8, lng: 90.4 }, ...more });
  assert.equal((await start({ trade_license: 'TRAD/DNCC/0091/2027' })).data.code, 'license_taken');
  assert.equal((await start()).status, 201);
});

test('a payment receipt reaches the owner by email, with its picture', async () => {
  const admin = await login('admin'), picture = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]);
  const res = await fetch(`${BASE}/api/files/receipt/org?title=TRX99`, { method: 'POST', headers: { 'content-type': 'image/jpeg', authorization: `Bearer ${admin}` }, body: picture });
  assert.equal(res.status, 201);
  for (let i = 0; i < 40 && !mails.length; i++) await new Promise((r) => setTimeout(r, 50));
  assert.equal(mails.length, 1);
  assert.deepEqual([mails[0].transactionId, mails[0].type, mails[0].file === picture.toString('base64')], ['TRX99', 'image/jpeg', true]);
  assert.ok(mails[0].organization);
});
