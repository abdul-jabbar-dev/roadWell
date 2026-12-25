// Instant trips: one trip of a vehicle and a driver from outside, over a private link.
// The office gives a transport type and gets a link. Whoever holds the link is the driver of that one trip, without an account:
// the link is looked up here and nowhere else, so with it nobody sees anything of the organization.
import crypto from 'node:crypto';
import express from 'express';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { all, get, run, bool, isDuplicate } from './db.js';
import { requireAuth, noEntry } from './auth.js';
import { may, inScope, scopeSql } from './scope.js';
import { pickBranch } from './branches.js';
import { orgOf } from './orgs.js';
import { busLimit } from './billing.js';
import { roadPath, roadSoon, waypoints } from './roads.js';
import { parse, no, answer, idOf, inTurn, driverSeats, driverParcels, orderField, addParcel, putOn } from './transport.js';
import { goodsOf } from './goods.js';
import { driverCosts } from './expenses.js';
import { reload, snapshot, everyBus, activeTrip, closeTrip, makePlan, ownNumbers, parsePlan, reopen, resetBus, setReport, setLink, hear, lastSeen } from './tracking.js';
import { exchange, raiseSos } from './contact.js';
import { sync, MAX_ITEMS } from './sync.js';
import { toOrg, busUpdate } from './realtime.js';
import { note } from './activity.js';

const HOUR = 3_600_000, DAY = 24 * HOUR;
const START_WITHIN = DAY;        // an unused link is dead after this
const LONGEST = DAY;             // a trip that sends nothing any more ends by itself after this
const SILENT = HOUR / 2;
const RESUME_WITHIN = 3 * HOUR;  // like the drivers of the organization (api.js)
const LATE_WITHIN = 2 * DAY;     // a phone that was offline may still send its record after the end

const hashOf = (token) => crypto.createHash('sha256').update(token).digest('hex');
const newToken = () => crypto.randomBytes(24).toString('base64url');
const coordinates = { lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) };
const phone = z.string().trim().regex(/^(\+?[\d -]{6,20})?$/, 'Enter a valid phone number');
const text = (n) => z.string().trim().max(n);

const TRIP = `SELECT i.*, t.name AS type_name, t.category, t.seats, t.load_kg AS type_load, t.needs, d.load_kg, d.bus_id, d.driver_id, d.start_at, d.ended_at, d.end_reason, d.created_at AS trip_created, d.plan
  FROM instant_trips i LEFT JOIN transport_types t ON t.id = i.type_id LEFT JOIN dispatches d ON d.id = i.trip_id`;
const running = (i) => i.trip_id != null && i.ended_at == null && activeTrip(i.bus_id)?.id === i.trip_id;
const stateOf = (i) => (running(i) ? 'running' : i.trip_id != null ? 'ended' : i.cancelled_at ? 'cancelled' : i.expires_at <= Date.now() ? 'expired' : 'waiting');
async function changed(orgId) {
  await reload();
  toOrg(orgId, 'config:changed');
  toOrg(orgId, 'buses:snapshot', snapshot(orgId));
}

// ---------- the office ----------
export const instantApi = express.Router();
const login = requireAuth(['admin']);
const need = (what) => (req, res, next) => login(req, res, () => (may(req.user, what) ? next() : res.status(403).json({ error: 'Your role does not allow this' })));
const own = async (req) => { const i = await get(`${TRIP} WHERE i.id = ? AND i.org_id = ?`, idOf(req.params.id), req.user.orgId); return i && inScope(req.user, i.branch_id) ? i : null; };
const missing = no(404, 'No such instant trip');
/** They cost no place in the plan, so there is a limit: as many at once as the plan has vehicles. */
async function full(orgId) {
  const max = busLimit(orgOf(orgId));
  const { n } = await get('SELECT COUNT(*) AS n FROM instant_trips i LEFT JOIN dispatches d ON d.id = i.trip_id WHERE i.org_id = ? AND i.cancelled_at IS NULL AND ((i.trip_id IS NULL AND i.expires_at > ?) OR (i.trip_id IS NOT NULL AND d.ended_at IS NULL))', orgId, Date.now());
  return Number(n) >= max ? no(402, `Your plan has ${max} instant trips at the same time. End or cancel one first.`) : null;
}

