// What the office hears beside the vehicles (common/live.js): help calls, costs that drivers wrote down, messages of trips,
// parcels that changed, where riders wait. Only while the app is open, like the rest.
import { extend, liveNow, setLive } from '../common/live.js';

export * from '../common/live.js';
const KEPT = 30;
const EMPTY = { sos: [], costs: [], talk: {}, cargo: {}, spots: [], riders: null };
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
