// The last bit on foot, two ways. "Straight": the distance as it is, for somebody who crosses the road right there; worked out on
// the phone. "Real": along streets, footbridges and crossings; asked for only when the rider presses for it, never by itself.
import { useEffect, useState } from 'react';
import { api } from '../common/api.js';
import { metres } from '../common/line.js';
import { getPrefs, setPref } from '../common/prefs.js';
import { createStore } from '../common/store.js';
import { wayLeft } from './pick.js';
import { makeWalks, walkKey } from './walks.js';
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
export const forgetWay = () => { store.set({ way: null, busy: false, error: '' }); walks.clear(); };

// The minutes to a tapped place, see walks.js. Asked by the tap itself: it is only shown, never kept.
const walks = makeWalks({ ask: (from, to) => api('/walk', { method: 'POST', body: { from: { lat: from.lat, lng: from.lng }, to: { lat: to.lat, lng: to.lng } } }) });
/** When a trip ends or the day changes, the times are worked out again. */
export const forgetWalks = () => walks.clear();
/** { minutes, real }, or null while it is asked. */
export function useWalk(from, to) {
  const key = from && to ? walkKey(from, to) : null, [got, setGot] = useState(() => key && walks.get(from, to));
  useEffect(() => {
    if (!key) return undefined;
    let mine = true;
    setGot(walks.get(from, to));
    walks.time(from, to).then((x) => mine && setGot(x));
    return () => { mine = false; };
  }, [key]); // eslint-disable-line
  return key ? got : null;
}
