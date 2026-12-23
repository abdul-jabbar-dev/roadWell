// The only place that sends live messages. Each goes to ONE organization, never to everybody:
// do not call io.emit() anywhere else.
import { orgOfBus } from './tracking.js';
import { isScoped, canSee, busesFor, waitingFor, ridersFor, isRider, forRiders } from './scope.js';

let io = null;
export const attach = (server) => { io = server; };
const roomOf = (orgId) => `org:${orgId}`;
const ridersRoom = (orgId) => `org:${orgId}:riders`; // nor are riders
const driversRoom = (orgId) => `org:${orgId}:drivers`; // nor are drivers
const scopedRoom = (orgId) => `org:${orgId}:scoped`; // people of some branches only: they are never in the room above

/** What a person of some branches gets instead of `data`: [data], or null for nothing. A new event is not sent until it is added here. */
function forBranches(user, event, data) {
  if (['config:changed', 'parcels', 'messages'].includes(event)) return [data];
  if (event === 'buses:snapshot') return [data.filter((b) => canSee(user, b.branchId))];
  if (event === 'bus:update') return canSee(user, data.branchId) ? [data] : null;
  if (event === 'waiting') return [waitingFor(user)];
  if (event === 'riders') return [ridersFor(user)];
  return null;
}

/** The same for riders. */
function forRider(event, data) {
  if (event === 'buses:snapshot') return [data.filter((b) => forRiders(b.trip?.type))];
  if (event === 'bus:update') return forRiders(data.trip?.type) ? [data] : null;
  return ['config:changed', 'waiting', 'riders'].includes(event) ? [data] : null;
}

/** A new connection: it hears its own organization, or its own branches, and nothing else. */
export function welcome(socket) {
  const user = socket.data.user;
  socket.join([isScoped(user) ? scopedRoom(user.orgId) : isRider(user) ? ridersRoom(user.orgId) : user.role === 'driver' ? driversRoom(user.orgId) : roomOf(user.orgId), `user:${user.id}`]);
  socket.emit('config:now', versionOf(user.orgId));
  socket.emit('buses:snapshot', busesFor(user));
  socket.emit('waiting', waitingFor(user));
  socket.emit('riders', ridersFor(user));
}

// A vehicle that only drove a little further is not news for everybody. With 100 vehicles, every driver hearing every
// movement of all the others is 100 x 100 messages; so they get it now and then, and anything else at once.
const RIDERS_MS = 2500, DRIVERS_MS = 9500; // a page takes a vehicle for lost after 60 s
const told = new Map(); // `room bus` -> { state, at }
const stateOf = (b) => JSON.stringify([b.name, b.driverId, b.routeId, b.waiting, b.online, b.paused, b.link?.kind, b.status, b.report?.kind, b.offRoute, b.passed.length, b.trip && [b.trip.id, b.trip.rev, b.trip.seats, b.trip.load]]);
function isNews(room, view, every) {
  const key = `${room} ${view.busId}`, last = told.get(key), state = stateOf(view), now = Date.now();
  if (last?.state === state && now - last.at < every) return false;
  told.set(key, { state, at: now });
  return true;
}

// What a page loads over HTTP has changed: it says so with a number, so that a page whose connection broke for a moment
// knows if it missed anything, and does not load it all again on a road with bad internet.
const LOADED = new Set(['config:changed', 'parcels', 'messages']);
const BOOT = Date.now(), changes = new Map(); // organization -> how many
const versionOf = (orgId) => `${BOOT}-${changes.get(orgId) ?? 0}`;

export function toOrg(orgId, event, data) {
  if (!io || orgId == null) return;
  if (LOADED.has(event)) changes.set(orgId, (changes.get(orgId) ?? 0) + 1);
  if (event === 'config:changed') data = versionOf(orgId);
  io.to(roomOf(orgId)).emit(event, data);
  const moved = event === 'bus:update', drivers = driversRoom(orgId), own = `user:${data?.driverId}`;
  if (!moved || isNews(drivers, data, DRIVERS_MS)) io.to(drivers).except(moved ? own : []).emit(event, data);
  if (moved && data.driverId != null) io.to(own).emit(event, data);
  const some = forRider(event, data);
  if (some && (!moved || isNews(ridersRoom(orgId), data, RIDERS_MS))) io.to(ridersRoom(orgId)).emit(event, ...some);
  for (const id of io.sockets.adapter.rooms.get(scopedRoom(orgId)) ?? []) {
    const socket = io.sockets.sockets.get(id);
    const out = socket && forBranches(socket.data.user, event, data);
    if (out) socket.emit(event, ...out);
  }
}
/** A bus's new state, to the people of the organization it belongs to. */
export const busUpdate = (view) => { if (view) toOrg(orgOfBus(view.busId), 'bus:update', view); };
/** The open connections of one person. */
export const socketsOf = (userId) => [...(io?.sockets.adapter.rooms.get(`user:${userId}`) ?? [])].map((id) => io.sockets.sockets.get(id)).filter(Boolean);
/** Rights changed: close these connections. The app connects again and gets the new rights. */
export const dropUser = (userId) => io?.in(`user:${userId}`).disconnectSockets(true);
export const dropOrg = (orgId) => io?.in([roomOf(orgId), driversRoom(orgId), scopedRoom(orgId), ridersRoom(orgId)]).disconnectSockets(true);
