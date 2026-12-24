// "I am waiting here" and who is on which bus. Live only: kept in memory, never in the database.
//
// Nobody has to press a button to be on a bus. A phone that is beside a running bus sends its place every few seconds:
//   - both drive the same way together:  on the bus after 30 seconds. Somebody who stays at the stop cannot do that.
//   - both stand still beside each other: on the bus after a minute, but not sure yet. If the bus then leaves without them,
//     it is taken back at once and they wait again as before.
//   - two buses beside each other: nothing is decided until one of them is clearly the closer one.
// One bad reading changes nothing, and a rough one does not count. "I am on this bus" by hand is always possible.
// A phone may send its place WITHOUT saying "I am waiting" (`wants: false`): nobody sees that person until they are on a bus.
import { haversine } from './geo.js';
import { setWaiting, waitingAt } from './waiting.js';

const RANGE_M = 30, KEEP_M = 15;       // as far as a bus is long, and both places are a little wrong; who is in range may be a bit further
const ROUGH_M = 60;                    // a place that is worse than this says nothing about one bus
const DRIVEN_M = 80;                   // both went this far together: that is not somebody beside the road
const MOVING_MS = 30_000, STILL_MS = 60_000;
const READINGS = 4, GAP_MS = 20_000;   // so many places in that time, and no longer pause between them
const LEAVE_M = 100, LEAVE_MS = 30_000; // so far from the bus for so long: got off
const QUIET_MS = 3 * 60_000;           // no place for this long: the phone is off or the app closed
const OLD_MS = 10_000;                 // a bus that was last heard of this long ago is somewhere else by now
const RIDE_QUIET_MS = 60 * 60_000;     // on a bus the phone is often in a pocket: that is no reason to be off it
const TOO_FAR_M = 700;                 // "I am on this bus" from here cannot be true
const UNDO_MS = 3 * 60_000;            // off the bus this soon after the seat list was ticked: they never rode with it
export const MISSED_MS = 5 * 60_000;   // after "I am not on this bus", that bus does not count this person for this long

const riders = new Map(); // user id -> record
let listener = () => {};

/** Called with the organization whose summary changed. */
export const onRiders = (fn) => { listener = fn; };

const ID = /^[A-Za-z0-9-]{4,20}$/;
/** What a rider chooses to show: a name and an ID such as 2630CSE50466. Shown to everyone. */
function cleanProfile(raw = {}, fallbackName = '') {
  const memberId = typeof raw.memberId === 'string' && ID.test(raw.memberId.trim()) ? raw.memberId.trim().toUpperCase() : null;
  const name = String(raw.name ?? fallbackName).trim().slice(0, 60) || fallbackName;
  const avatarUrl = typeof raw.avatarUrl === 'string' && /^https:\/\/\S{3,300}$/.test(raw.avatarUrl) ? raw.avatarUrl : null;
  const phone = typeof raw.phone === 'string' && /^\+?[\d -]{6,20}$/.test(raw.phone) ? raw.phone : null; // for the driver and the admin only
  return { name, memberId, priority: raw.priority === true, avatarUrl, phone };
}

/** A bus a person could be on: running a trip and sending its position. */
const rideable = (b) => b && b.online && b.trip && b.lat != null && b.lng != null;

/** The last place of a bus is some seconds old, and it has driven on since. */
const slack = (b, now) => Math.min(100, Math.min(b.speed ?? 0, 30) * Math.min(Math.max(0, now - (b.ts ?? now)) / 1000, 6));
const place = ({ lat, lng }) => ({ lat, lng });

/** Beside this bus right now, as far as two places can say. */
const isBeside = (fix, b, now) => rideable(b) && now - (b.ts ?? now) <= OLD_MS && !(fix.accuracy > ROUGH_M)
  && haversine(fix, b) <= RANGE_M + KEEP_M + Math.min((fix.accuracy ?? 0) / 2, 15) + slack(b, now);

