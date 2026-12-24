// Counting seats and sorting people and parcels. No phone code in here, so that it can be tested.
/** On board by their own phones, whom the driver has not counted: they take a seat too. */
export const byPhone = (m) => Math.max(0, (m.phones ?? 0) - m.walkOn - m.seats.filter((s) => s.state === 'boarded' && !s.booking?.name).length);
export const counted = (m, more) => {
  const x = { ...m, ...more }, n = (state) => x.seats.filter((s) => s.state === state).length, boarded = n('boarded'), reserved = n('reserved');
  return { ...x, boarded, reserved, free: Math.max(0, m.offered - boarded - reserved - x.walkOn - byPhone(x)) };
};
export const seated = (seat, taken) => (m) => counted(m, {
  walkOn: taken && !m.free && m.walkOn ? m.walkOn - 1 : m.walkOn,
  seats: m.seats.map((s) => (s.seat !== seat ? s : taken ? { seat, state: 'boarded', booking: { id: null, seat, name: '', state: 'boarded' } } : { seat, state: 'free' })),
});
export const marked = (b, state) => (m) => {
  if (state !== 'absent' && m.seats.some((s) => s.seat === b.seat && s.booking && s.booking.id !== b.id)) return m; // the seat has gone to somebody: the server finds another one
  const now = { ...b, state }, absent = (m.absent ?? []).filter((x) => x.id !== b.id);
  return counted(m, { absent: state === 'absent' ? [...absent, now] : absent, seats: m.seats.map((s) => (s.seat !== b.seat ? s : state === 'absent' ? { seat: s.seat, state: 'free' } : { seat: s.seat, state, booking: now })) });
};
/** The booked riders of each stop, in the order of the trip. Names of stops that the trip does not have (any more) come last. */
export function byStop(bookings, stops) {
  const names = [...new Set([...stops.map((s) => s.name), ...bookings.map((b) => b.stop ?? '')])];
  return names.map((name) => ({ name, people: bookings.filter((b) => (b.stop ?? '') === name) })).filter((g) => g.people.length);
}

export const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
export function sortParcels(all, stops) {
  const place = (p) => { const i = stops.findIndex((s) => same(s.name, p.dropoff)); return i < 0 ? stops.length : i; };
  const left = all.filter((p) => p.status === 'on_trip').sort((a, b) => place(a) - place(b) || a.id - b.id), failed = all.filter((p) => p.status === 'failed');
  const trips = new Set([...left, ...failed].map((p) => p.tripId)); // the count goes on after the trip, until its last parcel is gone
  return { left, failed, done: all.filter((p) => p.status === 'delivered' && (p.now || trips.has(p.tripId))).length, cash: all.reduce((sum, p) => sum + (p.status === 'delivered' ? p.cashTaken ?? 0 : 0), 0) };
}
