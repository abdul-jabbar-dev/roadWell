import fs from 'node:fs';

/** TLS settings for Supabase. Set DATABASE_CA to its certificate file to also verify the server. */
const pgSsl = () => (process.env.DATABASE_CA
  ? { ca: fs.readFileSync(process.env.DATABASE_CA, 'utf8') }
  : { rejectUnauthorized: false });

export const pgOptions = (url) => ({ connectionString: url, ssl: pgSsl() });

/** Postgres returns BIGINT as text; all of ours (ids, epoch ms, counts) fit in a JS number. */
export async function loadPg() {
  const { default: pg } = await import('pg');
  pg.types.setTypeParser(20, Number);
  return pg;
}

/** Wrong password, no such database, a table that is missing: waiting does not help. */
const FINAL = /^(28|3D|42)/;
/**
 * The first question to the database. During a deploy the old version still holds its connections, and the pooler refuses more
 * than it has; or the network hiccups. One such moment must not be a failed deploy, so it asks again for a while.
 */
export async function patiently(ask, forMs = 40_000) {
  const until = Date.now() + forMs;
  for (let wait = 500; ; wait = Math.min(wait * 2, 4000)) {
    try { return await ask(); } catch (e) {
      if (FINAL.test(e.code ?? '') || Date.now() + wait > until) throw e;
      console.error(`[db] ${e.message}. Trying again.`);
      await new Promise((next) => setTimeout(next, wait));
    }
  }
}
