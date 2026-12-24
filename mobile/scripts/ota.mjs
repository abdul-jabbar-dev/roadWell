// Sends new JavaScript, words and design to the apps that are already on phones, without a new APK:
//   node scripts/ota.mjs rider          makes the update, for the APK whose version is in version.json; then commit and push
//   node scripts/ota.mjs rider --apk    right after a new APK was built: remembers what its native part is
// When the native part has changed since that APK (a library, a permission, an icon) this refuses: then a new APK is needed.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

const need = createRequire(import.meta.url), { createFingerprintAsync, SourceSkips } = need('@expo/fingerprint');
const app = process.argv[2], apk = process.argv.includes('--apk'), root = path.join(import.meta.dirname, '..');
if (!['rider', 'driver'].includes(app)) throw new Error('Which app? rider or driver');
const { version } = need('../version.json')[app], out = path.join(root, '../server/updates'), files = path.join(out, 'files'), place = path.join(out, `${app}-${version}.json`);
const env = { ...process.env, EXPO_PUBLIC_APP: app, CI: '1' };
for (const k of ['EXPO_PUBLIC_SERVER_URL', 'ROUTEWELL_ABIS']) { delete env[k]; delete process.env[k]; }
process.env.EXPO_PUBLIC_APP = app;
const expo = (...a) => execFileSync('npx', ['expo', ...a], { cwd: root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1e8 });
const sha = (data) => createHash('sha256').update(data);

const native = (await createFingerprintAsync(root, { platforms: ['android'], silent: true, ignorePaths: ['android/**/*', '**/.gitignore'], sourceSkips: SourceSkips.PackageJsonScriptsAll })).hash;
const was = fs.existsSync(place) ? JSON.parse(fs.readFileSync(place, 'utf8')) : null;
fs.mkdirSync(files, { recursive: true });
const save = (o) => fs.writeFileSync(place, `${JSON.stringify(o, null, 1)}\n`);
if (apk) { save({ native, manifest: null }); console.log(`${app} ${version}: remembered`); process.exit(); }
if (!was) throw new Error(`There is no APK ${version} of the ${app} app yet. Build it, then run this with --apk.`);
if (was.native !== native) throw new Error('The native part has changed: raise version and code in version.json and make a new APK.');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ota-'));
try {
  expo('export', '--platform', 'android', '--output-dir', dir);
  const { bundle, assets } = JSON.parse(fs.readFileSync(path.join(dir, 'metadata.json'), 'utf8')).fileMetadata.android;
  const put = (file, contentType, ext) => {
    const data = fs.readFileSync(path.join(dir, file)), name = sha(data).digest('hex'), to = path.join(files, `${name}.br`);
    if (!fs.existsSync(to)) fs.writeFileSync(to, zlib.brotliCompressSync(data, { params: { [zlib.constants.BROTLI_PARAM_SIZE_HINT]: data.length } }));
    return { hash: sha(data).digest('base64url'), key: createHash('md5').update(data).digest('hex'), contentType, ...(ext && { fileExtension: `.${ext}` }), url: `/api/app/js/${name}` };
  };
  const launchAsset = put(bundle, 'application/javascript'), pictures = assets.map((a) => put(a.path, `image/${a.ext}`, a.ext));
  if (was.manifest?.launchAsset.hash === launchAsset.hash) console.log(`${app} ${version}: nothing has changed`);
  else {
    const createdAt = new Date().toISOString(), h = sha(createdAt + launchAsset.hash).digest('hex'), number = Number(was.manifest?.metadata.number ?? 0) + 1;
    const id = `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
    const expoClient = JSON.parse(expo('config', '--json', '--type', 'public'));
    save({ native, manifest: { id, createdAt, runtimeVersion: version, launchAsset, assets: pictures, metadata: { number: String(number) }, extra: { expoClient } } });
    console.log(`${app} ${version}: update ${number}, ${(fs.statSync(path.join(files, `${path.basename(launchAsset.url)}.br`)).size / 1e6).toFixed(2)} MB to load`);
  }
  // Files that no update names any more
  const named = fs.readdirSync(out).filter((f) => f.endsWith('.json')).map((f) => fs.readFileSync(path.join(out, f), 'utf8')).join();
  for (const f of fs.readdirSync(files)) if (!named.includes(f.slice(0, 64))) fs.rmSync(path.join(files, f));
} finally { fs.rmSync(dir, { recursive: true }); }