instantApi.get('/admin/instant', need('trips'), async (req, res) => {
  const [scope, ...args] = scopeSql(req.user, 'i.branch_id');
  const rows = await all(`${TRIP} WHERE i.org_id = ? AND (i.created_at > ? OR (i.trip_id IS NOT NULL AND d.ended_at IS NULL))${scope} ORDER BY i.id DESC LIMIT 200`, req.user.orgId, Date.now() - 7 * DAY, ...args);
  const orders = rows.length ? await all(`SELECT id, item, instant_id FROM parcels WHERE instant_id IN (${rows.map(() => '?').join(',')}) ORDER BY id`, ...rows.map((i) => i.id)) : [];
  res.json(rows.map((i) => ({
    id: i.id, state: stateOf(i), branchId: i.branch_id ?? null, type: i.type_name ?? null, vehicle: i.vehicle, plate: i.plate, driverName: i.driver_name, driverPhone: i.driver_phone,
    to: i.to_name || null, note: i.note, riders: !!i.riders, createdAt: i.created_at, expiresAt: i.expires_at, tripId: i.trip_id ?? null, startAt: i.start_at ?? null, endedAt: i.ended_at ?? null,
    carries: orders.filter((p) => p.instant_id === i.id).map(({ id, item }) => ({ id, item })),
  })));
});

instantApi.post('/admin/instant', need('trips'), async (req, res) => {
  const d = parse(z.object({
    type_id: z.number().int().positive(), vehicle: text(60).default(''), plate: text(30).default(''), driver_name: text(80).default(''), driver_phone: phone.default(''),
    to: z.object({ name: text(80).min(1), ...coordinates }).nullable().default(null), note: text(200).default(''), riders: z.boolean().default(false), branch_id: z.number().int().positive().nullable().optional(),
    order: orderField.nullable().default(null),
  }), req.body, res);
  if (!d) return;
  const type = await get("SELECT name, category, load_kg, needs FROM transport_types WHERE id = ? AND org_id = ? AND status = 'active'", d.type_id, req.user.orgId);
  if (!type) return answer(res, no(400, 'Choose a transport type'));
  const wrong = d.order && badOrder(d, type);
  if (wrong) return answer(res, no(400, wrong));
  const branch = await pickBranch(d.branch_id, req, res);
  if (branch === undefined) return;
  if (branch != null && (await get('SELECT status FROM branches WHERE id = ?', branch))?.status === 'paused') return answer(res, no(409, 'This branch is paused, so no trip can start'));
  answer(res, await inTurn(`instant-org${req.user.orgId}`, async () => {
    const stop = await full(req.user.orgId);
    if (stop) return stop;
    const token = newToken(), now = Date.now();
    const { id } = await get('INSERT INTO instant_trips (org_id,branch_id,type_id,vehicle,plate,driver_name,driver_phone,to_name,to_lat,to_lng,note,riders,token_hash,created_by,created_at,expires_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id',
      req.user.orgId, branch, d.type_id, d.vehicle, d.plate, d.driver_name, d.driver_phone, d.to?.name ?? '', d.to?.lat ?? null, d.to?.lng ?? null, d.note, bool(d.riders), hashOf(token), req.user.id, now, now + START_WITHIN);
    toOrg(req.user.orgId, 'config:changed');
    await note(req.user, branch, `Made a link for an instant trip, ${type.name}${d.to ? ` to ${d.to.name}` : ''}`);
    const org = orgOf(req.user.orgId), o = d.order;
    const parcel = o && (await addParcel(req.user, branch, { ...o, item: '', sender_name: org.name, sender_phone: '', pickup: o.pickup || org.base_name, dropoff: o.dropoff || d.to.name, route_id: null, direction: null }, id));
    return { status: 201, data: { id, token, expiresAt: now + START_WITHIN, parcel } };
  }));
});
/** Why this vehicle cannot take the order, or null. Asked now, because the driver starts it when nobody of the office is there. */
function badOrder({ order: o, to }, type) {
  if (type.category === 'passenger' || type.load_kg == null) return `${type.name} carries no parcels`;
  if (o.weight_kg > type.load_kg) return `Too heavy: ${type.name} may carry ${type.load_kg} kg`;
  if (o.cod_amount > 0 && !JSON.parse(type.needs).includes('cod')) return `${type.name} does not take cash on delivery`;
  return o.dropoff || to ? null : 'Write where the goods go';
}

