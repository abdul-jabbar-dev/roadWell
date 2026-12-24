// What the office hears beside the vehicles (common/live.js): help calls, costs that drivers wrote down, messages of trips,
// parcels that changed, where riders wait. Only while the app is open, like the rest.
import { extend, liveNow, setLive, useGet as useGetAlways } from '../common/live.js';
import { useRef } from 'react';
import { useSeen } from './nav.jsx';

export * from '../common/live.js';
const KEPT = 30;
const EMPTY = { sos: [], costs: [], talk: {}, cargo: {}, spots: [], riders: null, branches: null }; // branches: place.js
setLive(EMPTY);
let costNo = 0;
extend({
  remember() { setLive(EMPTY); },
  connect(s) {
    s.on('sos', (list) => setLive({ sos: Array.isArray(list) ? list : [] })); // every open call for help, each time
    s.on('cost', (list) => Array.isArray(list) && setLive({ costs: [...list.map((c) => ({ ...c, key: ++costNo })).reverse(), ...liveNow().costs].slice(0, KEPT) }));
    s.on('messages', (m) => m?.trip != null && setLive({ talk: { ...liveNow().talk, [m.trip]: (liveNow().talk[m.trip] ?? 0) + 1 } }));
    s.on('parcels', (m) => Array.isArray(m?.trips) && setLive({ cargo: { ...liveNow().cargo, ...Object.fromEntries(m.trips.map((id) => [id, (liveNow().cargo[id] ?? 0) + 1])) } }));
    s.on('spots', (spots) => setLive({ spots: Array.isArray(spots) ? spots : [] }));
    s.on('riders', (riders) => setLive({ riders }));
  },
});

/**
 * An answer of the server, as in common/live.js, but asked again every `every` ms only while its page is on the screen:
 * a page under another one, or in a tab that is not open, costs neither data nor battery. When it comes back it asks once.
 */
export function useGet(path, { every, ...rest } = {}) {
  const seen = useSeen(), back = useRef({ seen, n: 0 });
  if (seen !== back.current.seen) back.current = { seen, n: back.current.n + (seen ? 1 : 0) }; // counts only coming back
  return useGetAlways(path, { ...rest, every, paused: !seen, on: `${rest.on ?? ''}|${back.current.n}` });
}
