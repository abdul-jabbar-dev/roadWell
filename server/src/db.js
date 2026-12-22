// One small interface over two databases: Postgres (Supabase) when DATABASE_URL is set, SQLite otherwise.
// Queries use `?` placeholders in both.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadPg, pgOptions } from './db.pgutil.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
export const isPg = !!process.env.DATABASE_URL;

/** `a = ? AND b = ?` -> `a = $1 AND b = $2` */
export const toPg = (sql) => { let n = 0; return sql.replace(/\?/g, () => `$${++n}`); };

async function postgres() {
  const pg = await loadPg();
  const pool = new pg.Pool({ ...pgOptions(process.env.DATABASE_URL), max: 5, idleTimeoutMillis: 30_000 });
  pool.on('error', (e) => console.error('[db]', e.message));
  await pool.query('SELECT organizations.trial_until, users.org_id, payments.until_at FROM organizations, users, payments LIMIT 0').catch((e) => {
    throw new Error(`Cannot use the Postgres database (${e.message}). Run "npm run db:setup", or start with "npm run dev", which does it for you.`);
  });
  const query = (sql, params) => pool.query(toPg(sql), params);
  return {
    all: async (sql, ...p) => (await query(sql, p)).rows,
    run: async (sql, ...p) => { await query(sql, p); },
  };
}

async function sqlite() {
  const { default: Database } = await import('better-sqlite3');
  const lite = new Database(process.env.DB_FILE || path.join(dir, '..', 'data.sqlite'));
  lite.pragma('journal_mode = WAL');
  lite.pragma('foreign_keys = ON');
  lite.exec(fs.readFileSync(path.join(dir, 'schema.sqlite.sql'), 'utf8'));
  if (!lite.pragma('table_info(organizations)').some((c) => c.name === 'trial_until')) throw new Error('This SQLite test file is from an older version. Delete it and run "npm run seed".');
  const statements = new Map();
  const prepare = (sql) => statements.get(sql) || statements.set(sql, lite.prepare(sql)).get(sql);
  return {
    all: async (sql, ...p) => prepare(sql).all(...p),
    run: async (sql, ...p) => { prepare(sql).run(...p); },
  };
}

const driver = await (isPg ? postgres() : sqlite());
export const all = driver.all;
export const run = driver.run;
export const get = async (sql, ...p) => (await driver.all(sql, ...p))[0];
export const isDuplicate = (e) => e.code === '23505' || String(e.message).includes('UNIQUE');
