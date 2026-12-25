// The contact with a driver from the first position to the end of the trip: is the phone there, does it know where it is,
// and what the office wants to tell the driver. All of it is in memory. Nothing is sent unless something changed.
import express from 'express';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { requireAuth } from './auth.js';
import { may, inScope, canSee, scopeSql } from './scope.js';
import { all, get } from './db.js';
import { parse, no, answer, idOf } from './transport.js';
import { onRoad, setLink, busForDriver, activeById, snapshot, howFar, parsePlan } from './tracking.js';
import { note } from './activity.js';
import { busUpdate, toOrg, toOffice, socketsOf } from './realtime.js';

const SILENT_MS = Number(process.env.SILENT_MS) || 25_000; // a phone sends at least every 10 s, also from a parked vehicle
export const SWEEP_MS = SILENT_MS / 5;
const GRACE_MS = 3000;   // a page that is loaded again, or a change of the network
const KEEP = 20;         // messages per trip

// ---------- is the driver there? ----------
/** Nothing heard for a while: the phone is away, or it is connected and has no position. Covers those without a socket too. */
export function lookForSilence(now = Date.now()) {
  for (const { busId, driverId, heardAt } of onRoad()) {
    if (now - heardAt > SILENT_MS) busUpdate(setLink(busId, socketsOf(driverId).length ? 'gps' : 'net', heardAt));
  }
  for (const id of messages.keys()) if (!activeById(id)) messages.delete(id);
}

/** A driver's connection. What it tells beside the positions, and what it missed. */
export function greet(socket) {
  const { id } = socket.data.user;
  socket.on('driver:gps_lost', () => { const bus = busForDriver(id); if (bus) busUpdate(setLink(bus.id, 'gps')); });
  socket.on('driver:seen', (message, done) => { confirm(id, [message]); if (typeof done === 'function') done(); });
  socket.on('disconnect', (reason) => {
    if (!socket.data.drives) return; // the phone app sends its positions another way
    const at = Date.now();
    setTimeout(() => {
      const trip = onRoad().find((t) => t.driverId === id);
      if (trip && trip.heardAt <= at && !socketsOf(id).length) busUpdate(setLink(trip.busId, 'net', at));
    }, reason === 'ping timeout' ? 0 : GRACE_MS).unref();
  });
  for (const m of waitingFor(id)) hand(socket, m);
}

// ---------- messages ----------
const messages = new Map(); // trip id -> [{ id, trip, driverId, kind, text, by, at, deliveredAt, seenAt }], oldest first
let lastId = Date.now(); // goes on after a restart: a phone remembers which ones it has shown
const forDriver = ({ id, trip, kind, text, at }) => ({ id, trip, kind, text, at });
const forOffice = ({ id, kind, text, by, at, deliveredAt, seenAt }) => ({ id, kind, text, by, at, deliveredAt, seenAt });

function mark(m, what) {
  if (m[what]) return;
  m[what] = Date.now();
  if (what === 'seenAt') m.deliveredAt ??= m.seenAt;
  const d = activeById(m.trip);
  if (d) toOrg(d.org_id, 'messages', { trip: m.trip });
}
const waitingFor = (driverId) => [...messages.values()].flat().filter((m) => m.driverId === driverId && !m.seenAt && activeById(m.trip));
const hand = (socket, m) => socket.emit('driver:message', forDriver(m), () => mark(m, 'deliveredAt'));
const confirm = (driverId, ids) => { for (const m of waitingFor(driverId)) if (ids.includes(m.id)) mark(m, 'seenAt'); };

/** For a driver without a socket: confirms what was read, and returns what still has to be. */
export function exchange(driverId, seen = []) {
  confirm(driverId, seen);
  const list = waitingFor(driverId);
  for (const m of list) mark(m, 'deliveredAt');
  return list.map(forDriver);
}
/**
 * The same for the app, which tells each thing once: `got` arrived, `seen` was read. With `seen` (an app that was just opened
 * sends an empty one, an older app always sends it) it hears of all that is unread, and else only of what has not arrived yet.
 * undefined when there is nothing.
 */
export function news(driverId, got = [], seen) {
  for (const m of got.length ? waitingFor(driverId) : []) if (got.includes(m.id)) { m.onPhone = true; mark(m, 'deliveredAt'); }
  if (seen) return exchange(driverId, seen);
  const list = waitingFor(driverId).filter((m) => !m.onPhone);
  return list.length ? list.map(forDriver) : undefined;
}

