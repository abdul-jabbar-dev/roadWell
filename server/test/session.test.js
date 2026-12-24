// The live connection of a trip: what a driver's page kept without internet goes over it, and one phone drives.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { io } from 'socket.io-client';

const PORT = 3184, BASE = `http://localhost:${PORT}`, sockets = [];
let tmp, env, proc, driver, office, rider, bus, trip;

const call = async (p, token, method = 'GET', body) => {
  const res = await fetch(`${BASE}/api${p}`, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  return res.json().catch(() => null);
};
const login = async (email) => (await call('/auth/login', null, 'POST', { email, password: 'password123' })).token;
const open = async (token) => {
  const s = io(BASE, { auth: { token }, transports: ['websocket'], forceNew: true });
  sockets.push(s);
  await new Promise((ok, bad) => { s.once('connect', ok); s.once('connect_error', bad); });
  return s;
};
const ask = (s, event, ...data) => s.timeout(3000).emitWithAck(event, ...data);
const shown = async () => (await call('/buses', office)).find((b) => b.busId === bus);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'unibus-session-'));
  env = { ...process.env, DB_FILE: path.join(tmp, 't.sqlite'), PORT: String(PORT), JWT_SECRET: 'test-secret', ROAD_URL: '' };
  delete env.DATABASE_URL; delete env.SUPABASE_URL;
  execFileSync('node', ['src/seed.js'], { env, stdio: 'ignore' });
  proc = spawn('node', ['src/index.js'], { env, stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/healthz`)).ok) break; } catch { /* retry */ } await wait(100); }
  [driver, office, rider] = await Promise.all(['driver', 'admin', 'rider'].map((x) => login(`${x}@demo.test`)));
  const me = await call('/me', driver);
  bus = me.bus.id;
  trip = (await call('/driver/trips', driver, 'POST', { route_id: me.bus.route_id, bus_id: bus, direction: 'incoming' })).id;
  await wait(400);
});
after(() => { sockets.forEach((s) => s.close()); proc?.kill(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('a page can ask if its connection still works', async () => {
  await assert.doesNotReject(ask(await open(rider), 'here'));
});

test('what a phone kept without internet goes over the open connection, the newest place first', async () => {
  const s = await open(driver), t0 = Date.now() - 300, at = (dt, lat) => ({ k: 'fix', trip, ts: t0 + dt, lat, lng: 90.4, speed: 5, accuracy: 5 });
  assert.deepEqual(await ask(s, 'driver:sync', { sentAt: Date.now(), items: [at(10, 23.80), at(100, 23.801)], newest: at(200, 23.81) }), { ok: true, trip });
  assert.ok(Math.abs((await shown()).lat - 23.81) < 1e-6, 'the older ones do not move it back');
  assert.deepEqual(await ask(await open(rider), 'driver:sync', { sentAt: Date.now(), items: [] }), { error: 'forbidden' });
  for (const bad of [undefined, {}, { items: 'x' }, { items: Array(201).fill(at(1, 23)) }]) assert.deepEqual(await ask(s, 'driver:sync', bad), { error: 'invalid' });
});

test('the phone on which Start was pressed last drives; the other one is told, and moves nothing', async () => {
  const [a, b] = [await open(driver), await open(driver)], at = (lat, phone, starts) => ({ lat, lng: 90.4, speed: 5, accuracy: 5, ts: Date.now(), phone, starts });
  assert.equal((await ask(a, 'driver:location', at(23.82, 'aaa', true))).ok, true);
  assert.equal((await ask(b, 'driver:location', at(23.83, 'bbb', true))).ok, true);
  assert.deepEqual(await ask(a, 'driver:location', at(23.70, 'aaa')), { error: 'elsewhere' });
  assert.ok(Math.abs((await shown()).lat - 23.83) < 1e-6);
  // The same phone on a new connection is the same phone.
  b.close();
  assert.equal((await ask(await open(driver), 'driver:location', at(23.831, 'bbb'))).ok, true);
  assert.equal((await ask(await open(driver), 'driver:location', at(23.832, 'aaa', true))).ok, true, 'and Start takes it back');
});

test('the end of a trip goes the same way', async () => {
  assert.deepEqual(await ask(await open(driver), 'driver:sync', { sentAt: Date.now(), items: [{ k: 'end', trip, ts: Date.now() }] }), { ok: true, trip: null });
  assert.equal((await shown())?.trip ?? null, null);
});

test('a new version sees the trips that the one before it still started while both ran', async () => {
  const url = `http://localhost:${PORT + 1000}`, next = spawn('node', ['src/index.js'], { env: { ...env, PORT: String(PORT + 1000), SECOND_LOOK_MS: '2500' }, stdio: 'ignore' });
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(`${url}/readyz`)).ok) break; } catch { /* retry */ } await wait(50); }
    const s = io(url, { auth: { token: office }, transports: ['websocket'], forceNew: true }), told = [];
    sockets.push(s);
    s.on('buses:snapshot', (list) => told.push(list.find((b) => b.busId === bus)?.trip?.id ?? null));
    await new Promise((ok) => s.once('buses:snapshot', ok));
    const { id } = await call('/driver/trips', driver, 'POST', { route_id: (await call('/me', driver)).bus.route_id, bus_id: bus, direction: 'incoming' });
    for (let i = 0; i < 60 && told.at(-1) !== id; i++) await wait(100);
    assert.deepEqual(told, [null, id]);
  } finally { next.kill(); }
});

