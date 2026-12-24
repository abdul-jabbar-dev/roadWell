// The only place that sends live messages. Each goes to ONE organization, never to everybody:
// do not call io.emit() anywhere else.
import { deflateRawSync } from 'node:zlib';
import { orgOfBus } from './tracking.js';
import { forgetAnswers } from './answers.js';
import { may, isScoped, canSee, busesFor, waitingFor, spotsFor, ridersFor, isRider } from './scope.js';
import { seesView, shutFor } from './sight.js';

let io = null;
export const attach = (server) => { io = server; };
const roomOf = (orgId) => `org:${orgId}`;
const ridersRoom = (user, view) => `org:${user.orgId}:riders:${shutFor(user)}${view ? `|${view.key}` : ''}`; // nor are riders: those who see the same are together, see sight.js
const driversRoom = (orgId) => `org:${orgId}:drivers`; // nor are drivers
const scopedRoom = (orgId) => `org:${orgId}:scoped`; // people of some branches only: they are never in the room above

/** What a person of some branches gets instead of `data`: [data], or null for nothing. A new event is not sent until it is added here. */
function forBranches(user, event, data) {
  if (['config:changed', 'parcels', 'messages'].includes(event)) return [data];
  if (event === 'buses:snapshot') return [data.filter((b) => canSee(user, b.branchId))];
  if (event === 'bus:update') return canSee(user, data.branchId) ? [data] : null;
  if (event === 'waiting') return [waitingFor(user)];
  if (event === 'spots') return isRider(user) ? null : [spotsFor(user)];
  if (event === 'riders') return [ridersFor(user)];
  return null;
}

// A rider looks at one route, or at the few that pass their stop, and hears only of the vehicles there: the app says what it
// shows, { routes: [ids], trips: [ids] }, and says it again when that changes. An older page does not, and hears of all.
const MOST_VIEWED = 60;
function viewOf(v) {
  if (!v || typeof v !== 'object') return null;
  const ids = (list) => [...new Set(Array.isArray(list) ? list.slice(0, MOST_VIEWED).filter((n) => Number.isSafeInteger(n) && n > 0) : [])].sort((a, b) => a - b);
  const routes = ids(v.routes), trips = ids(v.trips);
  return { routes: new Set(routes), trips: new Set(trips), key: `${routes}/${trips}` };
}
const inView = (view, b) => !view || view.routes.has(b.routeId) || view.trips.has(b.trip?.id);
const busesIn = (user, view) => busesFor(user).filter((b) => inView(view, b));

/** The same for the riders of one room: { user, view, had: the vehicles they were told of }. */
function forRider(who, event, data) {
  const { user, view } = who;
  if (event === 'buses:snapshot') { const some = data.filter((b) => seesView(user, b) && inView(view, b)); who.had = new Set(some.map((b) => b.busId)); return [some]; }
  if (event === 'bus:update') {
    if (!seesView(user, data)) return null;
    if (inView(view, data)) { who.had.add(data.busId); return [data]; }
    return who.had.delete(data.busId) ? [data] : null; // it has left what they look at: told once, or it would stand there for good
  }
  return ['config:changed', 'waiting'].includes(event) ? [data] : null;
}

