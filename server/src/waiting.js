// "I am waiting here": one place per rider, for one trip, kept in memory only and never in the database.
// The place is a stop, or any point of the road between two of them. Everybody sees how many are at a stop. Where on the
// road somebody stands, and who it is, is for the drivers and the office.
import { haversine } from './geo.js';

const KEEP_MS = 30 * 60_000; // after this the rider has surely gone
const SAME_M = 30;           // two people this close stand together
const MET_M = 80, PAST_M = 150; // the bus was this near, and is this far again: it has been there
const waiting = new Map();   // user id -> { userId, orgId, branchId, tripId, stopId, lat, lng, at, n, met }
let listener = () => {}, count = 0;

/** Called with the organization whose places changed, and the riders who were taken off without asking. */
export const onWaiting = (fn) => { listener = fn; };

/** Remove those that match, then tell each organization that lost somebody. */
function drop(match) {
  const orgs = new Map();
  for (const [user, w] of waiting) if (match(w)) { waiting.delete(user); orgs.set(w.orgId, [...(orgs.get(w.orgId) ?? []), user]); }
  for (const [id, users] of orgs) listener(id, users);
}
const prune = (now = Date.now()) => drop((w) => now - w.at > KEEP_MS);
const all = (orgId, sees = () => true) => [...waiting.values()].filter((w) => w.orgId === orgId && Date.now() - w.at <= KEEP_MS && sees(w.branchId));

/** { stopId: how many } in one organization. `sees`: the branches that this person may see. */
export function counts(orgId, sees) {
  const out = {};
  for (const w of all(orgId, sees)) if (w.stopId != null) out[w.stopId] = (out[w.stopId] ?? 0) + 1;
  return out;
}
/** Those who stand together: at one stop, or at one place of the road. */
function groups(orgId, sees) {
  const out = [];
  for (const w of all(orgId, sees)) {
    const g = out.find((x) => x.tripId === w.tripId && x.stopId === w.stopId && (w.stopId != null || haversine(x, w) <= SAME_M));
    if (g) g.people.push(w); else out.push({ ...w, people: [w] });
  }
  return out;
}
/** [{ id, tripId, stopId, lat, lng, n }]: stopId is null between the stops. */
export const spots = (orgId, sees) => groups(orgId, sees).map(({ n, tripId, stopId, lat, lng, people }) => ({ id: n, tripId, stopId, lat, lng, n: people.length }));
/** Who stands there, by the id from above: [{ userId, since }], the one who waits longest first. */
export const peopleAt = (orgId, spot, sees) => (groups(orgId, sees).find((g) => g.people.some((p) => p.n === spot))?.people ?? [])
  .toSorted((a, b) => a.at - b.at).map((w) => ({ userId: w.userId, since: w.at }));

/** `place`: { orgId, branchId, tripId, stopId or null, lat, lng }. Null: not waiting any more. */
export function setWaiting(userId, place) {
  const old = waiting.get(userId);
  if (!place) {
    if (!old) return;
    waiting.delete(userId);
    return listener(old.orgId, []);
  }
  waiting.set(userId, { branchId: null, tripId: null, stopId: null, ...place, userId, met: false, at: Date.now(), n: ++count });
  listener(place.orgId, []);
}
export const placeOf = (userId) => { prune(); return waiting.get(userId) ?? null; };
/** What the rider's own page asks for. */
export const waitingOf = (userId) => { const w = placeOf(userId); return { stopId: w?.stopId ?? null, tripId: w?.tripId ?? null, spot: w && w.stopId == null ? { lat: w.lat, lng: w.lng } : null }; };

/** A bus has come to this stop: everyone who was waiting there is served. A number below zero is a stop of that trip only. */
export const served = (stopId, tripId) => drop((w) => w.stopId === stopId && (stopId > 0 || w.tripId === tripId));
/** The same between the stops: the bus of that trip was there and has driven on. */
export const passed = (tripId, at) => drop((w) => {
  if (w.stopId != null || w.tripId !== tripId) return false;
  const far = haversine(w, at);
  if (far <= MET_M) w.met = true;
  return w.met && far > PAST_M;
});
/** The trip is over. `another`: gives the id of the next trip that comes to a stop, or null. Who has none does not wait any longer. */
export function tripOver(tripId, another) {
  drop((w) => {
    if (w.tripId !== tripId) return false;
    const next = w.stopId != null ? another(w.stopId, w.orgId) : null;
    if (next != null) w.tripId = next;
    return next == null;
  });
}

setInterval(() => prune(), 60_000).unref();
