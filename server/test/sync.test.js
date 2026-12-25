// A phone deletes its records once the server has said "ok". These tests are about not losing them.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let tmp, db, sync, live, keepLive, tracking;
const LNG = 90.31235, now = Date.now();
before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'routewell-sync-'));
  Object.assign(process.env, { DB_FILE: path.join(tmp, 't.sqlite'), ROAD_URL: '', JWT_SECRET: 'x' });
  delete process.env.DATABASE_URL; delete process.env.SUPABASE_URL;
  db = await import('../src/db.js');
  await db.run("INSERT INTO organizations (id,name,join_code,base_name,base_lat,base_lng,trial_until,created_at) VALUES (1,'O','CODE','Base',23.87788,?,?,0)", LNG, now + 864e5);
  await db.run("INSERT INTO routes (id,org_id,name,direction) VALUES (1,1,'R','incoming')");
  for (const [i, [name, lat]] of [['A', 23.80], ['B', 23.82], ['C', 23.84], ['Base', 23.87788]].entries()) await db.run('INSERT INTO stops (route_id,name,lat,lng,seq) VALUES (1,?,?,?,?)', name, lat, LNG, i + 1);
  for (const id of [1, 2, 3, 4]) {
    await db.run("INSERT INTO users (id,org_id,name,email,role) VALUES (?,1,'D',?,'driver')", id, `d${id}@x`);
    await db.run('INSERT INTO buses (id,org_id,name,plate,route_id,driver_id) VALUES (?,1,?,?,1,?)', id, `Bus ${id}`, `P${id}`, id);
    await db.run('INSERT INTO dispatches (id,org_id,route_id,bus_id,driver_id,created_at,start_at,expected_end) VALUES (?,1,1,?,?,?,?,?)', id, id, id, now - 6e5, now - 6e5, now + 6e5);
  }
  tracking = await import('../src/tracking.js');
  ({ sync, live, keepLive } = await import('../src/sync.js'));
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

