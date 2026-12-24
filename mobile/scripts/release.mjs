// All three apps, in two steps. After each one: commit and push, the rest goes by itself.
//   node scripts/release.mjs development   to the apps for testing ("Routewell Dev")
//   node scripts/release.mjs production    what is in the apps for testing now, to everybody
// It finds out by itself what is needed. Only JavaScript, words or design changed: a small update, that comes without installing.
// The native part changed (a library, a permission, an icon): a new version, whose APKs GitHub builds (.github/workflows/apps.yml).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

const { createFingerprintAsync, SourceSkips } = createRequire(import.meta.url)('@expo/fingerprint');
const step = process.argv[2], root = path.join(import.meta.dirname, '..');
if (!['development', 'production'].includes(step)) throw new Error('Which one? development or production');
const read = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null), write = (f, o) => fs.writeFileSync(f, `${JSON.stringify(o, null, 1)}\n`);
const out = process.env.RELEASE_OUT || path.join(root, '../server/updates'), files = path.join(out, 'files'), VERSIONS = path.join(root, 'version.json'), LIVE = path.join(root, 'production.json');
fs.mkdirSync(files, { recursive: true });
for (const k of ['ROUTEWELL_ABIS', 'ROUTEWELL_CHANNEL', ...(process.env.RELEASE_OUT ? [] : ['EXPO_PUBLIC_SERVER_URL'])]) delete process.env[k];
process.env.CI = '1';
const run = (cmd, ...a) => execFileSync(cmd, a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1e8 });
const sha = (data) => createHash('sha256').update(data);
const nativeNow = async () => (await createFingerprintAsync(root, { platforms: ['android'], silent: true, ignorePaths: ['android/**/*', '**/.gitignore'], sourceSkips: SourceSkips.PackageJsonScriptsAll })).hash;

/** The JavaScript of now, as an update for the APK of this version; null when that is what the apps for testing already have. */
function makeUpdate(version, last) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-'));
  try {
    run('npx', 'expo', 'export', '--platform', 'android', '--output-dir', dir);
    const { bundle, assets } = read(path.join(dir, 'metadata.json')).fileMetadata.android, code = path.basename(bundle, '.hbc');
    if (last?.metadata.code === code) return null; // the name says which code is in it; the file itself differs a little every time
    const put = (file, contentType, ext) => {
      const data = fs.readFileSync(path.join(dir, file)), name = sha(data).digest('hex'), to = path.join(files, `${name}.br`);
      if (!fs.existsSync(to)) fs.writeFileSync(to, zlib.brotliCompressSync(data, { params: { [zlib.constants.BROTLI_PARAM_SIZE_HINT]: data.length } }));
      return { hash: sha(data).digest('base64url'), key: createHash('md5').update(data).digest('hex'), contentType, ...(ext && { fileExtension: `.${ext}` }), url: `/api/app/js/${name}` };
    };
    const launchAsset = put(bundle, 'application/javascript'), pictures = assets.map((a) => put(a.path, `image/${a.ext}`, a.ext));
    const createdAt = new Date().toISOString(), h = sha(createdAt + launchAsset.hash).digest('hex'), number = Number(last?.metadata.number ?? 0) + 1;
    const id = `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
    return { id, createdAt, runtimeVersion: version, launchAsset, assets: pictures, metadata: { number: String(number), code }, extra: { expoClient: JSON.parse(run('npx', 'expo', 'config', '--json', '--type', 'public')) } };
  } finally { fs.rmSync(dir, { recursive: true }); }
}

if (step === 'development') run(process.execPath, '--test');
for (const app of ['rider', 'driver', 'admin']) {
  process.env.EXPO_PUBLIC_APP = app;
  const versions = read(VERSIONS), { version, code } = versions[app], place = (v) => path.join(out, `${app}-${v}.json`), was = read(place(version));
  if (step === 'production') {
    if (was?.development) write(place(version), { ...was, manifest: was.development });
    if (!process.env.RELEASE_OUT && read(LIVE)[app] !== version) write(LIVE, { ...read(LIVE), [app]: version });
    console.log(`${app} ${version}${was?.development ? `-${was.development.metadata.number}` : ''}: to everybody`);
    continue;
  }
  const native = await nativeNow();
  if (was?.native === native) {
    const next = makeUpdate(version, was.development);
    if (next) write(place(version), { ...was, development: next });
    console.log(`${app} ${version}: ${next ? `small update ${next.metadata.number}` : 'nothing has changed'}`);
  } else {
    // Nobody has an APK of a version without a file here, so that number is still free.
    const next = was ? version.replace(/\d+$/, (n) => Number(n) + 1) : version;
    if (was) write(VERSIONS, { ...versions, [app]: { version: next, code: code + 1 } });
    write(place(next), { native: await nativeNow(), manifest: null, development: null });
    console.log(`${app} ${next}: the native part has changed, GitHub builds a new APK after the push`);
  }
}
// Files that no update names any more
const named = fs.readdirSync(out).filter((f) => f.endsWith('.json')).map((f) => fs.readFileSync(path.join(out, f), 'utf8')).join();
for (const f of fs.readdirSync(files)) if (!named.includes(f.slice(0, 64))) fs.rmSync(path.join(files, f));
