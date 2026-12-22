/** Spare time (s) below which it is "go now" rather than "go later". */
const SPARE_S = 120;

/**
 * Should the student set off? `eta`: seconds until the bus is at their stop. `walk`: minutes they need to get there.
 * Returns { tone, text, go } where go means "tell them now".
 */
export function advice(eta, walk) {
  const spare = eta - walk * 60;
  if (spare > SPARE_S) return { tone: 'ok', text: `Leave in ${Math.round((spare - SPARE_S / 2) / 60)} min`, go: false };
  if (spare >= -30) return { tone: 'wait', text: 'Leave now', go: true };
  return eta <= 60
    ? { tone: 'bad', text: walk ? 'It is at the stop now' : 'Arriving now', go: walk === 0 }
    : { tone: 'bad', text: 'Run! You may miss it', go: true };
}

/** When to remind someone who has left the app: a minute before they must set off. Null when it is too late to help. */
export function remindAt(eta, walk, now = Date.now()) {
  const at = now + (eta - walk * 60 - 60) * 1000;
  return at > now + 10_000 ? at : null;
}
