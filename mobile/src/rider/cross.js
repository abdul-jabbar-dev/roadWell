// The last bit on foot, two ways. "Straight": the distance as it is, for somebody who crosses the road right there; worked out on
// the phone. "Real": along streets, footbridges and crossings; asked for only when the rider presses for it, never by itself.
import { api } from '../common/api.js';
import { metres } from '../common/line.js';
import { getPrefs, setPref } from '../common/prefs.js';
import { createStore } from '../common/store.js';
import { wayLeft } from './pick.js';
import { troubleOf } from './words.js';

const REFUSED = { 400: 'wayFar', 429: 'waySoon', 503: 'wayNone' };
/** `way`: { from, to, path, meters, seconds, at }, the last one that was asked for. */
const store = createStore({ way: null, busy: false, error: '' });
export const useCross = store.use;
export const wayNow = () => (getPrefs().cross === 'real' ? store.get().way : null);

export const straight = () => { setPref({ cross: 'straight' }); store.set({ error: '' }); };
export async function real(from, to) {
  setPref({ cross: 'real' });
  const point = ({ lat, lng }) => ({ lat, lng }), { way, busy } = store.get();
  if (busy || (way && wayLeft(way, from, to) && metres(way.from, from) < 30)) return;
  store.set({ busy: true, error: '' });
  try { store.set({ way: { ...(await api('/walk', { method: 'POST', body: { from: point(from), to: point(to) } })), from: point(from), to: point(to), at: Date.now() } }); } catch (e) { store.set({ error: REFUSED[e.status] ?? troubleOf(e) }); }
  store.set({ busy: false });
}
export const forgetWay = () => store.set({ way: null, busy: false, error: '' });
