import { useEffect, useState } from 'react';
import { api } from './api.js';
import { useLiveBuses } from './useLiveBuses.jsx';
import { usePlace } from './place.jsx';
import { isLost } from './TripCard.jsx';

const MINUTE = 60_000;

/**
 * The trips in the order of the server, with how far each one is: { trips, closed, counts, placeOf(bus) }. Asked again when a trip
 * begins, ends or changes its state, and every minute while the page is looked at. `closed`: how many that are over. `week`: with counts.
 */
export function useTripList(closed, week, onError) {
  const { list, board } = useLiveBuses(), { id } = usePlace();
  const [got, setGot] = useState({ trips: [], closed: [], counts: null });
  const [again, setAgain] = useState(0);
  const now = list.filter((b) => b.trip).map((b) => [b.trip.id, b.sos, b.status, b.waiting, b.paused, isLost(b), !!b.report, b.passed?.length].join(':')).join();
  useEffect(() => {
    if (!board) return undefined; // it comes again when a trip starts or ends
    let current = true;
    api(`/admin/trips/list?closed=${closed}${week ? '&week=1' : ''}${id === 'all' ? '' : `&branch=${id}`}`).then((x) => current && setGot(x)).catch((e) => current && onError(e.message));
    return () => { current = false; };
  }, [board, id, closed, week, now, again]);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) setAgain((n) => n + 1); }, MINUTE); return () => clearInterval(t); }, []);
  const at = new Map(got.trips.map((t, i) => [t.id, i]));
  return { ...got, placeOf: (b) => at.get(b.trip.id) ?? got.trips.length, of: (b) => got.trips[at.get(b.trip.id)] };
}
