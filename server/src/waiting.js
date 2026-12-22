// "I am waiting at this stop": one per student, kept in memory only and never in the database.
// Drivers and the admin see how many are at each stop, not who.
const KEEP_MS = 30 * 60_000; // after this the student has surely gone
const waiting = new Map();   // user id -> { orgId, stopId, at }
let listener = () => {};

/** Called with the organization whose counts changed. */
export const onWaiting = (fn) => { listener = fn; };

/** Remove those that match, then tell each organization that lost somebody. */
function drop(match) {
  const orgs = new Set();
  for (const [user, w] of waiting) if (match(w)) { waiting.delete(user); orgs.add(w.orgId); }
  for (const id of orgs) listener(id);
}
const prune = (now = Date.now()) => drop((w) => now - w.at > KEEP_MS);

/** { stopId: how many } in one organization */
export function counts(orgId) {
  const out = {};
  for (const w of waiting.values()) if (w.orgId === orgId && Date.now() - w.at <= KEEP_MS) out[w.stopId] = (out[w.stopId] ?? 0) + 1;
  return out;
}

/** `stopId` null: not waiting any more. */
export function setWaiting(userId, stopId, orgId) {
  const old = waiting.get(userId);
  if (stopId == null) {
    if (!old) return;
    waiting.delete(userId);
    return listener(old.orgId);
  }
  waiting.set(userId, { orgId, stopId, at: Date.now() });
  listener(orgId);
}

export const waitingAt = (userId) => { prune(); return waiting.get(userId)?.stopId ?? null; };

/** A bus has come to this stop: everyone who was waiting there is served. */
export const served = (stopId) => drop((w) => w.stopId === stopId);

setInterval(() => prune(), 60_000).unref();
