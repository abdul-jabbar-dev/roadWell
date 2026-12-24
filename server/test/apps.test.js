// The newest version of the phone apps, from a pretend GitHub.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';

const file = (name, more) => ({ name, size: 100, state: 'uploaded', browser_download_url: `https://files.test/${name}`, ...more });
const releases = [
  { assets: [file('Routewell-Rider-1.0.9.apk'), file('Routewell-Driver-1.0.3.apk')] },
  { assets: [file('Routewell-Rider-1.0.10.apk', { size: 250 }), file('Routewell-Driver-9.0.0.apk', { state: 'starter' }), file('notes.txt')] },
  { draft: true, assets: [file('Routewell-Rider-2.0.0.apk')] },
  { prerelease: true, assets: [file('Routewell-Rider-3.0.0.apk'), file('Routewell-Rider-Dev-3.0.0.apk')] },
];
let newestOf, github, server, base, asked = 0, status = 200;
before(async () => {
  github = http.createServer((_q, a) => { asked += 1; a.writeHead(status, { etag: '"1"' }); a.end(JSON.stringify(releases)); });
  await new Promise((r) => github.listen(0, r));
  process.env.APP_RELEASES_URL = `http://localhost:${github.address().port}/`;
  const { appsApi, ...rest } = await import('../src/apps.js');
  newestOf = rest.newestOf;
  server = express().use('/api', appsApi).listen(0);
  base = `http://localhost:${server.address().port}/api/app`;
});
after(() => { github.close(); server.close(); });

test('the highest version counts, not the latest one, and nothing that is not out yet', async () => {
  const [r, d, x] = await Promise.all(['rider', 'driver', 'constructor'].map((a) => fetch(`${base}/${a}`).then((y) => y.json())));
  assert.deepEqual(r, { version: '1.0.10', size: 250 }); assert.deepEqual(d, { version: '1.0.3', size: 100 }); assert.equal(x, null);
  const dev = await (await fetch(`${base}/rider?channel=development`)).json();
  assert.deepEqual(dev, { version: '3.0.0', size: 100 }, 'a pre-release is for the apps for testing');
  assert.equal(asked, 1, 'GitHub is asked once for many phones');
});
test('a file that a phone gave another name has the version of its release', () => {
  const one = (tag_name, name) => newestOf([{ tag_name, assets: [file(name)] }]);
  assert.equal(one('rider-1.0.3', 'rider app.bin').rider.version, '1.0.3'); assert.equal(one('v1.2.0', 'RoutewellDriver.apk').driver.version, '1.2.0');
  assert.deepEqual([one('new', 'rider.apk'), one('v1.2.0', 'source.zip')], [{}, {}], 'no version, or not an app');
});
test('the file comes from GitHub, not through us', async () => {
  const r = await fetch(`${base}/rider/file`, { redirect: 'manual' });
  assert.deepEqual([r.status, r.headers.get('location')], [302, 'https://files.test/Routewell-Rider-1.0.10.apk']);
  assert.equal((await fetch(`${base}/other/file`)).status, 404);
});
