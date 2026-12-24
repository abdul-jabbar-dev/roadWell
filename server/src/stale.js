// When is a trip that nobody ended really over? Checked before it is ended, so that a trip that is only late goes on.
const MIN = 60_000, HOUR = 60 * MIN;
export const STOOD_MS = 45 * MIN; // standing still this long, past its time, with the phone still sending: left on at the depot

/**
 * `t`: { begun, over, silent, stood } in ms (see silentTrips in tracking.js). `waited`: the next planned run needs its bus
 * or driver. Returns why it is over ('idle', 'silent', 'parked') or null: it is only late, and goes on.
 *  - never began: two hours past its time, or half an hour when the next run waits;
 *  - nothing heard for an hour: two hours past its time (a phone without internet may still be driving), or one when the next run waits;
 *  - the phone still sends but the vehicle has stood in one place for 45 minutes: one hour past its time.
 */
export function overWhy({ begun, over, silent, stood }, waited = false) {
  if (!begun) return over > (waited ? HOUR / 2 : 2 * HOUR) ? 'idle' : null;
  if (silent > HOUR) return over > (waited ? HOUR : 2 * HOUR) ? 'silent' : null;
  if (stood > STOOD_MS && silent < 10 * MIN) return over > HOUR ? 'parked' : null;
  return null;
}
