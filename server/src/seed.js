// Creates sample data for local development. Refuses to run in production.
import bcrypt from 'bcryptjs';
import { get, run, isPg } from './db.js';
import { trialEnd, TRIAL_DAYS } from './billing.js';

if (process.env.NODE_ENV === 'production' || isPg) {
  console.error('Refusing to seed in production or on a Postgres database.');
  process.exit(1);
}

const has = (await get('SELECT COUNT(*) AS c FROM users')).c;
if (has > 0) {
  console.log('Database already has users; skipping seed.');
  process.exit(0);
}

const pw = bcrypt.hashSync('password123', 10); // DEV ONLY
const insert = async (sql, ...params) => (await get(`${sql} RETURNING id`, ...params)).id;
const orgId = await insert("INSERT INTO organizations (name,join_code,base_name,base_lat,base_lng,max_buses,trial_until,created_at) VALUES ('Demo Company','DEMO2345','Demo Base',23.87788,90.31235,20,?,?)", trialEnd(TRIAL_DAYS), Date.now());
const addUser = (...p) => insert('INSERT INTO users (name,email,password_hash,role,org_id) VALUES (?,?,?,?,?)', ...p);
await addUser('Admin', 'admin@demo.test', pw, 'admin', orgId);
const driverId = await addUser('Karim (Driver)', 'driver@demo.test', pw, 'driver', orgId);
await addUser('Rider One', 'rider@demo.test', pw, 'rider', orgId);
await addUser('Owner', 'owner@demo.test', pw, 'superadmin', null);

// SAMPLE route around Dhaka. Replace with your base stops from the admin panel.
const routeId = await insert('INSERT INTO routes (org_id,name,color) VALUES (?,?,?)', orgId, 'Mirpur - Base', '#16a34a');
const stops = [
  ['Mirpur 10', 23.8069, 90.3687],
  ['Mirpur 1', 23.7956, 90.3537],
  ['Technical', 23.7826, 90.3472],
  ['Shyamoli', 23.7745, 90.3655],
  ['Base Gate', 23.7650, 90.3590],
];
for (const [i, [n, lat, lng]] of stops.entries()) {
  await run('INSERT INTO stops (route_id,name,lat,lng,seq) VALUES (?,?,?,?,?)', routeId, n, lat, lng, i + 1);
}
for (const t of ['07:00', '08:00', '09:30', '13:00', '16:30']) {
  await run('INSERT INTO schedules (route_id,departure) VALUES (?,?)', routeId, t);
}
await run('INSERT INTO buses (org_id,name,plate,route_id,driver_id) VALUES (?,?,?,?,?)', orgId, 'Bus 1', 'DHAKA-METRO-01', routeId, driverId);

console.log('Seeded. Dev logins (password: password123): owner@demo.test (superadmin), admin@demo.test, driver@demo.test, rider@demo.test');
