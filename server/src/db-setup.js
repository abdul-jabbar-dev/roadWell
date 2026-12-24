// Creates the tables in Postgres. Safe to run again: only what is missing is created.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPg, patiently, pgOptions } from './db.pgutil.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
const quiet = process.argv.includes('--if-configured'); // run by "npm run dev"
if (!url && quiet) process.exit(0); // SQLite updates itself
if (!url) {
  console.error('Put DIRECT_URL in server/.env first (see .env.example).');
  process.exit(1);
}

// A host starts the new version while the old one still answers people. The schema locks every table, in another order than
// the app reads them, so the two can wait for each other for ever: Postgres then stops one ("deadlock detected"), which was
// a failed deploy, or an error on somebody's screen. So it waits for a table only briefly, lets go of everything, and tries again.
const WAIT_MS = 300; // well under the second after which Postgres looks for a deadlock
const TRY_FOR_MS = 60_000;
const BUSY = ['55P03', '40P01']; // lock not available, deadlock detected

const schema = fs.readFileSync(path.join(dir, 'schema.pg.sql'), 'utf8');
const pg = await loadPg();
const client = await patiently(async () => { // a client can connect only once, so each try has its own
  const c = new pg.Client(pgOptions(url));
  try { await c.connect(); return c; } catch (e) { await c.end().catch(() => {}); throw e; }
});
const until = Date.now() + TRY_FOR_MS;
try {
  for (let tries = 1; ; tries++) {
    try {
      await client.query('BEGIN');
      await client.query(`SET LOCAL lock_timeout = ${WAIT_MS}`);
      await client.query(schema);
      await client.query('COMMIT');
      console.log(tries > 1 ? `Tables ready, at try ${tries}.` : 'Tables ready.');
      break;
    } catch (e) {
      await client.query('ROLLBACK');
      if (!BUSY.includes(e.code) || Date.now() > until) throw e;
      await new Promise((next) => setTimeout(next, 100 + Math.random() * 400)); // the app goes first
    }
  }
} catch (e) {
  console.error('Setup failed:', e.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
