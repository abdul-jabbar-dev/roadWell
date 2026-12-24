// The small updates of the phone apps.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import express from 'express';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'js-')), FILE = 'a'.repeat(64), manifest = { id: 'one', runtimeVersion: '1.0.3' };
let server, base;
const ask = (app, headers = {}) => fetch(`${base}/${app}/js`, { headers });
before(async () => {
  fs.mkdirSync(path.join(dir, 'files'));
  fs.writeFileSync(path.join(dir, 'rider-1.0.3.json'), JSON.stringify({ native: 'x', manifest }));
  fs.writeFileSync(path.join(dir, 'driver-1.0.4.json'), JSON.stringify({ native: 'x', manifest: null, development: { id: 'two' } }));
  fs.writeFileSync(path.join(dir, 'files', `${FILE}.br`), zlib.brotliCompressSync('the code'));
  process.env.JS_UPDATES_DIR = dir;
  const { jsUpdates } = await import('../src/js-updates.js');
  server = express().use('/api', jsUpdates).listen(0);
  base = `http://localhost:${server.address().port}/api/app`;
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true }); });

test('an app gets the update that was made for its APK, once', async () => {
  const r = await ask('rider', { 'expo-runtime-version': '1.0.3', 'expo-current-update-id': 'ZERO' });
  assert.deepEqual([r.status, r.headers.get('expo-protocol-version'), r.headers.get('content-type')], [200, '1', 'application/expo+json; charset=utf-8']);
  assert.deepEqual(await r.json(), manifest);
  assert.equal((await ask('rider', { 'expo-runtime-version': '1.0.3', 'expo-current-update-id': 'ONE' })).status, 204, 'it has it already');
});
test('another APK, no update yet, or nonsense: nothing new', async () => {
  for (const [app, v] of [['rider', '1.0.2'], ['driver', '1.0.4'], ['driver', '1.0.3'], ['other', '1.0.3'], ['rider', '../rider-1.0.3']]) assert.equal((await ask(app, { 'expo-runtime-version': v })).status, 204, `${app} ${v}`);
  assert.equal((await ask('rider')).status, 204);
});
test('a development update is only for the apps for testing', async () => {
  const dev = (app, v) => ask(app, { 'expo-runtime-version': v, 'expo-channel-name': 'development' });
  assert.equal((await (await dev('driver', '1.0.4')).json()).id, 'two');
  assert.equal((await (await dev('rider', '1.0.3')).json()).id, 'one', 'nothing newer to test: what everybody has');
});
test('the files come zipped, and whole for who cannot unzip', async () => {
  const r = await fetch(`${base}/js/${FILE}`, { headers: { 'accept-encoding': 'zstd, br, gzip' } });
  assert.equal(r.headers.get('content-encoding'), 'br'); assert.equal(await r.text(), 'the code'); assert.match(r.headers.get('cache-control'), /immutable/);
  const plain = await fetch(`${base}/js/${FILE}`, { headers: { 'accept-encoding': 'identity' } });
  assert.equal(plain.headers.get('content-encoding'), null); assert.equal(await plain.text(), 'the code');
  assert.deepEqual([(await fetch(`${base}/js/${'b'.repeat(64)}`)).status, (await fetch(`${base}/js/..%2Frider-1.0.3.json`)).status], [404, 404]);
});
