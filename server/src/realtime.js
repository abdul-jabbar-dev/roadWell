// The only place that sends live messages. Each goes to ONE organization's room, never to everybody:
// do not call io.emit() anywhere else.
import { orgOfBus } from './tracking.js';

let io = null;
export const attach = (server) => { io = server; };
export const roomOf = (orgId) => `org:${orgId}`;
export const toOrg = (orgId, event, data) => { if (io && orgId != null) io.to(roomOf(orgId)).emit(event, data); };
/** A bus's new state, to the people of the organization it belongs to. */
export const busUpdate = (view) => { if (view) toOrg(orgOfBus(view.busId), 'bus:update', view); };
/** Rights changed: close these connections. The app connects again and gets the new rights. */
export const dropUser = (userId) => io?.in(`user:${userId}`).disconnectSockets(true);
export const dropOrg = (orgId) => io?.in(roomOf(orgId)).disconnectSockets(true);
