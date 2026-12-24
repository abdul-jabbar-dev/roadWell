// The only place that sends live messages. Each goes to ONE organization, never to everybody:
// do not call io.emit() anywhere else.
import { orgOfBus } from './tracking.js';
import { forgetAnswers } from './answers.js';
import { may, isScoped, canSee, busesFor, waitingFor, ridersFor, isRider, forRiders } from './scope.js';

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

// Every movement of every vehicle as its own message is vehicles x viewers messages: 300 vehicles and 100 viewers are
// 15,000 a second, each zipped on its own, and one core is not enough. A page that asks for it (`batch`) is in the room
// with a "+" instead, and gets the vehicles that moved together, twice a second, each with its newest state.
const BATCH_MS = 500;
const together = (room) => `${room}+`;
const both = (room) => [room, together(room)];
const queued = new Map(); // room, or the id of one connection -> bus id -> state
let flushing;
function queue(target, view) {
  if (!queued.has(target)) queued.set(target, new Map());
  queued.get(target).set(view.busId, view);
  flushing ??= setTimeout(() => {
    flushing = undefined;
    for (const [to, buses] of queued) io?.to(to).emit('bus:updates', [...buses.values()]);
    queued.clear();
  }, BATCH_MS);
}
/** To everybody of a room, each as their page wants it. A snapshot has all that was still waiting to be told. */
function send(room, event, data, except = []) {
  if (event !== 'bus:update') {
    if (event === 'buses:snapshot') queued.delete(together(room));
    return io.to(both(room)).except(except).emit(event, data);
  }
  io.to(room).except(except).emit(event, data);
  if (io.sockets.adapter.rooms.has(together(room))) queue(together(room), data);
}

/** A new connection: it hears its own organization, or its own branches, and nothing else. */
export function welcome(socket) {
  const user = socket.data.user;
  const room = isScoped(user) ? scopedRoom(user.orgId) : isRider(user) ? ridersRoom(user.orgId) : user.role === 'driver' ? driversRoom(user.orgId) : roomOf(user.orgId);
  socket.data.batch = !!socket.handshake.auth?.batch;
  socket.join([socket.data.batch ? together(room) : room, `user:${user.id}`]);
  // With how long ago that was: a page that began loading after it has nothing to load again.
  socket.emit('config:now', versionOf(user.orgId), Date.now() - (changedAt.get(user.orgId) ?? BOOT));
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
const BOOT = Date.now(), changes = new Map(), changedAt = new Map(); // organization -> how many, and when the last
const versionOf = (orgId) => `${BOOT}-${changes.get(orgId) ?? 0}`;

export function toOrg(orgId, event, data) {
  if (!io || orgId == null) return;
  if (LOADED.has(event)) {
    changes.set(orgId, (changes.get(orgId) ?? 0) + 1);
    changedAt.set(orgId, Date.now());
  }
  if (event === 'config:changed') { data = versionOf(orgId); forgetAnswers(); }
  send(roomOf(orgId), event, data);
  const moved = event === 'bus:update', drivers = driversRoom(orgId), own = `user:${data?.driverId}`;
  if (!moved || isNews(drivers, data, DRIVERS_MS)) send(drivers, event, data, moved ? [own] : []);
  if (moved && data.driverId != null) io.to(own).emit(event, data); // one's own vehicle is never held back
  const some = forRider(event, data);
  if (some && (!moved || isNews(ridersRoom(orgId), data, RIDERS_MS))) send(ridersRoom(orgId), event, ...some);
  for (const id of both(scopedRoom(orgId)).flatMap((r) => [...(io.sockets.adapter.rooms.get(r) ?? [])])) {
    const socket = io.sockets.sockets.get(id);
    const out = socket && forBranches(socket.data.user, event, data);
    if (!out) continue;
    if (moved && socket.data.batch) queue(id, ...out);
    else {
      if (event === 'buses:snapshot') queued.delete(id);
      socket.emit(event, ...out);
    }
  }
}
const inRooms = (rooms) => rooms.flatMap((r) => [...(io.sockets.adapter.rooms.get(r) ?? [])]).map((id) => io.sockets.sockets.get(id)).filter(Boolean);
/** A list that only the office may hear: never a driver or a rider. A person of some branches gets those of the list. */
export function toOffice(orgId, event, list) {
  if (!io) return;
  io.to(both(roomOf(orgId))).emit(event, list);
  for (const socket of inRooms(both(scopedRoom(orgId)))) {
    const user = socket.data.user;
    if (may(user, 'view')) socket.emit(event, list.filter((x) => canSee(user, x.branchId)));
  }
}
/** A bus's new state, to the people of the organization it belongs to. */
export const busUpdate = (view) => { if (view) toOrg(orgOfBus(view.busId), 'bus:update', view); };
/** The open connections of one person. */
export const socketsOf = (userId) => [...(io?.sockets.adapter.rooms.get(`user:${userId}`) ?? [])].map((id) => io.sockets.sockets.get(id)).filter(Boolean);
/** Rights changed: close these connections. The app connects again and gets the new rights. */
export const dropUser = (userId) => io?.in(`user:${userId}`).disconnectSockets(true);
export const dropOrg = (orgId) => io?.in([roomOf(orgId), driversRoom(orgId), scopedRoom(orgId), ridersRoom(orgId)].flatMap(both)).disconnectSockets(true);
