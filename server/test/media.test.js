// Pictures and papers: who may see and change them, and the storage over S3 with a server that checks every signature.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createHash, createHmac } from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

const PORT = 3185, S3 = 3186, BASE = `http://localhost:${PORT}`, KEY = 'AKTEST', SECRET = 'very/secret+key';
let tmp, proc, s3, env;
const T = {}, U = {}, B = {}, bus = {}, kept = new Map(), refused = [];
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(500, 7)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(300, 9)]);
const PDF = Buffer.from('%PDF-1.4 a scanned page');
const sha = (b) => createHash('sha256').update(b).digest('hex'), mac = (k, t) => createHmac('sha256', k).update(t).digest();

/** AWS Signature Version 4, worked out again from what arrived. */
function signed(req, body) {
  const m = req.headers.authorization?.match(/^AWS4-HMAC-SHA256 Credential=([^/]+)\/(\d+)\/([^/]+)\/s3\/aws4_request, SignedHeaders=([^,]+), Signature=(\w+)$/);
  if (!m || m[1] !== KEY || req.headers['x-amz-content-sha256'] !== sha(body)) return false;
  const [, , date, region, names, signature] = m;
  const canonical = [req.method, req.url, '', ...names.split(';').map((h) => `${h}:${req.headers[h]}`), '', names, sha(body)].join('\n');
  const key = ['s3', 'aws4_request'].reduce(mac, mac(mac(`AWS4${SECRET}`, date), region));
  return mac(key, ['AWS4-HMAC-SHA256', req.headers['x-amz-date'], `${date}/${region}/s3/aws4_request`, sha(canonical)].join('\n')).toString('hex') === signature;
}
async function call(method, p, token, body) {
  const raw = Buffer.isBuffer(body);
  const res = await fetch(`${BASE}/api${p}`, { method, headers: { 'content-type': raw ? 'application/octet-stream' : 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: raw ? body : body && JSON.stringify(body) });
  const bytes = Buffer.from(await res.arrayBuffer());
  let data = null;
  try { data = JSON.parse(bytes); } catch { /* a file */ }
  return { status: res.status, type: res.headers.get('content-type'), cache: res.headers.get('cache-control'), bytes, data };
}
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[0]} ${a[1]}: ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const no = async (status, ...a) => { const r = await call(...a); assert.equal(r.status, status, `${a[0]} ${a[1]}: ${JSON.stringify(r.data)}`); return r.data; };
const login = async (email) => (await call('POST', '/auth/login', null, { email, password: 'password123' })).data.token;
const person = async (key, role, extra = {}) => { U[key] = (await ok('POST', '/admin/users', T.boss, { name: `${key} person`, email: `${key}@demo.test`, password: 'password123', role, ...extra })).id; T[key] = await login(`${key}@demo.test`); };
const list = async (kind, token, more = '') => (await ok('GET', `/files?kind=${kind}${more}`, token)).map((f) => f.id);
async function start() {
  proc = spawn('node', ['src/index.js'], { env, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`${BASE}/readyz`)).ok) return; } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.fail('server did not start');
}
const stop = () => new Promise((r) => { proc.once('exit', r); proc.kill(); });

