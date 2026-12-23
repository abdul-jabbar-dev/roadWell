// The only place that sends live messages. Each goes to ONE organization, never to everybody:
// do not call io.emit() anywhere else.
import { orgOfBus } from './tracking.js';
import { isScoped, canSee, busesFor, waitingFor, ridersFor, isRider, forRiders } from './scope.js';

let io = null;
export const attach = (server) => { io = server; };
const roomOf = (orgId) => `org:${orgId}`;
const ridersRoom = (orgId) => `org:${orgId}:riders`; // nor are riders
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
  socket.join([isScoped(user) ? scopedRoom(user.orgId) : isRider(user) ? ridersRoom(user.orgId) : roomOf(user.orgId), `user:${user.id}`]);
  socket.emit('buses:snapshot', busesFor(user));
  socket.emit('waiting', waitingFor(user));
  socket.emit('riders', ridersFor(user));
}

export function toOrg(orgId, event, data) {
  if (!io || orgId == null) return;
  io.to(roomOf(orgId)).emit(event, data);
  const some = forRider(event, data);
  if (some) io.to(ridersRoom(orgId)).emit(event, ...some);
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
export const dropOrg = (orgId) => io?.in([roomOf(orgId), scopedRoom(orgId), ridersRoom(orgId)]).disconnectSockets(true);
