// The contact with a driver from the first position to the end of the trip: is the phone there, does it know where it is,
// and what the office wants to tell the driver. All of it is in memory. Nothing is sent unless something changed.
import express from 'express';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { requireAuth } from './auth.js';
import { may, inScope } from './scope.js';
import { parse, no, answer, idOf } from './transport.js';
import { onRoad, setLink, busForDriver, activeById } from './tracking.js';
import { busUpdate, toOrg, socketsOf } from './realtime.js';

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
  socket.on('driver:seen', (message) => confirm(id, [message]));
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
  const m = { id: ++lastId, trip: trip.id, driverId: trip.driver_id, kind: d.text ? 'text' : 'poke', text: d.text ?? null, by: req.user.name, at: Date.now(), deliveredAt: null, seenAt: null };
  const before = (messages.get(trip.id) ?? []).filter((x) => m.kind === 'text' || x.kind === 'text' || x.seenAt);
  messages.set(trip.id, [...before, m].slice(-KEEP));
  for (const socket of socketsOf(trip.driver_id)) hand(socket, m);
  toOrg(trip.org_id, 'messages', { trip: trip.id });
  res.status(201).json(forOffice(m));
});
