// What the trip pages share: the running trips of the chosen place, the name of their way, and their state as a pill.
import { memo, useMemo } from 'react';
import '../words/trips.js';
import { Pill, Row, useWords } from '../../common/ui.jsx';
import { useGet, useLive } from '../live.js';
import { tripState } from './trips.sums.js';

/** The running trips of the chosen place, with their vehicle: the live map knows them, the server's board names their route. */
export function useRunning(place) {
  const buses = useLive((s) => s.buses), board = useGet('/board');
  const lines = useMemo(() => new Map((board.data?.trips ?? []).map((x) => [x.id, x])), [board.data]);
  const list = useMemo(() => [...buses.values()].filter((b) => b.trip && place.inPlace(b.branchId)).sort((a, b) => a.trip.startAt - b.trip.startAt), [buses, place.id, place.company]); // eslint-disable-line
  return { list, lines, board };
}
/** The name of the way of a running trip. */
export const lineName = (t, b, line) => line?.routeName ?? b.trip.title ?? (b.trip.instant ? t.trInstant : t.noFixed);

/** How many wait for each running trip: { trip id: n }, from the places where riders wait (the live map's spots). */
export function useWaitingFor() {
  const spots = useLive((s) => s.spots);
  return useMemo(() => { const out = {}; for (const x of spots ?? []) if (x.tripId != null) out[x.tripId] = (out[x.tripId] ?? 0) + (x.n ?? 0); return out; }, [spots]);
}

/** The state of a running trip as a pill. */
export function TripPill({ bus }) {
  const t = useWords(), [key, tone, min] = tripState(bus);
  const word = key === 'late' ? t.delay(bus.delaySec) : `${t[key]}${min ? `, ${t.span(min * 60_000)}` : ''}`;
  return <Pill tone={tone}>{word}</Pill>;
}

/** One running trip in the list. */
export const RunningRow = memo(function RunningRow({ b, line, ahead, first, onPress }) {
  const t = useWords(), next = b.waiting ? line?.stops?.[0]?.name : b.etas?.[0]?.name;
  const load = [b.trip.seats && `${t.n(b.trip.seats.free)}/${t.n(b.trip.seats.offered)} ${t.trSeatsFree}`, b.trip.load && `${t.n(b.trip.load.parcels)} ${t.trParcelsWord}`].filter(Boolean).join(', ');
  const sub = [`${t.at(b.trip.startAt)}, ${b.name}`, b.trip.driverName, next && `${t.trNext}: ${next}`, load, ahead > 0 && `${t.n(ahead)} ${t.waitingHere}`, line?.custom && t.special].filter(Boolean).join(' · ');
  return <Row first={first} icon={b.trip.instant ? 'fast-forward' : b.trip.load && !b.trip.seats ? 'package-variant-closed' : 'bus-side'} title={lineName(t, b, line)} sub={sub} right={<TripPill bus={b} />} onPress={onPress} />;
});
