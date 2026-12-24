// The live connection of a trip: what a driver's page kept without internet goes over it, and one phone drives.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
