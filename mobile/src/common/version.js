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