// Every movement of every vehicle as its own message is vehicles x viewers messages: 300 vehicles and 100 viewers are
// 15,000 a second, each zipped on its own, and one core is not enough. A page that asks for it (`batch`) is in the room
// with a "+" instead, and gets the vehicles that moved together, twice a second, each with its newest state.
const BATCH_MS = 500;
const together = (room) => `${room}+`;
// The WebSocket library zips every message, also the smallest, for each connection on its own, and keeps 250 KB for each: most
// of the work of the server. So the page of a rider or the office that can unzip by itself (`z`) does not get that. It is in the
// room with a "*", where what goes to many is zipped once, and all get the same bytes. A driver's page has its own zipping:
// what it hears most, its own vehicle, is then smallest, and drivers are few and have the worst internet.
const asBytes = (room) => `${room}*`;
const each = (room) => [room, together(room), asBytes(room)];
const has = (room) => io.sockets.adapter.rooms.has(room);
/** `news`: [event, data] ... */
const zip = (...news) => deflateRawSync(JSON.stringify(news), { level: 6 });
/** To the pages of a room. */
function toPages(room, event, data) {
  if (has(together(room))) io.to(together(room)).emit(event, data);
  if (has(asBytes(room))) io.to(asBytes(room)).emit('zip', zip([event, data]));
}
/** To one page. */
const toPage = (socket, event, ...data) => (socket.data.zips ? socket.emit('zip', zip([event, ...data])) : socket.emit(event, ...data));
const queued = new Map(); // room, or the id of one connection -> { buses: bus id -> { view, since, due }, pace, next: when movements are told again, at, timer }
/** `pace`: movements of all vehicles go together, this long after the last time. Without it, it is news and goes at the next half second. */
function queue(target, view, pace = 0) {
  if (!queued.has(target)) queued.set(target, { buses: new Map(), pace: 0, next: 0, at: Infinity });
  const q = queued.get(target), now = Date.now(), soon = Math.min(now + BATCH_MS, q.at);
  q.pace = Math.max(q.pace, pace);
  const due = Math.min(pace ? Math.max(soon, q.next) : soon, q.buses.get(view.busId)?.due ?? Infinity);
  q.buses.set(view.busId, { view, since: now, due });
  if (due < q.at) arm(target, q, due);
}
function arm(target, q, at) {
  clearTimeout(q.timer);
  q.at = at;
  q.timer = setTimeout(() => {
    const now = Date.now(), list = [], one = io.sockets.sockets.get(target);
    let later = Infinity;
    for (const [id, { view, since, due }] of q.buses) {
      if (due > now + 20) { later = Math.min(later, due); continue; }
      list.push(view.ageMs == null ? view : { ...view, ageMs: view.ageMs + now - since });
      q.buses.delete(id);
    }
    if (now + 20 >= q.next) q.next = now + q.pace;
    q.at = Infinity;
    if (q.buses.size) arm(target, q, later); else if (!q.pace) queued.delete(target);
    if (one) toPage(one, 'bus:updates', list); else toPages(target, 'bus:updates', list);
  }, Math.max(0, at - Date.now()));
}
/** A snapshot has all that was still waiting to be told. */
const forget = (target) => { clearTimeout(queued.get(target)?.timer); queued.delete(target); };
/** To everybody of a room, each as their page wants it. A movement goes through move() below. */
function send(room, event, data) {
  if (event === 'buses:snapshot') forget(room);
  io.to(room).emit(event, data);
  toPages(room, event, data);
}

// The rooms of the riders of an organization, each with one of its riders: what this one sees, the others there see too.
const riderRooms = new Map(); // organization -> room -> { user, view, had }
function seat(socket) {
  const { user, view } = socket.data, room = ridersRoom(user, view);
  if (!riderRooms.has(user.orgId)) riderRooms.set(user.orgId, new Map());
  if (!riderRooms.get(user.orgId).has(room)) riderRooms.get(user.orgId).set(room, { user, view, had: new Set(busesIn(user, view).map((b) => b.busId)) });
  return room;
}
function roomsOfRiders(orgId) {
  const rooms = riderRooms.get(orgId) ?? new Map();
  for (const room of rooms.keys()) if (!each(room).some(has)) rooms.delete(room);
  return [...rooms];
}
/** The office changed who sees what: every rider goes to the room for that. The caller tells them the news then. */
export function reseat(orgId) {
  if (!io) return;
  const here = roomsOfRiders(orgId).flatMap(([room]) => each(room).flatMap((r) => inRooms([r]).map((socket) => [socket, r, r.slice(room.length)])));
  riderRooms.delete(orgId);
  for (const [socket, old, how] of here) {
    const now = seat(socket) + how;
    if (now !== old) { socket.leave(old); socket.join(now); }
  }
}

