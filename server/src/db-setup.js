// Creates the tables in Postgres. Safe to run again: only what is missing is created.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPg, pgOptions } from './db.pgutil.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
const quiet = process.argv.includes('--if-configured'); // run by "npm run dev"
if (!url && quiet) process.exit(0); // SQLite updates itself
if (!url) {
  console.error('Put DIRECT_URL in server/.env first (see .env.example).');
  process.exit(1);
}

const pg = await loadPg();
const client = new pg.Client(pgOptions(url));
await client.connect();
try {
  await client.query('BEGIN');
  await client.query(fs.readFileSync(path.join(dir, 'schema.pg.sql'), 'utf8'));
  await client.query('COMMIT');
  console.log('Tables ready.');
} catch (e) {
  await client.query('ROLLBACK');
  console.error('Setup failed:', e.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
