// The GPS only reports when the position changes, so a parked bus goes silent and the server
// would mark it offline after 60s. While a trip is running we re-send the last position.

export const HEARTBEAT_MS = 10_000;
const MAX_SILENCE_MS = 5 * 60_000;

/**
 * Should the last known position still be sent?
 *
 * TODO(you): this is your policy call.
 *  - Longer: a bus waiting at a stop stays "online", but a frozen GPS looks live for longer.
 *  - Shorter: students see "Offline" sooner, including for buses that are only parked.
 *
 * @param {number} silenceMs time since the GPS last reported a position
 * @returns {boolean}
 */
export function shouldResend(silenceMs) {
  return silenceMs < MAX_SILENCE_MS;
}