/** Only the hash is kept, so a lost link cannot be shown again: there is a new one, and the old one stops working. */
instantApi.post('/admin/instant/:id/link', need('trips'), async (req, res) => {
  const first = await own(req);
  if (!first) return answer(res, missing);
  answer(res, await inTurn(`instant-org${first.org_id}`, async () => {
    const i = await own(req), state = stateOf(i);
    if (state === 'cancelled' || state === 'ended') return no(409, 'This instant trip is over. Make a new one.');
    const stop = state === 'expired' && (await full(i.org_id));
    if (stop) return stop;
    const token = newToken(), until = Date.now() + START_WITHIN;
    await run('UPDATE instant_trips SET token_hash = ?, expires_at = ? WHERE id = ?', hashOf(token), until, i.id);
    toOrg(i.org_id, 'config:changed');
    await note(req.user, i.branch_id, 'Made a new link for an instant trip. The old link stopped working', i.trip_id && ['trip', i.trip_id, `Trip ${i.trip_id}`]);
    return { data: { id: i.id, token, expiresAt: until } };
  }));
});

instantApi.delete('/admin/instant/:id', need('trips'), async (req, res) => {
  const first = await own(req);
  if (!first) return answer(res, missing);
  await inTurn(`instant${first.id}`, async () => { // not while the driver starts
    const i = await own(req);
    if (i.cancelled_at) return;
    await run('UPDATE instant_trips SET cancelled_at = ? WHERE id = ?', Date.now(), i.id);
    if (running(i)) busUpdate(closeTrip(i.bus_id));
    toOrg(i.org_id, 'config:changed');
    await note(req.user, i.branch_id, `Cancelled an instant trip${i.type_name ? `, ${i.type_name}` : ''}`, i.trip_id && ['trip', i.trip_id, `Trip ${i.trip_id}`]);
  });
  answer(res);
});

/** Nobody pressed End, and the phone has been silent since. Run now and then. */
export function endForgotten(now = Date.now()) {
  for (const b of everyBus()) if (b.trip?.instant && now - b.trip.startAt > LONGEST && now - lastSeen(b.busId) > SILENT) busUpdate(closeTrip(b.busId));
}

// ---------- the driver, with the link ----------
export const guestApi = express.Router();
guestApi.use(rateLimit({ windowMs: 15 * 60_000, limit: 6000, standardHeaders: true, legacyHeaders: false })); // one address can be a whole mobile network
const link = async (req, res, next) => {
  const token = /^Bearer ([\w-]{32})$/.exec(req.headers.authorization ?? '')?.[1];
  const i = token && (await get(`${TRIP} WHERE i.token_hash = ?`, hashOf(token)));
  if (!i || i.cancelled_at || (i.ended_at && Date.now() - i.ended_at > LATE_WITHIN)) return answer(res, no(404, 'This link does not work any more. Ask the office for a new one.'));
  const stop = noEntry({ role: 'driver', orgId: i.org_id, status: 'active' });
  if (stop) return res.status(403).json(stop);
  req.instant = i;
  next();
};
const perLink = (windowMs, limit) => rateLimit({ windowMs, limit, keyGenerator: (r) => `instant:${r.instant.id}` });
const canResume = (i) => i.trip_id != null && i.end_reason === 'driver' && Date.now() - i.ended_at < RESUME_WITHIN;