/** One rider goes to the room for what they see now, and gets what is there. */
function moveTo(socket) {
  const old = [...socket.rooms].find((r) => r.startsWith(`org:${socket.data.user.orgId}:riders:`)), now = seat(socket) + (socket.data.zips ? '*' : socket.data.batch ? '+' : '');
  if (old === now) return;
  if (old) socket.leave(old);
  socket.join(now);
  toPage(socket, 'buses:snapshot', busesIn(socket.data.user, socket.data.view), true); // true: other vehicles than before, and those that are missing have not ended
}
/** What one rider may see has changed, and nothing for anybody else. */
export function reseatUser(userId) {
  opened.set(userId, (opened.get(userId) ?? 0) + 1);
  for (const s of socketsOf(userId)) if (isRider(s.data.user)) { moveTo(s); toPage(s, 'config:changed', versionFor(s.data.user)); }
}
const VIEW_MS = 300; // somebody who taps through the routes: the last one counts
/** The page shows something else now. */
export function lookAt(socket, view) {
  if (!isRider(socket.data.user)) return;
  socket.data.view = viewOf(view);
  if (socket.data.looking) return;
  const wait = Math.max(0, (socket.data.lookedAt ?? 0) + VIEW_MS - Date.now());
  socket.data.looking = setTimeout(() => { socket.data.looking = null; socket.data.lookedAt = Date.now(); if (socket.connected) moveTo(socket); }, wait);
}

/** A new connection: it hears its own organization, or its own branches, and nothing else. */
export function welcome(socket) {
  const user = socket.data.user, view = socket.data.view = isRider(user) ? viewOf(socket.handshake.auth?.view) : null;
  const room = isScoped(user) ? scopedRoom(user.orgId) : isRider(user) ? seat(socket) : user.role === 'driver' ? driversRoom(user.orgId) : roomOf(user.orgId);
  const batch = socket.data.batch = !!socket.handshake.auth?.batch, zips = socket.data.zips = batch && socket.handshake.query.z === '1';
  socket.join([zips ? asBytes(room) : batch ? together(room) : room, `user:${user.id}`]);
  // With how long ago that was: a page that began loading after it has nothing to load again.
  socket.emit('config:now', versionFor(user), Date.now() - (changedAt.get(user.orgId) ?? BOOT));
  const first = () => [['buses:snapshot', busesIn(user, view)], ['waiting', waitingFor(user)], ...(isRider(user) ? [] : [['spots', spotsFor(user)], ['riders', ridersFor(user)]])];
  if (!zips) return first().forEach((news) => socket.emit(...news));
  if (isScoped(user)) return socket.emit('zip', zip(...first()));
  // After a restart hundreds come in a moment. Everybody in this room sees the same, so it is made once for those of the same 50 ms.
  if (arriving.has(room)) return arriving.get(room).push(socket);
  const here = [socket];
  arriving.set(room, here);
  setTimeout(() => {
    arriving.delete(room);
    const bytes = zip(...first());
    for (const s of here) s.emit('zip', bytes);
  }, 50);
}
const arriving = new Map(); // room -> connections that wait for their first news

// A vehicle that only drove a little further is not news for everybody. With 100 vehicles, every driver hearing every
// movement of all the others is 100 x 100 messages; so they get it now and then, and anything else at once.
const RIDERS_MS = 2500, DRIVERS_MS = 9500; // a page takes a vehicle for lost after 60 s
const TOGETHER_MS = 4000; // the same for riders who are told of all vehicles together
const told = new Map(); // `room bus` -> { state, at }: `at` for those who are told one by one
const stateOf = (b) => JSON.stringify([b.name, b.driverId, b.routeId, b.waiting, b.online, b.paused, b.link?.kind, b.status, b.report?.kind, b.offRoute, b.passed.length, b.trip && [b.trip.id, b.trip.rev, b.trip.seats, b.trip.load]]);
function move(room, view, state, every, pace = every, except = []) {
  const key = `${room} ${view.busId}`, last = told.get(key), now = Date.now(), news = last?.state !== state;
  if (has(together(room)) || has(asBytes(room))) queue(room, view, news ? 0 : pace);
  const one = has(room) && (news || now - last.at >= every); // the phone app
  if (one) io.to(room).except(except).emit('bus:update', view);
  if (told.size > 10_000) told.clear(); // vehicles of instant trips come and go
  if (news || one) told.set(key, { state, at: one ? now : last?.at ?? 0 });
}

