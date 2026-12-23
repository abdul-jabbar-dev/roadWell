// The seats of a vehicle: their names, and how many of them can be used.

/** Rows of four from the front, A to D. One left over makes a back row of five. */
export function seatLabels(n) {
  const rows = Math.ceil(n / 4), five = n > 4 && n % 4 === 1;
  return Array.from({ length: n }, (_, i) => (five && i === n - 1 ? `${rows - 1}E` : `${Math.floor(i / 4) + 1}${'ABCD'[i % 4]}`));
}
/** The seats out of service (buses.seats_out), as far as a vehicle with this many seats has them. */
export function seatsOut(text, capacity) {
  if (!text) return [];
  const labels = new Set(seatLabels(capacity));
  return JSON.parse(text).filter((s) => labels.has(s));
}
/** Seats on offer: what the trip started with, or fewer when some broke since. null: not counted. */
export const offeredSeats = (d, plan, outText) => (d.seats == null ? null : Math.min(d.seats, plan?.capacity ? plan.capacity - seatsOut(outText, plan.capacity).length : d.seats));
/** Seats that can still be given away. */
export const freeSeats = (offered, load, walkOn) => (offered == null ? null : Math.max(0, offered - load.boarded - load.reserved - walkOn));
