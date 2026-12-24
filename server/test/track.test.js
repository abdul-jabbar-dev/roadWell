// The way of a trip: when it was where, how long it stood, and that this is still known after the positions are deleted.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DAY = 86_400_000, now = Date.now(), LNG = 90.4, METRE = 1 / 111_195;
let tmp, db, track, fillKm, sync;
before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'routewell-track-'));
  Object.assign(process.env, { DB_FILE: path.join(tmp, 't.sqlite'), ROAD_URL: '', JWT_SECRET: 'x' });
  delete process.env.DATABASE_URL; delete process.env.SUPABASE_URL;
  db = await import('../src/db.js');
  await db.run("INSERT INTO organizations (id,name,join_code,base_name,base_lat,base_lng,trial_until,created_at) VALUES (1,'O','CODE','Base',23.9,90.4,?,0)", now + DAY);
  await db.run("INSERT INTO users (id,org_id,name,email,role) VALUES (1,1,'D','d@x','driver')");
  await db.run("INSERT INTO buses (id,org_id,name,plate,driver_id) VALUES (1,1,'Bus','P',1)");
  for (const [id, ended] of [[1, now - 3 * DAY], [2, now - DAY], [3, now - 4 * DAY], [4, null]]) await db.run('INSERT INTO dispatches (id,org_id,bus_id,driver_id,created_at,start_at,expected_end,ended_at,km) VALUES (?,1,1,1,?,?,?,?,?)', id, (ended ?? now) - 36e5, (ended ?? now) - 36e5, (ended ?? now) + 36e5, ended, id === 1 ? 9 : null);
  track = await import('../src/track.js');
  ({ fillKm } = await import('../src/fleet.js'));
  ({ sync } = await import('../src/sync.js'));
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const save = async (trip, points) => { for (const p of points) await db.run('INSERT INTO trip_path (trip_id,bus_id,phone_ts,ts,lat,lng,speed) VALUES (?,1,?,?,?,?,?)', trip, p.ts, p.ts, p.lat, p.lng, p.speed ?? 5); };
const drive = (from, n) => Array.from({ length: n }, (_, i) => ({ lat: 23.8 + i * 150 * METRE, lng: LNG, ts: from + i * 20_000 }));

test('packing a way keeps every place to a metre and every time to a second', () => {
  const points = drive(now, 200).map((p, i) => ({ ...p, lng: LNG - i / 7000 })), text = track.pack(points), back = track.unpack(text);
  assert.equal(back.length, 200);
  back.forEach((p, i) => { assert.ok(Math.abs(p.lat - points[i].lat) < 6e-6 && Math.abs(p.lng - points[i].lng) < 6e-6 && Math.abs(p.ts - points[i].ts) <= 500, `point ${i}`); });
  assert.ok(text.length < 200 * 14, `${text.length} letters`);
  assert.deepEqual(track.unpack(''), []);
});

test('it is told where the bus stood and how long, but not a red light, nor driving slowly', () => {
  const at = (m, s) => ({ lat: 23.8 + m * METRE, lng: LNG, ts: now + s * 1000 });
  const stays = track.staysOf([at(0, 0), at(150, 20), at(300, 40), at(305, 340), at(310, 640), at(460, 700), at(610, 720), at(760, 810), at(910, 900), at(1060, 1000)]);
  assert.equal(stays.length, 1);
  assert.deepEqual([stays[0].t, stays[0].to], [now + 40_000, now + 640_000]);
  assert.deepEqual(track.staysOf([]), []);
});

test('the way is still there after its positions were deleted, also of a trip whose kilometres were known already', async () => {
  for (const [trip, end, n] of [[1, now - 3 * DAY, 20], [2, now - DAY, 21]]) await save(trip, drive(end - 36e5, n));
  await fillKm(); await fillKm();
  const before = await track.trackOf(1);
  assert.equal(before.points.length, 20);
  assert.deepEqual((await db.all('SELECT trip_id FROM trip_track ORDER BY trip_id')).map((r) => r.trip_id), [1, 3], 'not yet the one of yesterday: a phone may still send the rest');
  assert.equal((await db.get('SELECT km FROM dispatches WHERE id = 1')).km, 9, 'known already, so left alone');
  assert.equal((await db.get('SELECT km FROM dispatches WHERE id = 2')).km, 3);
  await db.run('DELETE FROM trip_path');
  const later = await track.trackOf(1);
  assert.equal(later.points.length, 20);
  assert.equal(later.km, before.km);
  assert.ok(later.points.every(([, , ts], i) => Math.abs(ts - before.points[i][2]) <= 500));
  assert.deepEqual((await track.trackOf(3)).points, [], 'one without positions has none');
});

test('where the bus comes to a stop there is a position, and a jam does not fill the table', async () => {
  const { loadConfig, reload } = await import('../src/tracking.js');
  await (reload ?? loadConfig)();
  const items = [];
  let m = 0, ts = now - 30 * 60_000;
  const go = (metres, seconds) => { for (let i = 0; i < seconds; i += 5) { m += (metres / seconds) * 5; ts += 5000; items.push({ k: 'fix', trip: 4, lat: 23.5 + m * METRE, lng: LNG, ts, speed: metres / seconds }); } };
  go(400, 50); go(0, 240); go(300, 40); // stands 4 minutes at 400 m, between two points of the usual 150 m
  await sync(1, items, now);
  const { stays, points } = await track.trackOf(4);
  assert.equal(stays.length, 1);
  assert.ok(Math.abs((stays[0].lat - 23.5) / METRE - 400) < 15, `${(stays[0].lat - 23.5) / METRE} m`);
  assert.ok(Math.abs(stays[0].to - stays[0].t - 240_000) < 40_000);
  assert.ok(points.length < 10, `${points.length} points`);
});

test('one bad reading of the GPS is never the top speed of a trip', async () => {
  const { topSpeedOf } = await import('../src/track.js');
  assert.equal(topSpeedOf([10, 12, 45, 11, 13, 12]), 11); // 45 m/s (162 km/h) once
  assert.equal(topSpeedOf([10, 20, 21, 22, 5]), 20);
  assert.equal(topSpeedOf([8, null, 9]), 8);
  assert.equal(topSpeedOf([]), null);
});