/** Which bus this person is on by now, or null. Remembers in `r.beside` how long each bus has been beside them. */
function boarding(r, fix, buses, now) {
  if (fix.accuracy > ROUGH_M) return null;
  const range = RANGE_M + Math.min((fix.accuracy ?? 0) / 2, 15), all = r.beside ??= new Map();
  for (const b of buses.filter(rideable)) {
    let c = all.get(b.busId);
    if (c && now - c.at > GAP_MS) { all.delete(b.busId); c = null; }
    if (r.missed && now < r.missed.until && b.busId === r.missed.busId) continue; // they said they are not on it
    const dist = haversine(fix, b);
    if (dist > range + slack(b, now) + (c ? KEEP_M : 0)) { if (c && ++c.out > 1) all.delete(b.busId); continue; }
    if (!c) all.set(b.busId, c = { since: now, n: 0, sum: 0, me: place(fix), it: place(b) });
    Object.assign(c, { bus: b, at: now, n: c.n + 1, sum: c.sum + dist, out: 0 });
  }
  const close = [...all.values()].filter((c) => c.at === now).sort((a, b) => a.sum / a.n - b.sum / b.n), [best, other] = close;
  if (!best || best.n < READINGS || (other && best.sum / best.n > 0.6 * (other.sum / other.n))) return null;
  const driven = Math.min(haversine(best.me, fix), haversine(best.it, best.bus)) >= DRIVEN_M, ms = now - best.since;
  return (driven && ms >= MOVING_MS) || ms >= STILL_MS ? { bus: best.bus, sure: driven } : null;
}
/** `sure`: it is certain, so there is nothing to take back. `had`: what they were doing before. */
function board(r, bus, sure, now, fix) {
  const stopId = waitingAt(r.id);
  Object.assign(r, { state: 'onboard', busId: bus.busId, tripId: bus.trip.id, sure, had: { wants: r.wants, stopId }, from: place(bus), me: fix && place(fix), proven: !!fix && isBeside(fix, bus, now), beside: null, far: null, since: now, wants: false });
  setWaiting(r.id, null); // served: not waiting at any stop any more
}
/** Off the bus so soon after the tick: the seat list has to be told. */
const takeBack = (r, now) => {
  if (r.told?.tripId !== r.tripId || !r.told.mark || now - r.told.at > UNDO_MS) return;
  r.undo = r.told; r.told = null;
};
const off = (r, now, wants = false) => Object.assign(r, { state: 'waiting', busId: null, tripId: null, beside: null, far: null, since: now, wants });

function riding(r, fix, buses, now) {
  const bus = buses.find((b) => b.busId === r.busId);
  if (bus?.trip?.id !== r.tripId) return off(r, now); // the trip is over
  if (!rideable(bus) || now - (bus.ts ?? now) > OLD_MS || fix.accuracy > ROUGH_M) return r; // no signal of one of the two says nothing
  const gone = haversine(fix, bus) > LEAVE_M + slack(bus, now), drove = haversine(r.from, bus) >= DRIVEN_M;
  if (!gone) {
    r.far = null;
    if (drove && r.me && haversine(r.me, fix) >= DRIVEN_M) r.sure = true; // both went: somebody who stays at the stop is still near while the bus pulls out
    if (isBeside(fix, bus, now)) r.proven = true;
    return r;
  }
  r.far ??= { since: now, n: 0 };
  r.far.n++;
  if (!r.sure && drove && r.far.n > 1) { // it left without them: as if nothing had been said
    const { wants, stopId } = r.had;
    off(r, now, wants);
    if (stopId != null) setWaiting(r.id, stopId, r.orgId);
    return r;
  }
  if (now - r.far.since < LEAVE_MS) return r;
  takeBack(r, now);
  return off(r, now);
}

function recordOf(user, now) {
  let r = riders.get(user.id);
  if (!r) {
    r = { id: user.id, orgId: user.orgId, branchId: user.branchId ?? null, ...cleanProfile(user.profile, user.name), email: user.email ?? null, state: 'waiting', wants: user.wants !== false, busId: null, since: now, beside: null, far: null };
    riders.set(user.id, r);
  } else {
    Object.assign(r, cleanProfile(user.profile, r.name));
    if (user.email) r.email = user.email;
    if (r.state === 'waiting') r.wants = user.wants !== false; // the phone says; once on a bus it is no longer waiting
  }
  r.at = now;
  return r;
}
const answer = (r, buses) => ({ state: r.state, busId: r.busId, tripId: r.tripId ?? null, busName: r.busId != null ? buses.find((b) => b.busId === r.busId)?.name ?? null : null, sure: r.state === 'onboard' && r.sure });

/**
 * The rider sent a position. `buses` are the current bus views.
 * Returns { state: 'waiting' | 'onboard', busId, tripId, busName, sure }.
 */
export function update(user, fix, buses, now = Date.now()) {
  const old = riders.get(user.id), wasState = old?.state, wasWants = old?.wants, r = recordOf(user, now);
  r.lat = fix.lat; r.lng = fix.lng;
  if (r.state === 'onboard') riding(r, fix, buses, now);
  else { const on = boarding(r, fix, buses, now); if (on) board(r, on.bus, on.sure, now, fix); }
  if (r.state !== wasState || (r.state === 'waiting' && r.wants !== wasWants)) listener(r.orgId);
  return answer(r, buses);
}