test('a slow upload of older positions does not move the bus back, and they still count for the stops', async () => {
  const t = 4, lat = () => tracking.snapshot(1).find((b) => b.busId === t).lat, clock = Date.now();
  const at = (y, ago) => ({ k: 'fix', trip: t, lat: y, lng: LNG, ts: clock - ago, speed: 10 });
  await sync(t, [at(23.80, 300_000), at(23.805, 290_000)], Date.now());
  await live(t, at(23.845, 1000), Date.now());
  assert.equal(lat(), 23.845);
  // Seconds on the way: sent 20 s ago, so by its arrival each of them looks newer than what the map shows.
  const backlog = [at(23.815, 9000), at(23.82, 7000), at(23.835, 4000), at(23.84, 2500)];
  assert.ok((await sync(t, backlog, Date.now() - 20_000)).views.every((b) => b.lat === 23.845), 'nobody is told an older place');
  assert.equal(lat(), 23.845);
  assert.deepEqual(await stops(t), ['A', 'B', 'C']);
  // The same after a position that came over the open connection, whose answer the phone never got.
  const trip = tracking.activeTrip(t), next = at(23.85, 0);
  keepLive(trip, t, next); tracking.ingest(t, next);
  await sync(t, [at(23.846, 800), at(23.848, 400), next], Date.now() - 20_000);
  assert.equal(lat(), 23.85);
  await sync(t, [at(23.86, -3000)], Date.now());
  assert.equal(lat(), 23.86, 'a newer one moves it on');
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

test('a phone whose clock is set back an hour goes on moving the bus, and its positions are kept', async () => {
  const t = 5;
  await db.run("INSERT INTO users (id,org_id,name,email,role) VALUES (5,1,'D','d5@x','driver')");
  await db.run("INSERT INTO buses (id,org_id,name,plate,route_id,driver_id) VALUES (5,1,'Bus 5','P5',1,5)");
  await db.run('INSERT INTO dispatches (id,org_id,route_id,bus_id,driver_id,created_at,start_at,expected_end) VALUES (5,1,1,5,5,?,?,?)', now - 6e5, now - 6e5, now + 6e5);
  await tracking.reload?.();
  const lat = () => tracking.snapshot(1).find((b) => b.busId === t)?.lat;
  await sync(t, [fix(t, 23.80, 60_000), fix(t, 23.801, 50_000)], Date.now());
  assert.equal(lat(), 23.801);
  const back = Date.now() - 3_600_000; // somebody set the phone's clock back
  await sync(t, [{ ...fix(t, 23.803, 0), ts: back - 2000 }, { ...fix(t, 23.806, 0), ts: back }], back);
  assert.equal(lat(), 23.806, 'not thrown away as older');
  assert.ok((await db.get('SELECT COUNT(*) AS n FROM trip_path WHERE trip_id = ? AND phone_ts < ?', t, now - 1_800_000)).n >= 1, 'stored too');
});

test('driving too fast for 10 seconds is seen by the server and written down, by the organization\'s limit', async () => {
  const t = 6;
  await db.run("INSERT INTO users (id,org_id,name,email,role) VALUES (6,1,'D','d6@x','driver')");
  await db.run("INSERT INTO buses (id,org_id,name,plate,route_id,driver_id) VALUES (6,1,'Bus 6','P6',1,6)");
  await db.run('INSERT INTO dispatches (id,org_id,route_id,bus_id,driver_id,created_at,start_at,expected_end) VALUES (6,1,1,6,6,?,?,?)', now - 6e5, now - 6e5, now + 6e5);
  await tracking.reload();
  const run = (from, speed) => Array.from({ length: 7 }, (_, i) => ({ ...fix(t, 23.80 + (from + i) * 0.0006, 0), ts: Date.now() - 14_000 + (from + i) * 2000, speed }));
  const bus = () => tracking.snapshot(1).find((b) => b.busId === t);
  await sync(t, run(0, 30), Date.now()); // 108 km/h for 12 s
  assert.deepEqual({ kmh: bus().speeding?.kmh, limit: bus().speeding?.limit }, { kmh: 108, limit: 80 });
  await settle();
  const saved = await db.all("SELECT value FROM trip_events WHERE trip_id = ? AND type = 'speeding'", t);
  assert.deepEqual(saved.map((e) => e.value), ['108'], 'once');
  await db.run('UPDATE organizations SET rules = ? WHERE id = 1', JSON.stringify({ speed: { level: 'warn', value: 120 } }));
  const { loadOrgs } = await import('../src/orgs.js'); await loadOrgs();
  await sync(t, run(7, 30).map((x) => ({ ...x, ts: x.ts + 20_000 })), Date.now() + 20_000);
  assert.equal(bus().speeding, null, 'under a higher limit it is nothing');
});

test('the first position can be from just before Start: the log still belongs to the trip, also after a restart', async () => {
  const t = 9, begun = now - 300_000;
  await db.run("INSERT INTO users (id,org_id,name,email,role) VALUES (9,1,'D','d9@x','driver')");
  await db.run("INSERT INTO buses (id,org_id,name,plate,route_id,driver_id) VALUES (9,1,'Bus 9','P9',1,9)");
  await db.run('INSERT INTO dispatches (id,org_id,route_id,bus_id,driver_id,created_at,start_at,expected_end) VALUES (9,1,1,9,9,?,?,?)', begun, begun, now + 6e5);
  await tracking.reload();
  const bus = () => tracking.snapshot(1).find((b) => b.busId === t);
  assert.ok((await live(t, fix(t, 23.80, 320_000), Date.now())).view);
  assert.equal(bus().waiting, false, 'the trip runs, whatever the age of that place');
  await sync(t, [fix(t, 23.80, 320_000), fix(t, 23.805, 250_000), fix(t, 23.82, 200_000)], Date.now());
  assert.deepEqual(await stops(t), ['A', 'B']);
  assert.ok((await db.get('SELECT started FROM trip_log WHERE bus_id = ?', t)).started >= begun);
  await tracking.reopen(await db.get('SELECT * FROM dispatches WHERE id = ?', t)); // puts it together from the log, like a restart
  assert.equal(bus().passed.length, 2);
});