before(async () => {
  s3 = http.createServer((req, res) => {
    const parts = [];
    req.on('data', (c) => parts.push(c)).on('end', () => {
      const body = Buffer.concat(parts);
      const fail = (status, code) => { res.writeHead(status, { 'content-type': 'application/xml' }); res.end(`<Error><Code>${code}</Code></Error>`); };
      if (!signed(req, body)) { refused.push(`${req.method} ${req.url}`); return fail(403, 'SignatureDoesNotMatch'); }
      if (!req.url.startsWith('/s3/media/')) return fail(404, 'NoSuchBucket');
      if (req.method === 'PUT') { kept.set(req.url, { body, type: req.headers['content-type'] }); return res.end(); }
      if (req.method === 'DELETE') { kept.delete(req.url); res.writeHead(204); return res.end(); }
      if (!kept.has(req.url)) return fail(404, 'NoSuchKey');
      return res.end(kept.get(req.url).body);
    });
  });
  await new Promise((r) => s3.listen(S3, r));
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'routewell-media-'));
  env = { ...process.env, DB_FILE: path.join(tmp, 't.sqlite'), PORT: String(PORT), JWT_SECRET: 'test-secret', ROAD_URL: '', ORG_FILES_MB: '4', S3_ENDPOINT: `http://localhost:${S3}/s3/`, S3_REGION: 'ap-south-1', S3_ACCESS_KEY_ID: KEY, S3_SECRET_ACCESS_KEY: SECRET };
  delete env.DATABASE_URL; delete env.SUPABASE_URL; delete env.SUPABASE_SECRET_KEY; delete env.S3_BUCKET;
  execFileSync('node', ['src/seed.js'], { env, stdio: 'ignore' });
  await start();
  T.boss = await login('admin@demo.test'); T.rider = await login('rider@demo.test'); T.owner = await login('owner@demo.test');
  for (const key of ['north', 'south']) B[key] = (await ok('POST', '/admin/branches', T.boss, { name: key, code: key.toUpperCase() })).id;
  await person('nadmin', 'admin', { access: { level: 'branch', branch_ids: [B.north] } });
  await person('desk', 'admin', { access: { level: 'dispatcher', branch_ids: [B.north] } });
  await person('dn', 'driver', { branch_id: B.north }); await person('ds', 'driver', { branch_id: B.south });
  for (const key of ['north', 'south']) bus[key] = (await ok('POST', '/admin/buses', T.boss, { name: `${key} bus`, plate: key, branch_id: B[key] })).id;
  await ok('POST', '/super/orgs', T.owner, { name: 'Other', base: { name: 'B', lat: 22.36, lng: 91.78 }, max_buses: 2, admin: { name: 'Other admin', email: 'admin@o.test', password: 'password123' } });
  T.other = await login('admin@o.test');
});
after(() => { proc?.kill(); s3?.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('a logo: only by the company, seen by everyone inside, and a new one replaces the old', async () => {
  for (const who of ['rider', 'dn', 'nadmin']) await no(403, 'POST', '/files/logo/org', T[who], PNG);
  await no(401, 'POST', '/files/logo/org', null, PNG);
  const first = (await ok('POST', '/files/logo/org', T.boss, PNG)).id, { id } = await ok('POST', '/files/logo/org', T.boss, JPEG);
  assert.equal(kept.size, 1);
  assert.match([...kept.keys()][0], /^\/s3\/media\/\d+\/logo\/logo-[\w-]{16}\.jpg$/);
  assert.equal([...kept.values()][0].type, 'image/jpeg');
  assert.equal((await ok('GET', '/me', T.rider)).logo, id);
  const got = await call('GET', `/files/${id}`, T.rider);
  assert.deepEqual([got.status, got.type, got.cache], [200, 'image/jpeg', 'private, max-age=31536000, immutable']);
  assert.ok(got.bytes.equals(JPEG));
  for (const [t, i] of [['rider', first], ['other', id], ['owner', id]]) await no(404, 'GET', `/files/${i}`, T[t]);
  await no(401, 'GET', `/files/${id}`, null);
  await no(404, 'DELETE', `/files/${id}`, T.rider); await no(404, 'DELETE', `/files/${id}`, T.other);
  assert.deepEqual(refused, []);
});

test('faces and vehicles stay in their branch', async () => {
  const mine = (await ok('POST', `/files/avatar/${U.dn}`, T.dn, JPEG)).id, south = (await ok('POST', `/files/avatar/${U.ds}`, T.boss, JPEG)).id;
  assert.equal((await ok('GET', '/me', T.dn)).avatar, mine);
  await no(404, 'POST', `/files/avatar/${U.ds}`, T.dn, JPEG); await no(404, 'POST', `/files/avatar/${U.ds}`, T.nadmin, JPEG); await no(404, 'POST', `/files/avatar/${U.ds}`, T.other, JPEG);
  await no(403, 'POST', `/files/avatar/${U.dn}`, T.desk, JPEG);
  assert.deepEqual(await list('avatar', T.nadmin), [mine]); assert.deepEqual(await list('avatar', T.boss), [south, mine]); assert.deepEqual(await list('avatar', T.rider), []); assert.deepEqual(await list('avatar', T.other), []);
  await no(404, 'GET', `/files/${south}`, T.nadmin);
  const n = (await ok('POST', `/files/bus/${bus.north}`, T.nadmin, JPEG)).id;
  await no(404, 'POST', `/files/bus/${bus.south}`, T.nadmin, JPEG); await no(403, 'POST', `/files/bus/${bus.north}`, T.rider, JPEG);
  assert.deepEqual(await list('bus', T.rider), [n]);
});

test('papers are only for those who manage the bus or the person', async () => {
  const until = Date.now() + 86_400_000, licence = (await ok('POST', `/files/person_paper/${U.dn}?title=Licence&until=${until}`, T.nadmin, PDF)).id;
  const fitness = (await ok('POST', `/files/bus_paper/${bus.south}?title=${encodeURIComponent('ফিটনেস')}`, T.boss, PNG)).id;
  const [row] = await ok('GET', `/files?kind=person_paper&owner=${U.dn}`, T.nadmin);
  assert.deepEqual([row.id, row.title, row.until, row.ownerId, row.type], [licence, 'Licence', until, U.dn, 'application/pdf']);
  assert.ok(!('name' in row));
  const got = await call('GET', `/files/${licence}`, T.nadmin);
  assert.deepEqual([got.type, got.cache], ['application/pdf', 'private, no-store']);
  for (const who of ['desk', 'rider', 'dn', 'ds', 'other', 'owner']) { await no(404, 'GET', `/files/${licence}`, T[who]); await no(404, 'DELETE', `/files/${licence}`, T[who]); }
  await no(404, 'GET', `/files/${fitness}`, T.nadmin);
  assert.deepEqual(await list('bus_paper', T.nadmin), []); assert.deepEqual(await list('person_paper', T.dn), []);
  await no(400, 'POST', `/files/bus_paper/${bus.south}`, T.boss, PNG); // without saying what it is
  await no(400, 'POST', `/files/bus_paper/${bus.south}?title=x`, T.boss, Buffer.from('<html><script>1</script>'));
  await no(400, 'POST', `/files/bus/${bus.south}`, T.boss, PDF);
  await no(413, 'POST', `/files/bus/${bus.south}`, T.boss, Buffer.concat([JPEG, Buffer.alloc(600_000)]));
  await no(404, 'POST', '/files/toString/1', T.boss, PNG); await no(404, 'GET', '/files?kind=constructor', T.boss);
  const size = kept.size;
  await ok('DELETE', `/files/${fitness}`, T.boss);
  assert.equal(kept.size, size - 1);
});

test('a receipt can still be sent when the service has stopped, and we see it', async () => {
  const org = (await ok('GET', '/me', T.other)).org.id;
  const db = new Database(env.DB_FILE);
  db.prepare('UPDATE organizations SET trial_until = 1 WHERE id = ?').run(org);
  await stop(); await start();
  assert.equal((await ok('GET', '/me', T.other)).blocked.code, 'expired');
  await no(403, 'POST', '/files/logo/org', T.other, PNG);
  await no(400, 'POST', '/files/receipt/org', T.other, JPEG);
  const { id } = await ok('POST', '/files/receipt/org?title=TX123', T.other, JPEG);
  assert.deepEqual(await list('receipt', T.other), [id]); assert.deepEqual(await list('receipt', T.owner, `&org=${org}`), [id]);
  await ok('GET', `/files/${id}`, T.owner).catch(() => {});
  assert.equal((await call('GET', `/files/${id}`, T.owner)).status, 200);
  await no(404, 'GET', `/files/${id}`, T.boss); await no(404, 'DELETE', `/files/${id}`, T.owner);
  assert.deepEqual(await list('receipt', T.boss), []); assert.deepEqual(await list('receipt', T.nadmin), []);
  await no(403, 'GET', '/files?kind=person_paper', T.owner);
  db.close();
});

test('a customer has a limit, and files of what is gone are cleaned up', async () => {
  const big = Buffer.concat([PDF, Buffer.alloc(2_500_000)]);
  await ok('POST', `/files/bus_paper/${bus.north}?title=a`, T.boss, big);
  assert.match((await no(409, 'POST', `/files/bus_paper/${bus.north}?title=b`, T.boss, big)).error, /room/);
  await ok('DELETE', `/admin/buses/${bus.north}`, T.boss);
  await ok('DELETE', `/admin/users/${U.dn}`, T.boss);
  assert.deepEqual(await list('bus_paper', T.boss), []);
  await stop(); await start();
  const gone = () => [...kept.keys()].filter((k) => k.includes('/bus/') || k.includes('bus_paper') || k.includes(`/${U.dn}/`)).length;
  for (let i = 0; i < 50 && gone(); i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(gone(), 0);
  assert.deepEqual(refused, []);
});