export const contactApi = express.Router();
const login = requireAuth(['admin']);
/** A running trip of a branch where this person starts and ends trips. */
const own = (req, res, next) => login(req, res, () => {
  if (!may(req.user, 'trips')) return res.status(403).json({ error: 'Your role does not allow this' });
  const d = activeById(idOf(req.params.id));
  if (!d || d.org_id !== req.user.orgId || !inScope(req.user, d.branch_id)) return answer(res, no(404, 'This trip is not running'));
  req.trip = d;
  next();
});
contactApi.get('/admin/trips/:id/messages', own, (req, res) => res.json((messages.get(req.trip.id) ?? []).map(forOffice)));
/** Without a text it is a poke: the phone rings. */
contactApi.post('/admin/trips/:id/messages', own, rateLimit({ windowMs: 60_000, limit: 30, keyGenerator: (r) => String(r.user.id) }), (req, res) => {
  const d = parse(z.object({ text: z.string().trim().min(1).max(200).nullish() }), req.body, res), { trip } = req;
  if (!d) return;
  res.status(201).json(forOffice(post(trip, d.text ? 'text' : 'poke', d.text ?? null, req.user.name)));
});

/** From the office to the driver of a trip: kept until it is seen. A new poke replaces one that nobody has seen yet. */
function post(trip, kind, text, by) {
  const m = { id: ++lastId, trip: trip.id, driverId: trip.driver_id, kind, text, by, at: Date.now(), deliveredAt: null, seenAt: null };
  const before = (messages.get(trip.id) ?? []).filter((x) => kind !== 'poke' || x.kind !== 'poke' || x.seenAt);
  messages.set(trip.id, [...before, m].slice(-KEEP));
  for (const socket of socketsOf(trip.driver_id)) hand(socket, m);
  toOrg(trip.org_id, 'messages', { trip: trip.id });
  return m;
}

// ---------- SOS ----------
// A driver who needs help. The office hears it at once, and it stays on its screens until somebody there says it was seen,
// also when the trip is ended meanwhile.
const calls = new Map(); // bus id -> what the office is shown
/** The calls of one organization. Whose branches may be seen is decided where they are sent. */
const callsOf = (orgId) => [...calls.values()].filter((c) => c.orgId === orgId);
const tellCalls = (orgId) => toOffice(orgId, 'sos', callsOf(orgId));

/** For a page that was opened after the call. */
export function tellOffice(socket) {
  const user = socket.data.user;
  if (may(user, 'view')) socket.emit('sos', callsOf(user.orgId).filter((c) => canSee(user, c.branchId)));
}

/** Pressed again, it stays one call, from the first time. */
export async function raiseSos(orgId, busId, driver) {
  const bus = snapshot(orgId).find((b) => b.busId === busId);
  if (!bus || calls.has(busId)) return;
  const tripId = bus.trip?.id ?? null;
  calls.set(busId, { orgId, busId, tripId, branchId: bus.branchId, busName: bus.name, driverName: driver.name ?? '', driverPhone: driver.phone ?? null, at: Date.now() });
  tellCalls(orgId);
  await note({ orgId, id: driver.id ?? null, name: driver.name ?? bus.name }, bus.branchId, `Sent an SOS from ${bus.name}`, tripId && ['trip', tripId, `Trip ${tripId}`]);
}

contactApi.post('/driver/sos', requireAuth(['driver']), rateLimit({ windowMs: 60_000, limit: 10, keyGenerator: (r) => String(r.user.id) }), async (req, res) => {
  const bus = busForDriver(req.user.id);
  if (!bus || bus.org_id !== req.user.orgId) return answer(res, no(409, 'No vehicle is given to you. Call the office'));
  await raiseSos(req.user.orgId, bus.id, { id: req.user.id, name: req.user.name, phone: req.user.phone ?? snapshot(req.user.orgId).find((b) => b.busId === bus.id)?.trip?.driverPhone });
  answer(res);
});
contactApi.delete('/admin/buses/:id/sos', login, async (req, res) => {
  if (!may(req.user, 'trips')) return res.status(403).json({ error: 'Your role does not allow this' });
  const call = calls.get(idOf(req.params.id));
  if (!call || call.orgId !== req.user.orgId || !inScope(req.user, call.branchId)) return answer(res, no(404, 'There is no such call'));
  calls.delete(call.busId);
  tellCalls(call.orgId);
  const trip = call.tripId != null && activeById(call.tripId);
  if (trip) post(trip, 'sos', null, req.user.name); // the driver learns that somebody knows
  await note(req.user, call.branchId, `Saw the SOS of ${call.driverName || call.busName}`, trip && ['trip', trip.id, `Trip ${trip.id}`]);
  answer(res);
});

