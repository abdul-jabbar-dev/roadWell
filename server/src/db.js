// One small interface over two databases: Postgres (Supabase) when DATABASE_URL is set, SQLite otherwise.
// Queries use `?` placeholders in both.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadPg, pgOptions } from './db.pgutil.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
export const isPg = !!process.env.DATABASE_URL;

/** `a = ? AND b = ?` -> `a = $1 AND b = $2` */
const toPg = (sql) => { let n = 0; return sql.replace(/\?/g, () => `$${++n}`); };

async function postgres() {
  const pg = await loadPg();
  // Opening a connection takes over a second when the database is far away, so they stay open between two taps.
  const pool = new pg.Pool({ ...pgOptions(process.env.DATABASE_URL), max: 8, idleTimeoutMillis: 5 * 60_000, keepAlive: true });
  pool.on('error', (e) => console.error('[db]', e.message));
  await pool.query('SELECT organizations.trial_until, organizations.trial_phone, users.admin_level, payments.until_at, branches.id, user_branches.user_id, buses.type_id, dispatches.walk_on, trip_log.trip_type, trip_seats.seat, parcels.proof_photo, files.kind, vendors.target, users.driver_type, routes.bill, buses.blocked, dispatches.km, trip_plans.days, planned_runs.state, holidays.date, shifts.starts, fuel_logs.litres, trip_costs.amount, routes.rules, parcels.route_id, route_riders.user_id, activity.text, activity_items.kind, organizations.costs, organizations.secure_parcels, parcels.secure, users.guest, buses.guest, places.kind, instant_trips.token_hash FROM places, instant_trips, routes, route_riders, activity, activity_items, vendors, trip_plans, planned_runs, holidays, shifts, fuel_logs, trip_costs, organizations, users, payments, branches, user_branches, buses, dispatches, trip_log, transport_types, trip_seats, parcels, files LIMIT 0').catch((e) => {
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
  // SQLite cannot add "only what is missing" in the schema file, so an older file gets its new columns here.
  const add = (table, column, type) => {
    const has = lite.pragma(`table_info(${table})`).map((c) => c.name);
    if (has.length && !has.includes(column)) lite.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  };
  add('organizations', 'trial_phone', 'TEXT');
  for (const table of ['users', 'routes', 'buses', 'trip_log', 'dispatches', 'notices']) add(table, 'branch_id', 'INTEGER REFERENCES branches(id) ON DELETE SET NULL');
  add('users', 'admin_level', "TEXT NOT NULL DEFAULT 'company'");
  add('users', 'track_all', 'INTEGER NOT NULL DEFAULT 0');
  add('buses', 'type_id', 'INTEGER REFERENCES transport_types(id) ON DELETE SET NULL');
  add('buses', 'seats_out', 'TEXT');
  add('trip_log', 'trip_type', 'TEXT');
  add('parcels', 'proof_photo', 'TEXT');
  add('parcels', 'proof_sign', 'TEXT');
  for (const table of ['users', 'buses']) add(table, 'vendor_id', 'INTEGER REFERENCES vendors(id) ON DELETE SET NULL');
  add('users', 'driver_type', "TEXT NOT NULL DEFAULT 'permanent'");
  add('users', 'access_until', 'INTEGER');
  add('routes', 'bill', 'INTEGER');
  add('buses', 'km_per_l', 'REAL');
  add('buses', 'service_due', 'INTEGER');
  add('buses', 'blocked', 'INTEGER NOT NULL DEFAULT 0');
  add('dispatches', 'km', 'REAL');
  for (const table of ['organizations', 'routes']) add(table, 'rules', 'TEXT');
  add('parcels', 'route_id', 'INTEGER REFERENCES routes(id) ON DELETE SET NULL');
  add('parcels', 'direction', 'TEXT');
  add('organizations', 'costs', 'INTEGER NOT NULL DEFAULT 0');
  add('organizations', 'secure_parcels', 'INTEGER NOT NULL DEFAULT 0');
  add('parcels', 'secure', 'INTEGER NOT NULL DEFAULT 0');
  for (const table of ['users', 'buses']) add(table, 'guest', 'INTEGER NOT NULL DEFAULT 0');
  const schema = fs.readFileSync(path.join(dir, 'schema.sqlite.sql'), 'utf8');
  // SQLite cannot take NOT NULL off a column, so dispatches from before trips without a route is copied into a new table.
  if (lite.pragma('table_info(dispatches)').some((c) => c.name === 'route_id' && c.notnull)) {
    const columns = lite.pragma('table_info(dispatches)').map((c) => c.name).join(',');
    lite.pragma('foreign_keys = OFF');
    lite.transaction(() => {
      lite.exec('ALTER TABLE dispatches RENAME TO dispatches_old; DROP INDEX IF EXISTS idx_dispatch_bus; DROP INDEX IF EXISTS idx_dispatch_driver; DROP INDEX IF EXISTS idx_dispatch_start;');
      lite.exec(schema);
      lite.exec(`INSERT INTO dispatches (${columns}) SELECT ${columns} FROM dispatches_old; DROP TABLE dispatches_old;`);
    })();
    lite.pragma('foreign_keys = ON');
  } else lite.exec(schema);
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
/** A yes or no as a parameter: SQLite has only numbers. */
export const bool = (v) => (isPg ? !!v : Number(!!v));
export const isDuplicate = (e) => e.code === '23505' || String(e.message).includes('UNIQUE');
