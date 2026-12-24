// The parcels of this driver: `left` still to hand over, also after the trip, in the order of its stops.
import { useCallback, useMemo, useState } from 'react';
import { liveNow, useGet, useLive } from './live.js';
import { sortParcels } from './sums.js';

export function useParcels(stops, tripId) {
  const cargo = useLive((s) => s.cargo), { data, reload } = useGet('/driver/parcels', { on: `${cargo}:${tripId}` });
  const [now, setNow] = useState({}); // id -> what was done here, shown until the server's next list
  const list = useMemo(() => sortParcels((data ?? []).map((p) => { const x = now[p.id]; return x ? { ...p, now: true, ...(x.of === data && x.change) } : p; }), stops), [data, now, stops]);
  // The server tells everybody that the parcel changed, and then the list is asked for; without a connection we ask now.
  const settle = useCallback((id, change) => { setNow((n) => ({ ...n, [id]: { of: data, change } })); if (!liveNow().linked) reload(); }, [data, reload]);
  return { ...list, settle, reload };
}

/** The numbers while goods are counted. They start as they should be, so that nothing has to be written when all is right. */
export function useCount(items, step) {
  const want = (i) => (step === 'received' ? i.loaded ?? i.qty : i.qty);
  const [n, setN] = useState(() => Object.fromEntries(items.map((i) => [i.id, String(i.loaded ?? i.qty)])));
  const number = (i) => (n[i.id] === '' ? NaN : Number(n[i.id])), ready = items.every((i) => Number.isFinite(number(i)));
  return { n, want, ready, off: ready && items.some((i) => number(i) !== want(i)), set: (id, value) => setN((all) => ({ ...all, [id]: value })), list: () => items.map((i) => ({ id: i.id, n: number(i) })) };
}
