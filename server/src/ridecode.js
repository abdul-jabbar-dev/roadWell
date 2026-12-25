// A ride by code: every running trip can have a 6-digit code. Whoever is given it follows that one trip without an
// account, also somebody who does not belong to the company. It shows where the vehicle is and its stops, nothing about
// the driver or the riders, and it ends with the trip or when the office switches the code off.
import crypto from 'node:crypto';
import express from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { get, run, isDuplicate } from './db.js';
import { requireAuth, noEntry } from './auth.js';
import { may, inScope } from './scope.js';
import { orgOf } from './orgs.js';
import { activeById, viewOfBus, stopsOfBus } from './tracking.js';
import { roadSoon, waypoints } from './roads.js';

const KEY = crypto.createHmac('sha256', process.env.JWT_SECRET || crypto.randomBytes(32)).update('ride-code').digest(); // never fits a login
const no = (res, status, error, code) => res.status(status).json({ error, code });

export const rideApi = express.Router();

// ---------- the office and the driver: the code of a running trip ----------
/** The running trip this person may hand out, or null. */
function ownTrip(user, id) {
  const d = activeById(Number(id));
  if (!d || d.org_id !== user.orgId) return null;
  if (user.role === 'driver') return d.driver_id === user.id ? d : null;
  return may(user, 'trips') && inScope(user, d.branch_id) ? d : null;
}
const rowOf = (tripId) => get('SELECT code, off FROM ride_codes WHERE trip_id = ?', tripId);
/** A code that no other running trip has. */
async function newCode(d) {
  for (let i = 0; i < 20; i++) {
    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    if (await get('SELECT 1 AS x FROM ride_codes c JOIN dispatches d ON d.id = c.trip_id WHERE c.code = ? AND d.ended_at IS NULL', code)) continue;
    try { await run('INSERT INTO ride_codes (trip_id, org_id, code, off, created_at) VALUES (?,?,?,0,?)', d.id, d.org_id, code, Date.now()); } catch (e) { if (!isDuplicate(e)) throw e; }
    return rowOf(d.id);
  }
  throw new Error('No free ride code');
}
const shown = (row) => (row.off ? { off: true, code: null } : { off: false, code: row.code });

rideApi.get('/trips/:id/code', requireAuth(['admin', 'driver']), async (req, res) => {
  const d = ownTrip(req.user, req.params.id);
  if (!d) return no(res, 404, 'No such running trip', 'no_trip');
  res.json(shown((await rowOf(d.id)) ?? (await newCode(d))));
});

/** Switched off it lets nobody in, also those who are looking now. */
rideApi.put('/trips/:id/code', requireAuth(['admin']), async (req, res) => {
  const body = z.object({ on: z.boolean() }).safeParse(req.body), d = body.success && ownTrip(req.user, req.params.id);
  if (!body.success) return no(res, 400, 'Invalid input');
  if (!d) return no(res, 404, 'No such running trip', 'no_trip');
  if (!(await rowOf(d.id))) await newCode(d);
  await run('UPDATE ride_codes SET off = ? WHERE trip_id = ?', body.data.on ? 0 : 1, d.id);
  res.json(shown(await rowOf(d.id)));
});

// ---------- whoever has the code ----------
const open = async (code) => {
  const row = await get('SELECT c.trip_id FROM ride_codes c JOIN dispatches d ON d.id = c.trip_id WHERE c.code = ? AND c.off = 0 AND d.ended_at IS NULL', code);
  const d = row && activeById(Number(row.trip_id));
  return d && !noEntry({ role: 'rider', orgId: d.org_id, status: 'active' }) ? d : null;
};
const WINDOW = { windowMs: 15 * 60_000, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many tries. Wait a while.', code: 'too_many' } };

// Only wrong codes count: ten guesses in a quarter of an hour from one address.
rideApi.post('/ride', rateLimit({ ...WINDOW, limit: 10, skipSuccessfulRequests: true }), async (req, res) => {
  const body = z.object({ code: z.string().trim().regex(/^\d{6}$/) }).safeParse(req.body), d = body.success && (await open(body.data.code));
  if (!d) return no(res, 404, 'This code does not work. Check it, or ask for the code of the ride that runs now.', 'bad_code');
  res.json({ token: jwt.sign({ ride: d.id, code: body.data.code }, KEY, { expiresIn: '24h' }) });
});

rideApi.get('/ride', rateLimit({ ...WINDOW, limit: 6000 }), async (req, res) => { // one address can be a whole mobile network
  let pass = null;
  try { pass = jwt.verify(/^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? '', KEY, { algorithms: ['HS256'] }); } catch { /* a bad pass is like an ended ride */ }
  const d = pass && (await open(pass.code));
  if (!d || d.id !== pass.ride) return no(res, 410, 'This ride is over.', 'ride_over');
  const bus = viewOfBus(d.bus_id), stops = stopsOfBus(d.bus_id), times = new Map(bus.etas.map((e) => [e.stopId, e.seconds]));
  res.json({
    company: orgOf(d.org_id).name, vehicle: bus.name, plate: bus.plate ?? null, title: bus.trip?.title ?? null,
    lat: bus.lat ?? null, lng: bus.lng ?? null, heading: bus.heading, ageMs: bus.ageMs, online: bus.online, paused: bus.paused,
    stops: stops.map((s) => ({ name: s.name, lat: s.lat, lng: s.lng, passed: bus.passed.includes(s.id), seconds: times.get(s.id) ?? null })),
    ...(req.query.line && { line: (await roadSoon(waypoints(stops), 1500)) ?? stops.map((s) => [s.lat, s.lng]) }), // asked once: it does not change
  });
});
