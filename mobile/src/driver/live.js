// What the driver's screens show beside the common things: my trip, my parcels, and a word from the office.
// The positions of this phone go another way (drive.js).
import { useMemo } from 'react';
import { extend, liveNow, reloadMe, setLive, useGet, useLive } from '../common/live.js';
import { signedIn } from '../common/api.js';
import { readJson, writeJson } from '../common/disk.js';
import { linesOf } from '../common/line.js';
import { got } from './alerts.js';

export * from '../common/live.js';

const MINE = 'mine.json';
setLive({ mine: null, cargo: 0 }); // cargo: counts up when my parcels changed
let written = null;
function pickMine() {
  const { me, buses, linked, mine: old } = liveNow(), mine = buses.get(me?.bus?.id) ?? null;
  if (!mine && !linked) return; // not told yet: the last one stays
  setLive({ mine });
  if (old?.trip && !mine?.trip) reloadMe().catch(() => {}); // a trip that is over can be gone on with
  const sign = `${mine?.busId}:${mine?.trip?.id}:${mine?.trip?.rev}`;
  if (sign !== written) { written = sign; writeJson(MINE, mine); }
}
extend({
  me: pickMine,
  remember() { written = null; setLive({ mine: signedIn() ? readJson(MINE) : null }); },
  connect(s) {
    s.on('parcels', () => setLive({ cargo: liveNow().cargo + 1 }));
    s.on('driver:message', (m, ack) => { ack?.(); got([m]); });
  },
});

export function useLines() {
  const routes = useGet('/routes'), board = useGet('/board', { on: useLive((s) => s.mine?.trip?.id) });
  return useMemo(() => ({ routes: routes.data, board: board.data, ...linesOf(routes.data, board.data?.trips) }), [routes.data, board.data]);
}