/** What the driver sees of the running trip. */
function liveOf(i, trip = i.trip_id) {
  const b = trip == null ? null : snapshot(i.org_id).find((x) => x.trip?.id === trip);
  return b && { arrival: b.trip.arrival, meters: b.etas.at(-1)?.meters ?? null, status: b.status, report: b.report?.kind ?? null, seats: b.trip.seats, rev: b.trip.rev };
}
/** What the driver will carry, for the page before the start: no names and phone numbers yet. */
async function orderOf(i) {
  const rows = await all("SELECT id, pickup, dropoff, weight_kg FROM parcels WHERE instant_id = ? AND status = 'waiting' ORDER BY id", i.id), goods = await goodsOf(rows.map((p) => p.id));
  return rows.map((p) => ({ pickup: p.pickup, dropoff: p.dropoff, weightKg: p.weight_kg, items: goods.get(p.id).map(({ name, qty, unit }) => ({ name, qty, unit })) }));
}
async function pageOf(i) {
  const state = { running: 'running', ended: 'ended', expired: 'expired' }[stateOf(i)] ?? 'ready', stops = parsePlan(i.plan)?.stops ?? [];
  return {
    id: i.id, state, org: orgOf(i.org_id).name, type: i.type_name ?? null, vehicle: i.vehicle, plate: i.plate, driverName: i.driver_name, driverPhone: i.driver_phone, riders: !!i.riders,
    to: i.to_lat == null ? (i.to_name ? { name: i.to_name } : null) : { name: i.to_name, lat: i.to_lat, lng: i.to_lng }, note: i.note, canResume: canResume(i), costs: !!orgOf(i.org_id).costs, parcels: i.load_kg != null,
    trip: i.trip_id == null ? null : { id: i.trip_id, startAt: i.start_at, endedAt: i.ended_at ?? null, path: stops.length > 1 ? await roadSoon(waypoints(stops)) : null },
    live: liveOf(i), ...(state === 'ready' && { order: await orderOf(i) }),
  };
}
guestApi.get('/', link, async (req, res) => res.json(await pageOf(req.instant)));

/** The picture on the map. */
const iconOf = (i) => (i.category === 'parcel' ? 'truck' : i.seats == null ? 'bus' : i.seats <= 5 ? 'car' : i.seats <= 16 ? 'mini' : 'bus');
/** The vehicle from outside: the same row when it comes again. A vehicle of the customer with this plate is never used. */
async function guestBus(i, d) {
  const ours = await get('SELECT 1 AS x FROM buses WHERE org_id = ? AND plate = ? AND guest = FALSE', i.org_id, d.plate);
  const plate = ours ? `${d.plate} (instant)` : d.plate, name = d.vehicle || i.vehicle || i.type_name || 'Instant';
  const known = await get('SELECT id FROM buses WHERE org_id = ? AND plate = ? AND guest = TRUE', i.org_id, plate);
  if (known && (await get('SELECT 1 AS x FROM dispatches WHERE bus_id = ? AND ended_at IS NULL', known.id))) return null;
  if (!known) return { id: (await get('INSERT INTO buses (org_id,branch_id,name,plate,icon,audience,type_id,guest) VALUES (?,?,?,?,?,?,?,TRUE) RETURNING id', i.org_id, i.branch_id, name, plate, iconOf(i), 'all', i.type_id)).id, name };
  await run('UPDATE buses SET branch_id = ?, name = ?, icon = ?, type_id = ?, status = NULL, status_at = NULL WHERE id = ?', i.branch_id, name, iconOf(i), i.type_id, known.id);
  return { id: known.id, name };
}