test('a page that unzips by itself hears the same as the others, in bytes that are made once, and nothing is zipped twice', async () => {
  const page = async (token, query) => {
    const s = io(BASE, { auth: { token, batch: 1 }, query, transports: ['websocket'], forceNew: true }), heard = [];
    sockets.push(s);
    s.on('zip', (z) => heard.push(...JSON.parse(inflateRawSync(z))));
    for (const e of ['buses:snapshot', 'bus:update', 'bus:updates', 'waiting', 'riders']) s.on(e, (data) => heard.push([e, data]));
    await new Promise((ok) => s.once('connect', ok));
    return { heard, raw: s.io.engine.transport.ws.extensions, of: (e) => heard.filter(([x]) => x === e).map(([, d]) => d) };
  };
  const pages = { bytes: await page(rider, { z: 1 }), text: await page(rider, {}), office: await page(office, { z: 1 }) };
  assert.deepEqual([pages.bytes.raw, pages.office.raw], ['', '']);
  assert.match(pages.text.raw, /permessage-deflate/);
  await wait(300);
  const seen = (p) => p.of('buses:snapshot')[0].map((b) => [b.busId, b.lat, b.trip?.id]);
  assert.deepEqual(seen(pages.bytes), seen(pages.text));
  assert.deepEqual(pages.bytes.heard.map(([e]) => e), ['buses:snapshot', 'waiting'], 'names of others are not for riders');
  const s = await open(driver), me = await call('/me', driver);
  await call('/driver/trips', driver, 'POST', { route_id: me.bus.route_id, bus_id: bus, direction: 'incoming' });
  await ask(s, 'driver:location', { lat: 23.84123456789, lng: 90.4, speed: 5.123456, accuracy: 5, ts: Date.now() });
  await wait(1200);
  for (const p of Object.values(pages)) assert.deepEqual((({ lat, speed }) => [lat, speed])(p.of('bus:updates').flat().findLast((b) => b.busId === bus)), [23.841235, 5.1]);
  // Movements wait for each other, news does not.
  const before = pages.bytes.of('bus:updates').length;
  for (let i = 1; i < 4; i++) { await wait(950); await ask(s, 'driver:location', { lat: 23.8412 + i * 0.0001, lng: 90.4, speed: 5, accuracy: 5, ts: Date.now() }); }
  assert.ok(pages.bytes.of('bus:updates').length - before <= 2, 'not one message for each movement');
  await call('/driver/status', driver, 'POST', { status: 'full' });
  await wait(700);
  assert.equal(pages.bytes.of('bus:updates').flat().findLast((b) => b.busId === bus).status, 'full');
});

test('a server that is asked to stop lets the drivers go first, and ends when all have gone', async () => {
  const url = `http://localhost:${PORT + 1001}`, old = spawn('node', ['src/index.js'], { env: { ...env, PORT: String(PORT + 1001), LEAVE_MS: '1500' }, stdio: 'ignore' }), gone = {}, end = new Promise((r) => old.once('exit', r));
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`${url}/readyz`)).ok) break; } catch { /* retry */ } await wait(50); }
  const all = [['driver', driver], ...Array.from({ length: 6 }, (_, i) => [`rider${i}`, rider])].map(([name, token]) => { const s = io(url, { auth: { token }, transports: ['websocket'], forceNew: true, reconnection: false }); sockets.push(s); s.on('disconnect', (why) => { gone[name] = [Date.now(), why]; }); return new Promise((ok) => s.once('connect', ok)); });
  await Promise.all(all);
  const from = Date.now();
  old.kill('SIGTERM');
  assert.equal(await end, 0);
  assert.ok(gone.driver[0] - from < 400, 'the driver at once');
  assert.ok(Object.values(gone).every(([at, why]) => at - from < 2500 && why === 'transport close'), 'a reason after which a page comes back by itself');
  assert.ok(new Set(Object.values(gone).map(([at]) => Math.round((at - from) / 100))).size > 2, 'not all together');
});
