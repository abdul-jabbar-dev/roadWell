// Where private files are kept: over S3 when it is set up, else in Supabase Storage with its secret key, else on this
// computer's disk with SQLite (trying out, tests). Nobody reaches them but through this server, which checks who asks.
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Supabase with every right, for the server only. Null without SUPABASE_SECRET_KEY. The key must never reach a browser or a log. */
const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
export const supabaseAdmin = SUPABASE_URL && SUPABASE_SECRET_KEY
  ? (await import('@supabase/supabase-js')).createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;

export const MAX_PICTURE = 500_000; // the browser makes a photo about 100 KB
export const MAX_PAPER = 3_000_000; // a scanned page or two
const BUCKET = process.env.S3_BUCKET || 'media';
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' };

/** What the bytes really are, whatever the sender calls them. Null when it is nothing we take. */
export function typeOf(b) {
  if (!Buffer.isBuffer(b)) return null;
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  return null;
}

const disk = (root) => ({
  async save(name, bytes) { const at = path.join(root, name); await fs.mkdir(path.dirname(at), { recursive: true }); await fs.writeFile(at, bytes); },
  read: (name) => fs.readFile(path.join(root, name)).catch((e) => { if (e.code === 'ENOENT') return null; throw e; }),
  async remove(names) { for (const n of names) await fs.rm(path.join(root, n), { force: true }); },
});

const must = ({ data, error }) => { if (error) throw new Error(`Storage: ${error.message}`); return data; };
/** Makes the private bucket at the first upload. No policies on it either: with the publishable key nobody can read, list or write. */
let made;
const makeBucket = () => (made ??= supabaseAdmin.storage.createBucket(BUCKET, { public: false, fileSizeLimit: MAX_PAPER, allowedMimeTypes: Object.keys(EXT) }).then(({ error }) => {
  if (error && !/already exists/i.test(error.message)) throw new Error(`Storage: ${error.message}`);
}).catch((e) => { made = undefined; throw e; }));

/** Supabase's own API, with the secret key. The same bucket and names as over S3, so either can read what the other wrote. */
function supabaseStore() {
  const bucket = supabaseAdmin.storage.from(BUCKET);
  return {
    async save(name, bytes, type) { await makeBucket(); must(await bucket.upload(name, bytes, { contentType: type })); },
    async read(name) {
      const { data, error } = await bucket.download(name);
      if (!error) return Buffer.from(await data.arrayBuffer());
      if (/not.?found/i.test(error.message) || error.status === 404 || String(error.statusCode) === '404') return null;
      throw new Error(`Storage: ${error.message}`);
    },
    async remove(names) { for (let i = 0; i < names.length; i += 500) must(await bucket.remove(names.slice(i, i + 500))); },
  };
}

/** Any storage that speaks S3: Supabase, Cloudflare R2, AWS, MinIO. Moving to another one is a change of settings, and copying the files. */
async function s3Store({ S3_ENDPOINT, S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY }) {
  const { AwsClient } = await import('aws4fetch');
  const client = new AwsClient({ accessKeyId: S3_ACCESS_KEY_ID, secretAccessKey: S3_SECRET_ACCESS_KEY, region: S3_REGION || 'auto', service: 's3', retries: 2 });
  const root = `${S3_ENDPOINT.replace(/\/+$/, '')}/${BUCKET}`;
  const ask = async (method, name, body, type) => {
    const res = await client.fetch(`${root}/${name}`, {
      method, body, signal: AbortSignal.timeout(30_000),
      // The hash of the bytes is signed too, so nothing can change them on the way.
      headers: { 'x-amz-content-sha256': createHash('sha256').update(body ?? '').digest('hex'), ...(type && { 'content-type': type }) },
    });
    if (res.ok) return res;
    const text = await res.text(); // XML, which names what is wrong and holds no secret
    const code = text.match(/<Code>(\w+)<\/Code>/)?.[1] ?? '';
    if (res.status === 404 && code !== 'NoSuchBucket' && method !== 'PUT') return null;
    throw Object.assign(new Error(`Storage: ${method} ${res.status} ${code}${code === 'NoSuchBucket' ? ` (make a private bucket "${BUCKET}")` : ''}`), { code });
  };
  return {
    async save(name, bytes, type) {
      if (supabaseAdmin && S3_ENDPOINT.includes('.supabase.co')) await makeBucket();
      await ask('PUT', name, bytes, type);
    },
    async read(name) { const res = await ask('GET', name); return res && Buffer.from(await res.arrayBuffer()); },
    async remove(names) { for (let i = 0; i < names.length; i += 10) await Promise.all(names.slice(i, i + 10).map((n) => ask('DELETE', n))); },
  };
}