// ---------- the list of trips, for the office ----------
const WEEK = 7 * 86_400_000;
/** In one word. A call for help is the first thing to know, whatever else the trip does. */
const stateOf = (b, sos) => (sos ? 'sos' : b.status === 'broken' ? 'stopped' : b.paused ? 'paused' : b.waiting ? 'waiting' : b.link || !b.online ? 'lost' : 'active');
const URGENT = { sos: 2, stopped: 1, lost: 1 };

/**
 * The running trips in the order in which the office looks at them: who needs somebody, who drives, who has not left yet.
 * Each with its two ends, how much is driven and the seconds left. And the last `closed` ones that are over.
 * `week`: only those of the last seven days, and how many trips there are of each state.
 */
contactApi.get('/admin/trips/list', login, async (req, res) => {
  if (!may(req.user, 'view')) return res.status(403).json({ error: 'Your role does not allow this' });
  const d = parse(z.object({ branch: z.coerce.number().int().positive().optional(), closed: z.coerce.number().int().min(0).max(100).default(0), week: z.literal('1').optional() }), req.query, res);
  if (!d) return;
  if (d.branch && !inScope(req.user, d.branch)) return answer(res, no(404, 'No such branch'));
  const now = Date.now(), org = req.user.orgId, helped = new Set(callsOf(org).map((c) => c.tripId));
  const trips = snapshot(org).filter((b) => b.trip && (d.branch ? b.branchId === d.branch : inScope(req.user, b.branchId))).map((b) => {
    const state = stateOf(b, helped.has(b.trip.id)), end = b.trip.arrival ?? b.trip.expectedEnd;
    return { id: b.trip.id, state, urgent: URGENT[state] ?? (b.report ? 1 : 0), startAt: b.trip.startAt, ...howFar(b.busId, now), left: b.waiting || end == null ? null : Math.max(0, Math.round((end - now) / 1000)) };
  }).sort((a, b) => b.urgent - a.urgent || (a.state === 'waiting') - (b.state === 'waiting') || (a.state === 'waiting' ? a.startAt - b.startAt : b.startAt - a.startAt) || a.id - b.id);

  const [scope, ...args] = d.branch ? [' AND d.branch_id = ?', d.branch] : scopeSql(req.user, 'd.branch_id');
  const where = `d.org_id = ? AND d.ended_at IS NOT NULL${d.week ? ' AND d.start_at >= ?' : ''}${scope}`, asked = [org, ...(d.week ? [now - WEEK] : []), ...args];
  const [rows, count] = await Promise.all([
    d.closed ? all(`SELECT d.id, d.bus_id, d.plan, d.direction, d.trip_type, d.start_at, d.ended_at, d.end_reason, u.name AS driver_name, b.name AS bus_name, b.plate, r.name AS route_name
      FROM dispatches d JOIN users u ON u.id = d.driver_id JOIN buses b ON b.id = d.bus_id LEFT JOIN routes r ON r.id = d.route_id
      WHERE ${where} ORDER BY d.start_at DESC, d.id DESC LIMIT ?`, ...asked, d.closed) : [],
    d.week ? get(`SELECT COUNT(*) AS n FROM dispatches d WHERE ${where}`, ...asked) : null,
  ]);
  const closed = rows.map((t) => {
    const plan = parsePlan(t.plan), stops = plan?.stops ?? [];
    return { id: t.id, busId: t.bus_id, busName: t.bus_name, plate: t.plate, driverName: t.driver_name, routeName: t.route_name ?? null, title: plan?.title ?? null, instant: !!plan?.instant, type: t.trip_type, direction: t.direction,
      from: stops[0]?.name ?? null, to: stops.length > 1 ? stops.at(-1).name : null, startAt: t.start_at, endedAt: t.ended_at, endReason: t.end_reason };
  });
  const counts = count && trips.reduce((n, t) => ({ ...n, [t.state]: (n[t.state] ?? 0) + 1 }), { closed: Number(count.n) });
  answer(res, { data: { trips, closed, counts } });
});
