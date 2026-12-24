// Proof of delivery (photo and signature), and the calls that use Supabase's secret key, against a pretend Supabase.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 3187, FAKE = 3188, BASE = `http://localhost:${PORT}`;
let tmp, proc, fake, env;
const T = {}, U = {}, seen = [];
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(300, 9)]);

async function call(method, p, token, body) {
  const raw = Buffer.isBuffer(body);
  const res = await fetch(`${BASE}/api${p}`, { method, headers: { 'content-type': raw ? 'image/jpeg' : 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: raw ? body : body && JSON.stringify(body) });
  const bytes = Buffer.from(await res.arrayBuffer());
  let data = null;
  try { data = JSON.parse(bytes); } catch { /* a picture */ }
  return { status: res.status, type: res.headers.get('content-type'), cache: res.headers.get('cache-control'), bytes, data };
}
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[0]} ${a[1]}: ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const no = async (status, ...a) => { const r = await call(...a); assert.equal(r.status, status, `${a[0]} ${a[1]}: ${JSON.stringify(r.data)}`); return r.data; };
const login = async (email) => (await call('POST', '/auth/login', null, { email, password: 'password123' })).data.token;
const files = () => fs.readdirSync(path.join(tmp, 'files'), { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
async function start(extra = {}) {
  proc = spawn('node', ['src/index.js'], { env: { ...env, ...extra }, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`${BASE}/readyz`)).ok) return; } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.fail('server did not start');
}

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'routewell-files-'));
  env = { ...process.env, DB_FILE: path.join(tmp, 't.sqlite'), FILES_DIR: path.join(tmp, 'files'), PORT: String(PORT), JWT_SECRET: 'test-secret', ROAD_URL: '' };
  delete env.DATABASE_URL; delete env.SUPABASE_URL; delete env.SUPABASE_SECRET_KEY;
  execFileSync('node', ['src/seed.js'], { env, stdio: 'ignore' });
  await start();
  T.boss = await login('admin@demo.test');
  T.rider = await login('rider@demo.test');
  for (const key of ['d1', 'd2']) {
    U[key] = (await ok('POST', '/admin/users', T.boss, { name: `${key} person`, email: `${key}@demo.test`, password: 'password123', role: 'driver' })).id;
    T[key] = await login(`${key}@demo.test`);
  }
  T.owner = await login('owner@demo.test');
  await ok('POST', '/super/orgs', T.owner, { name: 'Other', base: { name: 'B', lat: 22.36, lng: 91.78 }, max_buses: 2, admin: { name: 'Other admin', email: 'admin@o.test', password: 'password123' } });
  T.other = await login('admin@o.test');
});
after(() => { proc?.kill(); fake?.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

let bus;
async function parcelOnTrip() {
  const p = (await ok('POST', '/admin/parcels', T.boss, { item: 'Books', weight_kg: 5, sender_name: 'Store', receiver_name: 'Rahim', receiver_phone: '01711111111', pickup: 'Depot', dropoff: 'Bazar' })).id;
  const { id } = await ok('POST', '/admin/trips', T.boss, { route_id: null, driver_id: U.d1, bus_id: bus, type: 'parcel', stops: [{ name: 'Depot', lat: 23.9, lng: 90.3, at: Date.now() }, { name: 'Bazar', lat: 23.75, lng: 90.39, at: Date.now() + 3_600_000 }] });
  await ok('POST', `/admin/parcels/${p}/load`, T.boss, { trip_id: id });
  return { p, trip: id };
}

/** Drivers do not take pictures any more. Those of earlier deliveries stay for the office until they are 90 days old. */
async function earlier(p, kind, bytes) {
  const { default: Database } = await import('better-sqlite3');
  const db = new Database(env.DB_FILE), name = `1/parcels/${p}/${kind}-${'x'.repeat(16)}.png`;
  fs.mkdirSync(path.dirname(path.join(tmp, 'files', name)), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'files', name), bytes);
  db.prepare(`UPDATE parcels SET proof_${kind} = ? WHERE id = ?`).run(name, p);
  db.close();
}

test('pictures of earlier deliveries can be seen by the office only', async () => {
  const type = (await ok('POST', '/admin/types', T.boss, { name: 'Van', category: 'parcel', load_kg: 100, needs: [] })).id;
  bus = (await ok('POST', '/admin/buses', T.boss, { name: 'Van 1', plate: 'V-1', type_id: type })).id;
  const { p, trip } = await parcelOnTrip();
  await earlier(p, 'photo', PNG); await earlier(p, 'sign', PNG);
  await ok('POST', `/driver/parcels/${p}/deliver`, T.d1, {});

  const row = (await ok('GET', '/admin/parcels', T.boss)).find((x) => x.id === p);
  assert.deepEqual([row.photo, row.sign], [true, true]);
  assert.ok(!JSON.stringify(row).includes('proof_'), 'where the file lies is not told');
  const pic = await call('GET', `/admin/parcels/${p}/proof/photo`, T.boss);
  assert.deepEqual([pic.status, pic.type], [200, 'image/png']);
  assert.match(pic.cache, /private/);
  assert.ok(pic.bytes.equals(PNG));
  await no(404, 'GET', `/admin/parcels/${p}/proof/photo`, T.other);
  await no(403, 'GET', `/admin/parcels/${p}/proof/photo`, T.rider);
  await no(401, 'GET', `/admin/parcels/${p}/proof/photo`, null);
  await ok('POST', `/admin/trips/${trip}/end`, T.boss);
});

test('the office can finish one without proof, and a deleted parcel takes its files along', async () => {
  const before = files().length;
  const a = await parcelOnTrip();
  await ok('POST', `/admin/parcels/${a.p}/deliver`, T.boss, { received_by: 'Rahim' });
  await no(404, 'GET', `/admin/parcels/${a.p}/proof/photo`, T.boss);
  await ok('POST', `/admin/trips/${a.trip}/end`, T.boss);
  const b = await parcelOnTrip();
  await earlier(b.p, 'photo', PNG);
  assert.equal(files().length, before + 1);
  await ok('POST', `/admin/parcels/${b.p}/unload`, T.boss);
  await ok('DELETE', `/admin/parcels/${b.p}`, T.boss);
  assert.equal(files().length, before);
  await ok('POST', `/admin/trips/${b.trip}/end`, T.boss);
});

test('proof is deleted 90 days after the delivery', async () => {
  proc.kill();
  await new Promise((r) => proc.once('exit', r));
  const { default: Database } = await import('better-sqlite3');
  const db = new Database(env.DB_FILE);
  db.prepare('UPDATE parcels SET done_at = ? WHERE proof_photo IS NOT NULL').run(Date.now() - 91 * 86_400_000);
  await start(); // it cleans when it starts, then daily
  const named = () => db.prepare('SELECT COUNT(*) AS n FROM parcels WHERE proof_photo IS NOT NULL OR proof_sign IS NOT NULL').get().n;
  for (let i = 0; i < 50 && (files().length || named()); i++) await new Promise((r) => setTimeout(r, 100)); // the files go first, then their names
  assert.equal(files().length, 0);
  assert.equal(named(), 0);
  db.close();
});

test('with Supabase: a private bucket, accounts that can log in at once, and only the server holds the secret key', async () => {
  const kept = new Map();
  let bucket = null;
  fake = http.createServer((req, res) => {
    const parts = [];
    req.on('data', (c) => parts.push(c)).on('end', () => {
      const body = Buffer.concat(parts), url = decodeURIComponent(req.url);
      seen.push({ m: req.method, url, key: req.headers.apikey, body });
      const say = (status, data) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
      if (url === '/auth/v1/admin/users') { const u = JSON.parse(body); return u.email === 'taken@x.test' ? say(422, { code: 'email_exists', error_code: 'email_exists', msg: 'A user with this email address has already been registered' }) : say(200, { id: 'auth-1', email: u.email }); }
      if (url === '/storage/v1/bucket') { if (bucket) return say(400, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' }); bucket = JSON.parse(body); return say(200, { name: bucket.name }); }
      const at = url.replace('/storage/v1/object/', '');
      if (req.method === 'POST') { kept.set(at, body); return say(200, { Id: '1', Key: at }); }
      if (req.method === 'DELETE') { for (const f of JSON.parse(body).prefixes) kept.delete(`${at}/${f}`); return say(200, []); }
      if (!kept.has(at)) return say(400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
      res.writeHead(200, { 'content-type': 'image/jpeg' }); res.end(kept.get(at));
    });
  });
  await new Promise((r) => fake.listen(FAKE, r));
  const script = `
    const { saveFile, readFile, removeFiles } = await import('./src/files.js');
    const { createAccount } = await import('./src/auth.js');
    const jpeg = Buffer.concat([Buffer.from([255,216,255,224]), Buffer.alloc(20)]);
    const name = await saveFile('7/3', 'photo', { bytes: jpeg, type: 'image/jpeg' });
    const same = (await readFile(name)).equals(jpeg);
    await removeFiles([name]);
    const made = await createAccount('Karim', 'k@x.test', 'password123'), taken = await createAccount('T', 'taken@x.test', 'password123');
    console.log(JSON.stringify({ name, same, gone: await readFile(name), made, taken }));
    process.exit(0);`;
  const child = spawn('node', ['--input-type=module', '-e', script], { env: { ...env, SUPABASE_URL: `http://localhost:${FAKE}`, SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x', SUPABASE_SECRET_KEY: 'sb_secret_x' } });
  let out = '', err = '';
  child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { err += d; });
  await new Promise((r) => child.on('exit', r));
  const r = JSON.parse(out.trim().split('\n').pop() || 'null');
  assert.ok(r, err);
  assert.match(r.name, /^7\/3\/photo-[\w-]{16,}\.jpg$/);
  assert.deepEqual([r.same, r.gone, r.made, r.taken], [true, null, 'auth-1', null]);
  assert.equal(bucket.public, false);
  assert.ok(bucket.file_size_limit && bucket.allowed_mime_types.length);
  assert.ok(seen.length && seen.every((s) => s.key === 'sb_secret_x'));
  assert.equal(JSON.parse(seen.find((s) => s.url.includes('/admin/users')).body).email_confirm, true);
  const config = await call('GET', '/config');
  assert.ok(!config.bytes.toString().includes('secret'));
});

test('only so many bytes of files are in memory at a time; the next ones wait, also behind one who has gone', async () => {
  const roomIn = (await import('../src/files.js')).room(), { EventEmitter } = await import('node:events'), MB = 1e6;
  const answer = () => Object.assign(new EventEmitter(), { socket: { destroyed: false } }), got = [], first = Array.from({ length: 11 }, answer);
  first.forEach((res, i) => roomIn(res, 3 * MB).then((ok) => got.push([i, ok])));
  await new Promise(setImmediate);
  assert.deepEqual(got.map(([i]) => i), [0, 1, 2, 3, 4, 5, 6, 7]);
  first[8].socket.destroyed = true; // closed the page while it waited
  first[0].emit('close');
  await new Promise(setImmediate); await new Promise(setImmediate);
  assert.deepEqual(got.slice(8).sort((a, b) => a[0] - b[0]), [[8, false], [9, true]]);
  for (const res of first.slice(1, 10)) res.emit('close');
  await new Promise(setImmediate);
  assert.equal(got.length, 11);
});
