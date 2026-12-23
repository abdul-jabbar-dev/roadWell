// When the buses that come in arrive, against the start of the shift they are for.
const MIN = 60_000;
/** Start of a shift today, in ms. */
export const startOfShift = (shift, now) => { const [h, m] = shift.starts.split(':').map(Number); return new Date(now).setHours(h, m, 0, 0); };

/** When this trip reaches the base: what happened, what the phone says, else the timetable plus the delay so far. */
export function arrival(trip, bus, now) {
  if (trip.endedAt) return trip.endReason === 'arrived' ? { at: trip.endedAt, sure: true } : null; // ended by hand: nobody knows whether it came
  const planned = trip.stops.at(-1)?.at ?? trip.expectedEnd;
  const mine = bus?.trip?.id === trip.id ? bus : null;
  if (mine?.status === 'broken') return null;
  const left = mine && mine.online && !mine.waiting ? mine.etas?.at(-1)?.seconds : null;
  if (left != null) return { at: now + left * 1000, live: true };
  return { at: planned + Math.max(0, mine && !mine.waiting ? (mine.delaySec ?? 0) * 1000 : now - trip.startAt), live: false };
}

/** The shift that a trip is for: the one that starts nearest to its planned arrival, from 90 minutes after to 60 before. */
export function shiftOf(trip, shifts, now) {
  const planned = trip.stops.at(-1)?.at ?? trip.expectedEnd;
  const near = shifts.map((s) => ({ s, gap: startOfShift(s, now) - planned })).filter((x) => x.gap >= -60 * MIN && x.gap <= 90 * MIN).sort((a, b) => Math.abs(a.gap) - Math.abs(b.gap));
  return near[0]?.s ?? null;
}

/** Everyone for this shift, the latest first. `late`: whole minutes after the start; null when nobody knows. */
export function rowsFor(shift, shifts, trips, busOf, now) {
  const start = startOfShift(shift, now);
  return trips.filter((t) => t.direction === 'incoming' && !t.instant && t.type !== 'parcel' && shiftOf(t, shifts, now)?.id === shift.id).map((trip) => {
    const bus = busOf(trip.busId), eta = arrival(trip, bus, now);
    return { trip, bus, eta, late: eta && Math.max(0, Math.ceil((eta.at - start) / MIN)) };
  }).sort((a, b) => (b.late ?? Infinity) - (a.late ?? Infinity) || b.eta?.at - a.eta?.at);
}