/** "I am on this bus", by hand. `fix` may be missing: a phone without a location can say it too. Null: it cannot be true. */
export function boardByHand(user, busId, fix, buses, now = Date.now()) {
  const bus = buses.find((b) => b.busId === busId);
  if (!bus?.trip || bus.waiting) return null;
  if (fix && rideable(bus) && !(fix.accuracy > ROUGH_M * 5) && haversine(fix, bus) > TOO_FAR_M + slack(bus, now)) return null;
  const r = recordOf(user, now);
  if (fix) { r.lat = fix.lat; r.lng = fix.lng; }
  r.missed = null;
  board(r, bus, true, now, fix);
  listener(r.orgId);
  return answer(r, buses);
}

/** "I am not on this bus", or got off it. Take them off, and do not count them on that bus again for a while. */
export function missed(userId, now = Date.now()) {
  const r = riders.get(userId);
  if (!r || r.state !== 'onboard') return false;
  r.missed = { busId: r.busId, until: now + MISSED_MS };
  takeBack(r, now);
  off(r, now);
  listener(r.orgId);
  return true;
}

/** Certainly on this trip: sure of it, and their place was beside the bus. Only then is a seat ticked: a tick that is missing costs the driver one tap, a wrong one leaves somebody behind. */
export const provenOn = (userId, tripId) => { const r = riders.get(userId); return r?.state === 'onboard' && r.sure && r.proven && r.tripId === tripId; };
/**
 * Brings the seat list up to what is known of this person. `seats`: tick(tripId, userId) gives back a mark or null, untick(tripId, userId, mark).
 * A trip is ticked once: what the driver changes after that stays.
 */
export async function tellSeats(userId, seats, now = Date.now()) {
  const r = riders.get(userId);
  if (!r) return;
  if (r.undo) {
    const u = r.undo;
    r.undo = null;
    await seats.untick(u.tripId, userId, u.mark).catch((e) => { r.undo = u; throw e; }); // the next place tries again
  }
  if (!provenOn(userId, r.tripId) || r.told?.tripId === r.tripId) return;
  const told = r.told = { tripId: r.tripId, at: now, mark: null };
  await seats.tick(told.tripId, userId).then((mark) => { told.mark = mark; }, (e) => { if (r.told === told) r.told = null; throw e; });
}

export function remove(userId) {
  const r = riders.get(userId);
  if (riders.delete(userId)) listener(r.orgId);
}

export const mine = (userId) => riders.get(userId) ?? null;

/** Drop people who went quiet and people whose bus is no longer running. `buses`: of every organization. Returns whether anything changed. */
export function prune(buses, now = Date.now()) {
  const orgs = new Set();
  for (const [id, r] of riders) {
    const on = r.state === 'onboard', busGone = on && buses.find((b) => b.busId === r.busId)?.trip?.id !== r.tripId;
    if (now - r.at > (on && r.sure ? RIDE_QUIET_MS : QUIET_MS) || busGone) { riders.delete(id); orgs.add(r.orgId); }
  }
  for (const id of orgs) listener(id);
  return orgs.size > 0;
}

const byPriority = (a, b) => Number(b.priority) - Number(a.priority) || a.since - b.since; // priority first, then who came first
const publicOf = (r) => ({ name: r.name, memberId: r.memberId, priority: r.priority });

/** Public: what every rider and driver may see. Counts, plus the name and ID people chose to show. */
/** `sees`: which of them this person may see; see scope.js. */
export function summary(orgId, sees = () => true) {
  const own = [...riders.values()].filter((r) => r.orgId === orgId && sees(r));
  const waiting = own.filter((r) => r.state === 'waiting' && r.wants).sort(byPriority);
  const onboard = {};
  for (const r of own.filter((x) => x.state === 'onboard').sort(byPriority)) (onboard[r.busId] ??= []).push(publicOf(r));
  return {
    waiting: { count: waiting.length, priority: waiting.filter((r) => r.priority).length, people: waiting.map(publicOf) },
    onboard: Object.fromEntries(Object.entries(onboard).map(([busId, people]) => [busId, { count: people.length, priority: people.filter((p) => p.priority).length, people }])),
  };
}

/** For drivers and admins only: the same list with e-mail and where each person stands. */
export function detail(orgId, sees = () => true) {
  const out = (r) => ({ ...publicOf(r), email: r.email, phone: r.phone ?? null, avatarUrl: r.avatarUrl ?? null, state: r.state, busId: r.busId, lat: r.lat ?? null, lng: r.lng ?? null, ageSec: Math.round((Date.now() - r.at) / 1000) });
  return [...riders.values()].filter((r) => r.orgId === orgId && sees(r) && (r.state === 'onboard' || r.wants)).sort(byPriority).map(out);
}

/** Test helper. */
export const _reset = () => riders.clear();