guestApi.post('/start', link, perLink(60_000, 10), async (req, res) => {
  // Many drivers do not write easily, so only a phone number is needed, and not even that when the office wrote it down.
  const body = parse(z.object({
    name: text(80).default(''), phone: phone.default(''), vehicle: text(60).default(''), plate: text(30).default(''), to_name: text(80).default(''), position: z.object(coordinates),
  }), req.body, res);
  if (!body) return;
  const known = req.instant, d = { ...body, name: body.name || known.driver_name || 'Driver', phone: body.phone || known.driver_phone, plate: body.plate || known.plate || `INSTANT-${known.id}` };
  if (!d.phone) return answer(res, no(400, 'Enter your phone number'));
  answer(res, await inTurn(`instant${req.instant.id}`, async () => {
    const i = await get(`${TRIP} WHERE i.id = ?`, req.instant.id);
    if (i.trip_id != null) return running(i) ? { data: { trip: i.trip_id } } : no(409, 'This trip is over');
    if (i.cancelled_at || i.token_hash !== req.instant.token_hash) return no(404, 'This link does not work any more. Ask the office for a new one.');
    if (i.expires_at <= Date.now()) return no(410, 'This link is too old. Ask the office for a new one.');
    if (i.branch_id != null && (await get('SELECT status FROM branches WHERE id = ?', i.branch_id))?.status === 'paused') return no(409, 'This branch is paused, so no trip can start');

    const now = Date.now(), from = { name: 'Start', ...d.position }, to = i.to_lat == null ? null : { name: i.to_name, lat: i.to_lat, lng: i.to_lng };
    if (to) await roadPath([from, to]).catch(() => null); // for a better time; without it, a straight line
    const way = to && makePlan(null, 'incoming', null, [from, to]), end = way ? now + Math.max(60, way.seconds) * 1000 : now + LONGEST;
    const seats = i.category === 'parcel' ? null : i.seats ?? null, load = i.category === 'passenger' ? null : i.type_load ?? null;
    const type = i.riders ? (load == null ? 'passenger' : 'mixed') : i.category === 'parcel' ? 'parcel' : 'charter'; // riders are never shown a parcel trip or a hired vehicle
    const own = ownNumbers(), stops = way ? way.stops.map(({ offset, ...s }, n) => ({ ...s, id: -(own + n), at: n ? end : now })) : [];
    const where = i.to_name || d.to_name;
    const plan = { title: where ? `Instant trip to ${where}` : 'Instant trip', instant: true, open: !to, note: i.note, audience: 'all', from: d.position, stops, needs: load != null && JSON.parse(i.needs ?? '[]').includes('cod') ? ['cod'] : [], ...(seats && { capacity: seats }) }; // seats are counted, and nobody books one
    const taken = no(409, 'A trip with this number plate is running already');
    const bus = await guestBus(i, d);
    if (!bus) return taken;
    // An address that nobody can register before us, and that no mail reaches.
    const driver = await get("INSERT INTO users (org_id,branch_id,name,email,password_hash,role,phone,driver_type,guest) VALUES (?,?,?,?,'','driver',?,'temporary',TRUE) RETURNING id", i.org_id, i.branch_id, d.name, `instant-${crypto.randomUUID()}@guest.invalid`, d.phone);
    let trip;
    try {
      trip = (await get('INSERT INTO dispatches (org_id,branch_id,route_id,bus_id,driver_id,direction,created_at,start_at,expected_end,plan,trip_type,seats,load_kg) VALUES (?,?,NULL,?,?,?,?,?,?,?,?,?,?) RETURNING id',
        i.org_id, i.branch_id, bus.id, driver.id, 'incoming', now, now, end, JSON.stringify(plan), type, seats, load)).id;
    } catch (e) {
      await run('DELETE FROM users WHERE id = ?', driver.id);
      if (isDuplicate(e)) return taken;
      throw e;
    }
    await run('UPDATE instant_trips SET trip_id = ?, driver_name = ?, driver_phone = ?, plate = ?, vehicle = ?, to_name = ? WHERE id = ?', trip, d.name, d.phone, d.plate, d.vehicle || i.vehicle, where, i.id);
    resetBus(bus.id);
    await run('UPDATE buses SET driver_id = ? WHERE id = ?', driver.id, bus.id);
    await changed(i.org_id);
    const left = await loadOrder(i.id, trip);
    await note({ orgId: i.org_id, id: null, name: `${d.name} (instant)` }, i.branch_id, `Started an instant trip with ${bus.name}, ${d.plate}${where ? `, to ${where}` : ''}${left.length ? `. Not on it: ${left.join('; ')}` : ''}`, ['trip', trip, `Trip ${trip}`]);
    return { status: 201, data: { trip } };
  }));
});
/** What was ordered with the link gets on. Returns what could not, and why: the office may have changed it since. */
async function loadOrder(instantId, tripId) {
  const left = [];
  for (const { id } of await all("SELECT id FROM parcels WHERE instant_id = ? AND status = 'waiting' ORDER BY id", instantId)) {
    await inTurn(`parcel${id}`, async () => {
      const p = await get("SELECT * FROM parcels WHERE id = ? AND status = 'waiting'", id), failed = p && (await putOn(p, tripId));
      if (failed) left.push(`#${id} ${p.item}: ${failed.error}`);
    });
  }
  return left;
}