// What a page loads over HTTP has changed: it says so with a number, so that a page whose connection broke for a moment
// knows if it missed anything, and does not load it all again on a road with bad internet.
const LOADED = new Set(['config:changed', 'parcels', 'messages']);
const BOOT = Date.now(), changes = new Map(), changedAt = new Map(); // organization -> how many, and when the last
const versionOf = (orgId) => `${BOOT}-${changes.get(orgId) ?? 0}`;
const opened = new Map(); // rider -> how many routes they opened with a link: what they load is new, also on a phone that was not connected then
const versionFor = (user) => versionOf(user.orgId) + (opened.has(user.id) ? `.${opened.get(user.id)}` : '');

export function toOrg(orgId, event, data) {
  if (!io || orgId == null) return;
  if (LOADED.has(event)) {
    changes.set(orgId, (changes.get(orgId) ?? 0) + 1);
    changedAt.set(orgId, Date.now());
  }
  if (event === 'config:changed') { data = versionOf(orgId); forgetAnswers(); }
  const moved = event === 'bus:update', riders = roomsOfRiders(orgId).flatMap(([room, who]) => { const some = forRider(who, event, data); return some ? [[room, ...some]] : []; });
  if (moved) {
    const state = stateOf(data), own = `user:${data.driverId}`;
    move(roomOf(orgId), data, state, 0);
    move(driversRoom(orgId), data, state, DRIVERS_MS, DRIVERS_MS, [own]);
    if (data.driverId != null) for (const s of socketsOf(data.driverId)) toPage(s, event, data); // one's own vehicle is never held back
    for (const [room] of riders) move(room, data, state, RIDERS_MS, TOGETHER_MS);
  } else {
    send(roomOf(orgId), event, data);
    send(driversRoom(orgId), event, data);
    for (const [room, some] of riders) send(room, event, some);
  }
  for (const id of each(scopedRoom(orgId)).flatMap((r) => [...(io.sockets.adapter.rooms.get(r) ?? [])])) {
    const socket = io.sockets.sockets.get(id);
    const out = socket && forBranches(socket.data.user, event, data);
    if (!out) continue;
    if (moved && socket.data.batch) queue(id, ...out);
    else {
      if (event === 'buses:snapshot') forget(id);
      toPage(socket, event, ...out);
    }
  }
}
const inRooms = (rooms) => rooms.flatMap((r) => [...(io.sockets.adapter.rooms.get(r) ?? [])]).map((id) => io.sockets.sockets.get(id)).filter(Boolean);
/** A list that only the office may hear: never a driver or a rider. A person of some branches gets those of the list. */
export function toOffice(orgId, event, list) {
  if (!io) return;
  io.to(each(roomOf(orgId))).emit(event, list);
  for (const socket of inRooms(each(scopedRoom(orgId)))) {
    const user = socket.data.user;
    if (may(user, 'view')) socket.emit(event, list.filter((x) => canSee(user, x.branchId)));
  }
}
/** A bus's new state, to the people of the organization it belongs to. */
export const busUpdate = (view) => { if (view) toOrg(orgOfBus(view.busId), 'bus:update', view); };
/** The open connections of one person. */
export const socketsOf = (userId) => [...(io?.sockets.adapter.rooms.get(`user:${userId}`) ?? [])].map((id) => io.sockets.sockets.get(id)).filter(Boolean);
/** To every open page of one person. */
export const toUser = (userId, event, data) => { for (const s of socketsOf(userId)) toPage(s, event, data); };
/** Rights changed: close these connections. The app connects again and gets the new rights. */
export const dropUser = (userId) => io?.in(`user:${userId}`).disconnectSockets(true);
export const dropOrg = (orgId) => io?.in([roomOf(orgId), driversRoom(orgId), scopedRoom(orgId), ...(riderRooms.get(orgId)?.keys() ?? [])].flatMap(each)).disconnectSockets(true);
