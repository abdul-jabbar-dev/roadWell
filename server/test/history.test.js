// The history of a day is asked for every 15 s: it reads the speeds of all its trips at once.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

const PORT = 3171, BASE = `http://localhost:${PORT}`, MIN = 60_000;
const day = new Date().toLocaleDateString('en-CA'), noon = new Date(`${day}T12:00:00`).getTime();
let tmp, db, server, asked = 0;

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'routewell-history-'));
  Object.assign(process.env, { DB_FILE: path.join(tmp, 't.sqlite'), PORT: String(PORT), JWT_SECRET: 'test-secret', ROAD_URL: '' });
  delete process.env.DATABASE_URL; delete process.env.SUPABASE_URL;
  execFileSync('node', ['src/seed.js'], { env: process.env, stdio: 'ignore' });
  // Counts how often the positions are read.
  const prepare = Database.prototype.prepare;
  Database.prototype.prepare = function (sql) {
    const made = prepare.call(this, sql);
    if (/FROM trip_path WHERE bus_id/.test(sql)) { const all = made.all.bind(made); made.all = (...p) => { asked++; return all(...p); }; }
    return made;
  };
  ({ server } = await import('../src/index.js'));
  db = await import('../src/db.js');
});
after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); setTimeout(() => process.exit(), 100).unref(); });

const call = async (p, token, body) => (await fetch(`${BASE}/api${p}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) })).json();

test('each trip has its own top speed, and all of them are read in one go', async () => {
  const { id: org } = await db.get('SELECT id FROM organizations'), [first] = await db.all('SELECT id, driver_id FROM buses WHERE org_id = ?', org);
  await db.run("INSERT INTO buses (org_id,name,plate) VALUES (?,'Bus 9','NINE')", org);
  const { id: second } = await db.get("SELECT id FROM buses WHERE plate = 'NINE'");
  const trips = [[first.id, noon, 10], [first.id, noon + 30 * MIN, 20], [second, noon + 5 * MIN, 15]];
  for (const [n, [bus, started, speed]] of trips.entries()) {
    await db.run("INSERT INTO trip_log (org_id,bus_id,started,last_seen,ended,bus_name,plate) VALUES (?,?,?,?,?,'B','P')", org, bus, started, started + 10 * MIN, started + 10 * MIN);
    for (let i = 0; i < 4; i++) await db.run('INSERT INTO trip_path (trip_id,bus_id,phone_ts,ts,lat,lng,speed) VALUES (?,?,?,?,23.8,90.4,?)', n + 1, bus, started + i * MIN, started + i * MIN, speed);
  }
  const { token } = await call('/auth/login', null, { email: 'admin@demo.test', password: 'password123' });
  asked = 0;
  const list = await call(`/history?date=${day}`, token);
  assert.deepEqual(list.map((t) => [t.bus_id, t.topSpeed]), [[first.id, 20], [second, 15], [first.id, 10]]);
  assert.equal(asked, 1);
});