/** The same record as from the phone of a driver of the organization, see sync.js. `trip`: null when it is over. */
guestApi.post('/sync', link, perLink(60_000, 90), async (req, res) => {
  const d = parse(z.object({ sentAt: z.number(), items: z.array(z.any()).max(MAX_ITEMS), gps: z.boolean().optional(), seen: z.array(z.number()).max(50).optional() }), req.body, res), i = req.instant;
  if (!d) return;
  if (i.trip_id == null) return answer(res, no(409, 'This trip has not started'));
  const { views, trip } = await sync(i.driver_id, d.items, d.sentAt);
  views.forEach(busUpdate);
  if (trip != null) {
    hear(i.bus_id);
    if (d.gps === false || (d.gps == null && !d.items.length)) busUpdate(setLink(i.bus_id, 'gps')); // it is there, but does not know where
  }
  res.json({ ok: true, trip, live: liveOf(i, trip), messages: trip == null ? [] : exchange(i.driver_id, d.seen) });
});

/** What is on board of this one trip, as its driver. */
const asDriver = (req, res, next) => {
  const i = req.instant;
  if (i.trip_id == null) return answer(res, no(409, 'This trip has not started'));
  req.user = { id: i.driver_id, name: `${i.driver_name} (instant)`, role: 'driver', orgId: i.org_id };
  next();
};
const seats = (work) => [link, perLink(60_000, 120), asDriver, (req, res) => { req.params.id = String(req.instant.trip_id); return work(req, res); }];
guestApi.get('/seats', ...seats(driverSeats.showSeats));
guestApi.put('/seats/:seat', ...seats(driverSeats.tapSeat));
guestApi.patch('/seats/:booking', ...seats(driverSeats.markBooking));
guestApi.post('/walk-on', ...seats(driverSeats.countStanding));
// Handed over after the trip too: it ends by itself on arrival.
const ofTrip = (work) => [link, perLink(60_000, 120), asDriver, work];
guestApi.get('/parcels', ...ofTrip(driverParcels.list));
guestApi.post('/parcels/:id/count', ...ofTrip(driverParcels.count));
guestApi.post('/parcels/:id/photo/:step', ...ofTrip(driverParcels.photo));
guestApi.get('/parcels/:id/pictures/:file', ...ofTrip(driverParcels.picture));
guestApi.post('/parcels/:id/deliver', ...ofTrip(driverParcels.handOver));
guestApi.post('/parcels/:id/failed', ...ofTrip(driverParcels.giveBack));
guestApi.get('/costs', ...ofTrip(driverCosts.list));
guestApi.get('/bills', ...ofTrip(driverCosts.bills));
guestApi.post('/costs', ...ofTrip(driverCosts.add));
guestApi.post('/costs/:key/photo', ...ofTrip(driverCosts.photo));
guestApi.delete('/costs/:key', ...ofTrip(driverCosts.remove));

guestApi.post('/sos', link, perLink(60_000, 10), async (req, res) => {
  const i = req.instant;
  if (!running(i)) return answer(res, no(409, 'No trip is running. Call the office'));
  await raiseSos(i.org_id, i.bus_id, { id: null, name: i.driver_name, phone: i.driver_phone });
  answer(res);
});

guestApi.post('/report', link, perLink(60_000, 30), async (req, res) => {
  const d = parse(z.object({ kind: z.enum(['jam', 'late', 'accident']).nullable() }), req.body, res);
  if (!d) return;
  const view = running(req.instant) && setReport(req.instant.bus_id, d.kind);
  if (!view) return answer(res, no(409, 'There is no trip to report about'));
  busUpdate(view);
  answer(res);
});

guestApi.post('/resume', link, perLink(60_000, 10), async (req, res) => {
  answer(res, await inTurn(`instant${req.instant.id}`, async () => {
    const i = await get(`${TRIP} WHERE i.id = ?`, req.instant.id);
    if (i.trip_id != null && running(i)) return { data: { trip: i.trip_id } };
    if (!canResume(i)) return no(409, 'This trip is over. Ask the office for a new link.');
    try {
      await reopen(await get('SELECT * FROM dispatches WHERE id = ?', i.trip_id));
    } catch (e) {
      if (isDuplicate(e)) return no(409, 'A trip with this number plate is running already');
      throw e;
    }
    await changed(i.org_id);
    return { data: { trip: i.trip_id } };
  }));
});
