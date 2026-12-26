// One small interface over two databases: Postgres (Supabase) when DATABASE_URL is set, SQLite otherwise.
// Queries use `?` placeholders in both.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadPg, patiently, pgOptions, whenRoom } from './db.pgutil.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
export const isPg = !!process.env.DATABASE_URL;

/** `a = ? AND b = ?` -> `a = $1 AND b = $2` */
const toPg = (sql) => { let n = 0; return sql.replace(/\?/g, () => `$${++n}`); };

async function postgres() {
  const pg = await loadPg();
  // Opening a connection takes over a second when the database is far away, so they stay open between two taps.
  // Six: the pooler of Supabase gives 15 to everybody together, and in a deploy the old version, the new one and the setup are there at once.
  const pool = new pg.Pool({ ...pgOptions(process.env.DATABASE_URL), max: 6, idleTimeoutMillis: 5 * 60_000, keepAlive: true });
  pool.on('error', (e) => console.error('[db]', e.message));
  await patiently(() => pool.query('SELECT owner_log.at, owner_requests.state, organizations.trial_until, organizations.trial_stopped, organizations.trial_phone, organizations.trade_license, users.admin_level, payments.lines, organizations.slots_used, buses.off_at, branches.id, user_branches.user_id, buses.type_id, dispatches.walk_on, dispatches.back_kg, trip_log.trip_type, trip_seats.seat, parcels.proof_photo, files.kind, files.wish, vendors.target, users.driver_type, routes.bill, buses.blocked, dispatches.km, trip_plans.days, planned_runs.state, holidays.date, shifts.starts, fuel_logs.litres, trip_costs.amount, trip_costs.file_id, routes.rules, parcels.route_id, route_riders.user_id, activity.text, activity_items.kind, organizations.costs, organizations.secure_parcels, parcels.secure, users.guest, buses.guest, places.kind, instant_trips.token_hash, parcels.differs, parcel_items.loaded, push_subs.stop_id, reminders_sent.at, trip_track.points, sight.new_after, stops.back, riding.state, organizations.duty, duties.forgot, route_links.code FROM owner_log, owner_requests, route_links, duties, riding, stops, sight, trip_track, push_subs, push_keys, reminders_sent, parcel_items, places, instant_trips, routes, route_riders, activity, activity_items, vendors, trip_plans, planned_runs, holidays, shifts, fuel_logs, trip_costs, organizations, users, payments, branches, user_branches, buses, dispatches, trip_log, transport_types, trip_seats, parcels, files LIMIT 0')).catch((e) => {
    throw new Error(`Cannot use the Postgres database (${e.message}). Run "npm run db:setup", or start with "npm run dev", which does it for you.`);
  });
  const query = (sql, params) => { const text = toPg(sql); return whenRoom(() => pool.query(text, params)); };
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
  add('organizations', 'trial_stopped', 'INTEGER');
  add('organizations', 'trial_phone', 'TEXT');
  add('organizations', 'trade_license', 'TEXT');
  add('organizations', 'price_per_day', 'INTEGER');
  add('organizations', 'slots_used', 'INTEGER NOT NULL DEFAULT 0');
  add('organizations', 'swapped_at', 'INTEGER');
  add('buses', 'off_at', 'INTEGER');
  for (const [column, kind] of [['plan', 'TEXT'], ['days', 'INTEGER'], ['kind', "TEXT NOT NULL DEFAULT 'period'"], ['lines', 'TEXT']]) add('payments', column, kind);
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
  for (const [column, kind] of [['got_off', 'INTEGER'], ['parcels_back', 'INTEGER'], ['back_kg', 'REAL']]) add('dispatches', column, `${kind} NOT NULL DEFAULT 0`);
  for (const table of ['organizations', 'routes']) add(table, 'rules', 'TEXT');
  add('parcels', 'route_id', 'INTEGER REFERENCES routes(id) ON DELETE SET NULL');
  add('parcels', 'direction', 'TEXT');
  add('organizations', 'costs', 'INTEGER NOT NULL DEFAULT 0');
  add('organizations', 'secure_parcels', 'INTEGER NOT NULL DEFAULT 0');
  add('organizations', 'duty', 'TEXT');
  add('parcels', 'secure', 'INTEGER NOT NULL DEFAULT 0');
  add('parcels', 'instant_id', 'INTEGER REFERENCES instant_trips(id) ON DELETE SET NULL');
  add('parcels', 'loaded_at', 'INTEGER');
  add('parcels', 'differs', 'INTEGER NOT NULL DEFAULT 0');
  for (const step of ['load', 'got']) { add('parcels', `${step}_note`, "TEXT NOT NULL DEFAULT ''"); add('parcels', `${step}_file`, 'INTEGER REFERENCES files(id) ON DELETE SET NULL'); }
  for (const table of ['users', 'buses']) add(table, 'guest', 'INTEGER NOT NULL DEFAULT 0');
  for (const table of ['fuel_logs', 'trip_costs']) for (const [column, of] of [['trip_id', 'dispatches'], ['file_id', 'files']]) add(table, column, `INTEGER REFERENCES ${of}(id) ON DELETE SET NULL`);
  add('stops', 'back', 'TEXT');
  add('trip_plans', 'created_by', 'INTEGER REFERENCES users(id) ON DELETE SET NULL');
  add('users', 'trip_phone', 'TEXT');
  for (const table of ['fuel_logs', 'trip_costs']) add(table, 'changed_at', 'INTEGER');
  const schema = fs.readFileSync(path.join(dir, 'schema.sqlite.sql'), 'utf8');
  // SQLite cannot take NOT NULL off a column or change a CHECK, so a table from before is copied into a new one:
  // trips without a route, traffic cases, pictures of receipts. The new one gets the name last, because renaming the old one
  // would turn every reference to it along.
  const column = (table, name) => lite.pragma(`table_info(${table})`).find((c) => c.name === name);
  const knows = (table, kind) => lite.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(table)?.sql.includes(kind) ?? true;
  for (const [table, old] of [['dispatches', !!column('dispatches', 'route_id')?.notnull], ['trip_costs', !knows('trip_costs', "'case'")], ['files', !knows('files', "'goods'")]]) {
    if (!old) continue;
    const columns = lite.pragma(`table_info(${table})`).map((c) => c.name).join(','), made = schema.match(new RegExp(`CREATE TABLE IF NOT EXISTS ${table} (\\([\\s\\S]*?\\n\\);)`))[1];
    lite.pragma('foreign_keys = OFF');
    lite.transaction(() => lite.exec(`CREATE TABLE ${table}_new ${made} INSERT INTO ${table}_new (${columns}) SELECT ${columns} FROM ${table}; DROP TABLE ${table}; ALTER TABLE ${table}_new RENAME TO ${table};`))();
    lite.pragma('foreign_keys = ON');
  }
  add('files', 'wish', 'TEXT');
  lite.exec(schema);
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