const S3 = ['S3_ENDPOINT', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'], given = S3.filter((k) => process.env[k]);
if (given.length && given.length < S3.length) throw new Error(`Also set ${S3.filter((k) => !process.env[k]).join(' and ')}, or none of the S3 settings.`);
const store = given.length ? await s3Store(process.env)
  : supabaseAdmin ? supabaseStore()
  : process.env.DATABASE_URL ? null // a host's disk is emptied at every deploy: better no files than files that vanish
  : disk(process.env.FILES_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'files'));
export const filesOn = !!store;
export const filesIn = given.length ? `S3 at ${new URL(process.env.S3_ENDPOINT).host}` : supabaseAdmin ? 'Supabase Storage' : store ? 'this computer' : 'nowhere (set S3_* or SUPABASE_SECRET_KEY)';

/** Keeps a file and returns the name to find it by. */
export async function saveFile(folder, kind, { bytes, type }) {
  const name = `${folder}/${kind}-${randomBytes(12).toString('base64url')}.${EXT[type]}`;
  await store.save(name, bytes, type);
  return name;
}
const reading = new Map(); // name -> promise: one picture for many is read once
export const readFile = (name) => {
  if (!store) return Promise.resolve(null);
  if (!reading.has(name)) reading.set(name, store.read(name).finally(() => reading.delete(name)));
  return reading.get(name);
};
export const removeFiles = async (names) => { if (store && names.length) await store.remove(names); };

// A file is in memory as a whole while it comes or goes. Eighty papers at once were 480 MB, and a server that runs out of
// memory ends for everybody. So only so many bytes at a time; the next ones wait, and are not even read from the network.
const AT_ONCE = 24_000_000, WAIT_MS = 20_000;
export function room() {
  let used = 0;
  const line = [];
  const next = () => {
    while (line.length && (!used || used + line[0].bytes <= AT_ONCE)) {
      const x = line.shift();
      clearTimeout(x.timer);
      used += x.bytes;
      x.go(true);
    }
  };
  /** Holds room for `bytes` until this answer is done. False when there was none, and then it has answered. */
  return async (res, bytes) => {
    const got = await new Promise((go) => {
      const x = { bytes, go, timer: setTimeout(() => { line.splice(line.indexOf(x), 1); go(false); }, WAIT_MS) };
      line.push(x);
      next();
    });
    if (!got) { res.status(503).set('Retry-After', '30').json({ error: 'Many files are on their way just now. Try again in a minute.' }); return false; }
    const free = () => { used -= bytes; next(); };
    if (!res.socket || res.socket.destroyed) { free(); return false; } // gone while it waited
    res.once('close', free);
    return true;
  };
}
const roomOut = room();

/** Answers with a file, or with `missing()`. `cache`: how long a browser may keep it. */
export async function sendFile(res, f, cache, missing) {
  if (!f || !store) return missing();
  if (!(await roomOut(res, f.size ?? MAX_PICTURE))) return undefined;
  const bytes = await readFile(f.name);
  return bytes ? res.set('Cache-Control', cache).type(f.type ?? typeOf(bytes) ?? 'application/octet-stream').send(bytes) : missing();
}
