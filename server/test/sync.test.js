// A phone deletes its records once the server has said "ok". These tests are about not losing them.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let tmp, db, sync, live, tracking;
const LNG = 90.31235, now = Date.now();
before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'routewell-sync-'));
  Object.assign(process.env, { DB_FILE: path.join(tmp, 't.sqlite'), ROAD_URL: '', JWT_SECRET: 'x' });
  delete process.env.DATABASE_URL; delete process.env.SUPABASE_URL;
  db = await import('../src/db.js');
  await db.run("INSERT INTO organizations (id,name,join_code,base_name,base_lat,base_lng,trial_until,created_at) VALUES (1,'O','CODE','Base',23.87788,?,?,0)", LNG, now + 864e5);
  await db.run("INSERT INTO routes (id,org_id,name,direction) VALUES (1,1,'R','incoming')");
  for (const [i, [name, lat]] of [['A', 23.80], ['B', 23.82], ['C', 23.84], ['Base', 23.87788]].entries()) await db.run('INSERT INTO stops (route_id,name,lat,lng,seq) VALUES (1,?,?,?,?)', name, lat, LNG, i + 1);
  for (const id of [1, 2, 3]) {
    await db.run("INSERT INTO users (id,org_id,name,email,role) VALUES (?,1,'D',?,'driver')", id, `d${id}@x`);
    await db.run('INSERT INTO buses (id,org_id,name,plate,route_id,driver_id) VALUES (?,1,?,?,1,?)', id, `Bus ${id}`, `P${id}`, id);
    await db.run('INSERT INTO dispatches (id,org_id,route_id,bus_id,driver_id,created_at,start_at,expected_end) VALUES (?,1,1,?,?,?,?,?)', id, id, id, now - 6e5, now - 6e5, now + 6e5);
  }
  tracking = await import('../src/tracking.js');
  ({ sync, live } = await import('../src/sync.js'));
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const fix = (trip, lat, ago) => ({ k: 'fix', trip, lat, lng: LNG, ts: now - ago, speed: 10 });
const settle = () => new Promise((r) => setTimeout(r, 50));
const stops = async (bus) => { await settle(); return (await db.all('SELECT stop_name FROM stop_log WHERE bus_id = ? ORDER BY ts', bus)).map((s) => s.stop_name); };

for (const [table, id] of [['trip_path', 1], ['trip_events', 2]]) {
  test(`when saving to ${table} fails, sending the same batch again loses and doubles nothing`, async () => {
    const items = [fix(id, 23.80, 300_000), fix(id, 23.805, 290_000), fix(id, 23.82, 200_000), { k: 'net_lost', trip: id, ts: now - 150_000 }];
    await db.run(`ALTER TABLE ${table} RENAME TO broken`);
    await assert.rejects(sync(id, items, now));
    await db.run(`ALTER TABLE broken RENAME TO ${table}`);
    await sync(id, items, now);
    await sync(id, items, now);
    assert.equal((await db.get('SELECT COUNT(*) AS n FROM trip_path WHERE trip_id = ?', id)).n, 3);
    assert.equal((await db.get('SELECT COUNT(*) AS n FROM trip_events WHERE trip_id = ?', id)).n, 1);
    assert.deepEqual(await stops(id), ['A', 'B']);
  });
}

test('stops passed without internet are kept, although the newest position came first', async () => {
  const t = 3;
  await sync(t, [fix(t, 23.80, 300_000), fix(t, 23.805, 290_000)], now);
  await live(t, fix(t, 23.845, 1000), now);
  assert.equal(tracking.snapshot(1).find((b) => b.busId === t).lat, 23.845, 'the map shows the newest at once');
  const backlog = [fix(t, 23.815, 220_000), fix(t, 23.82, 200_000), fix(t, 23.83, 150_000), fix(t, 23.84, 100_000), fix(t, 23.845, 1000)];
  await Promise.all([sync(t, backlog, now), sync(t, backlog, now)]); // the phone gave up waiting and sent it twice
  assert.deepEqual(await stops(t), ['A', 'B', 'C']);
  assert.equal(tracking.snapshot(1).find((b) => b.busId === t).lat, 23.845);
  await sync(t, [fix(t, 23.87788, 0)], now);
  assert.equal(tracking.activeTrip(t), undefined, 'and the trip still ends by itself at the base');
});

test('a server that cannot start says why and exits with an error', async () => {
  const net = await import('node:net');
  const busy = net.createServer().listen(0);
  await new Promise((r) => busy.once('listening', r));
  const r = spawnSync('node', ['src/index.js'], { env: { ...process.env, DB_FILE: path.join(tmp, 'other.sqlite'), PORT: String(busy.address().port) }, encoding: 'utf8', timeout: 15_000 });
  busy.close();
  assert.equal(r.status, 1);
  assert.match(r.stderr, /EADDRINUSE/);
});
