// Which version is newer. No phone code in here, so that it can be tested.
const parts = (v) => String(v).split('.').map(Number);
export function newer(a, b) {
  const x = parts(a), y = parts(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

// When the app comes back to the screen. Android can keep it alive for days, so its start alone is too rare to look for updates.
const ASK_MS = 30 * 60_000, AWAY_MS = 30 * 60_000;
/**
 * 'restart': an update is loaded, and whoever comes back after this long finds the first page anyway. 'ask': it is time to look again.
 * `away`, `asked`: how long ago, in ms. `busy`: a restart would be in the way now.
 */
export const onReturn = ({ away, asked, loaded, busy }) => (loaded && !busy && away >= AWAY_MS ? 'restart' : asked >= ASK_MS ? 'ask' : null);

/**
 * A small update is there: is it shown while it comes in, and does the app start again with it at once? Not in the middle of a trip
 * (`busy`), not after the person put it away (`hidden`), and only once for each: one that this phone cannot run would start over for ever.
 */
export const atOnce = ({ id, tried, busy, hidden = false }) => !busy && !hidden && !(id && id === tried);
/** Has the app gone forward since it last ran on this phone? 1.0.3-9 to 1.0.3-10, or to 1.0.4. Back to an older one is no good news. */
export function isNew(had, now) {
  if (!had) return false;
  const [a, x = 0] = now.split('-'), [b, y = 0] = had.split('-');
  return newer(a, b) || (a === b && Number(x) > Number(y));
}

const HOUR = 3_600_000;
/**
 * May this file go? `picture`: nobody has a form open that long. `update`: only its big parts, the library finds them gone and asks again.
 * `answer`: of the server, for one day or one thing (its name has a number in it) that was not looked at for a week; the others stay for
 * a start without internet. `at`: when it was written, in ms; without it nothing goes.
 */
export function leftOver(kind, { name, size, at }, now = Date.now()) {
  if (!at) return false;
  const age = now - at;
  if (kind === 'picture') return age > HOUR;
  if (kind === 'update') return /\.1$/.test(name) && size > 100_000 && age > HOUR / 6;
  return /^kept-.*\d.*\.json(\.new)?$/.test(name) && age > 7 * 24 * HOUR;
}
