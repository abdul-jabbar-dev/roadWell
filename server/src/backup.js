// `npm run backup`: everything in the Supabase database into one file on this computer. The free plan makes no backups.
// `npm run restore -- <file>`: puts it into an EMPTY project, named by RESTORE_URL so it can never be the live one by mistake.
// The file holds personal data and (hashed) passwords: keep it private. Photos of deliveries are not in it.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { once } from 'node:events';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createGzip, createGunzip } from 'node:zlib';
import { loadPg, pgOptions } from './db.pgutil.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
const SKIP = new Set(['trip_path']); // big, and deleted after 30 days anyway
const LOGINS = ['users', 'identities']; // of Supabase Auth: without them everyone would have to sign up again
const PAGE = 2000;
const quote = (n) => `"${n.replaceAll('"', '""')}"`;
const full = (t) => `${quote(t.schema)}.${quote(t.name)}`;

/** Tables to keep, those that others point to first. */
async function tables(query) {
  const list = await query(`SELECT n.nspname AS schema, c.relname AS name, c.oid::int AS oid FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind = 'r' AND (n.nspname = 'public' OR (n.nspname = 'auth' AND c.relname = ANY($1))) ORDER BY n.nspname, c.relname`, [LOGINS]);
  const links = await query("SELECT conrelid::int AS child, confrelid::int AS parent FROM pg_constraint WHERE contype = 'f' AND conrelid <> confrelid");
  let left = list.filter((t) => !SKIP.has(t.name));
  const sorted = [];
  while (left.length) {
    const free = left.filter((t) => !links.some((l) => l.child === t.oid && left.some((o) => o.oid === l.parent)));
    if (!free.length) throw new Error(`Tables point to each other: ${left.map((t) => t.name).join(', ')}`);
    sorted.push(...free);
    left = left.filter((t) => !free.includes(t));
  }
  return sorted;
}

/** `query(sql, params)` gives rows. All of it as it was at one moment, even while buses are driving. */
export async function dump(query, write) {
  const counts = {};
  await query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    await write(JSON.stringify({ routewell: 1, at: new Date().toISOString() }));
    for (const t of await tables(query)) {
      await query(`DECLARE page CURSOR FOR SELECT row_to_json(t)::text AS row FROM ${full(t)} t`);
      counts[`${t.schema}.${t.name}`] = 0;
      for (;;) {
        const rows = await query(`FETCH ${PAGE} FROM page`);
        if (!rows.length) break;
        counts[`${t.schema}.${t.name}`] += rows.length;
        await write(`{"schema":${JSON.stringify(t.schema)},"table":${JSON.stringify(t.name)},"rows":[${rows.map((r) => r.row).join(',')}]}`);
      }
      await query('CLOSE page');
    }
    await write(JSON.stringify({ end: counts }));
  } finally { await query('ROLLBACK'); }
  return counts;
}

/** All or nothing. The tables must exist (db-setup) and be empty. */
export async function restore(query, lines) {
  const counts = {};
  let end = null, first = true;
  await query('BEGIN');
  try {
    const known = new Map();
    for (const t of await tables(query)) {
      if ((await query(`SELECT 1 AS x FROM ${full(t)} LIMIT 1`)).length) throw new Error(`${t.schema}.${t.name} is not empty. Restore only into a new project.`);
      const columns = await query("SELECT column_name AS name, is_identity = 'YES' AS counted FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2 AND is_generated = 'NEVER' ORDER BY ordinal_position", [t.schema, t.name]);
      known.set(`${t.schema}.${t.name}`, { ...t, columns });
    }
    for await (const line of lines) {
      const d = JSON.parse(line);
      if (first) { first = false; if (d.routewell !== 1) throw new Error('This is not a Routewell backup'); continue; }
      if (d.end) { end = d.end; continue; }
      const key = `${d.schema}.${d.table}`, t = known.get(key);
      if (!t) throw new Error(`The table ${key} does not exist here`);
      // Only what the backup has: a column that is newer than the backup gets its default.
      const has = t.columns.filter((c) => c.name in d.rows[0]).map((c) => quote(c.name)).join(',');
      await query(`INSERT INTO ${full(t)} (${has}) OVERRIDING SYSTEM VALUE SELECT ${has} FROM json_populate_recordset(NULL::${full(t)}, $1::json)`, [JSON.stringify(d.rows)]);
      counts[key] = (counts[key] ?? 0) + d.rows.length;
    }
    if (!end) throw new Error('The file is cut off');
    for (const [key, n] of Object.entries(end)) if ((counts[key] ?? 0) !== n) throw new Error(`${key}: ${counts[key] ?? 0} of ${n} rows`);
    // New rows continue after the highest number.
    for (const t of known.values()) for (const c of t.columns.filter((x) => x.counted)) {
      await query(`SELECT setval(pg_get_serial_sequence($1, $2), GREATEST((SELECT MAX(${quote(c.name)}) FROM ${full(t)}), 1), EXISTS (SELECT 1 FROM ${full(t)}))`, [full(t), c.name]);
    }
    await query('COMMIT');
  } catch (e) { await query('ROLLBACK'); throw e; }
  return counts;
}

async function main() {
  const restoring = process.argv[2] === 'restore', file = process.argv[3];
  const live = process.env.DIRECT_URL || process.env.DATABASE_URL, url = restoring ? process.env.RESTORE_URL : live;
  if (!url) throw new Error(restoring ? 'Set RESTORE_URL to the DIRECT_URL of the new, empty project.' : 'Put DIRECT_URL in server/.env first.');
  if (restoring && !file) throw new Error('Say which file: npm run restore -- backups/routewell-....ndjson.gz');
  if (restoring && [process.env.DIRECT_URL, process.env.DATABASE_URL].includes(url)) throw new Error('RESTORE_URL is the live database.');
  const pg = await loadPg();
  const client = new pg.Client(pgOptions(url));
  await client.connect();
  const query = async (sql, params) => (await client.query(sql, params)).rows ?? [];
  try {
    if (restoring) {
      await client.query(fs.readFileSync(path.join(dir, 'schema.pg.sql'), 'utf8'));
      console.table(await restore(query, readline.createInterface({ input: fs.createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity })));
      return;
    }
    const folder = process.env.BACKUP_DIR || path.join(dir, '..', 'backups');
    fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
    const name = path.join(folder, `routewell-${new Date().toISOString().slice(0, 16).replaceAll(':', '')}.ndjson.gz`);
    const part = `${name}.part`, zip = createGzip(), out = fs.createWriteStream(part, { mode: 0o600 });
    const written = once(out, 'finish');
    zip.pipe(out);
    console.table(await dump(query, async (line) => { if (!zip.write(`${line}\n`)) await once(zip, 'drain'); }));
    zip.end();
    await written;
    fs.renameSync(part, name); // a file with this name is always complete
    console.log(`Saved ${name} (${Math.ceil(fs.statSync(name).size / 1024)} KB). Keep a copy somewhere else, and private.`);
  } finally { await client.end(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.error('Failed:', e.message); process.exit(1); });
