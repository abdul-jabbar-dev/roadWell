// One vehicle on its way: in the list which one, where to, when it is at my stop, and is there room. Chosen or opened: everything else.
import { memo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Btn, Card, Hint, Icon, Pill, T, useWords } from '../common/ui.jsx';
import { useColors } from '../common/look.js';
import { ServerPicture } from '../common/photo.jsx';
import { Call, Dot, Stops } from '../common/trips.jsx';
import { useGet, usual } from '../common/live.js';
import { goTo } from './live.js';
import { useWaiting } from './waiting.js';
import MySeat from './MySeat.jsx';

export const until = (t, seconds) => (seconds < 60 ? t.arriving : t.span(seconds * 1000));
export const REPORT = { jam: 'jam', late: 'runsLate', accident: 'accident' };
/** What to say of it: [word, tone]. */
export function going(t, b) {
  if (b.status === 'broken') return [t.broken, 'warn'];
  if (b.waiting) return [t.stWait, 'plan'];
  if (b.paused) return [t.paused, 'warn'];
  if (!usual(b)) return [t.stQuiet, 'warn'];
  if (b.offRoute) return [t.offRoute, 'warn'];
  return [t.delay(b.delaySec) ?? t.stLive, b.delaySec > 120 ? 'warn' : 'ok'];
}
/** Which one, where to, how it goes, and is there room. `right`: beside its name; `more`: beside its route. */
export function BusHead({ b, line, star, right, more }) {
  const t = useWords(), c = useColors(), { trip } = b, stops = line?.stops ?? [], [state, tone] = going(t, b);
  const seats = trip.seats, room = ['empty', 'seats', 'full'].includes(b.status) ? b.status : null, next = b.waiting ? null : b.etas?.[0];
  const done = b.waiting || !b.etas?.length || stops.length < 2 ? 0 : Math.min(1, (stops.length - b.etas.length) / (stops.length - 1));
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><T size={18} w={800} numberOfLines={1} style={{ flex: 1 }}>{b.name}</T>{right}</View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Dot color={line?.color} /><T w={600} style={{ flex: 1 }}>{line?.name ?? trip.title ?? t.noFixed}</T>{more}</View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        <Pill tone={tone}>{state}</Pill>{star && <Pill>{t.star}</Pill>}{b.report && t[REPORT[b.report.kind]] ? <Pill tone="warn">{t[REPORT[b.report.kind]]}</Pill> : null}
        {seats ? <Pill tone={seats.free > 0 ? 'done' : 'warn'}>{seats.free > 0 ? `${t.free}: ${t.n(seats.free)}` : t.full}</Pill> : room ? <Pill tone={room === 'full' ? 'warn' : 'done'}>{t[room]}</Pill> : null}
      </View>
      {next && <Hint numberOfLines={1}>{t.next}: {next.name}</Hint>}
      {done > 0 && <View accessibilityElementsHidden style={{ height: 5, borderRadius: 3, backgroundColor: c.soft, overflow: 'hidden' }}><View style={{ height: 5, width: `${Math.round(done * 100)}%`, backgroundColor: c.muted }} /></View>}
    </View>
  );
}
/** `onPick`: a press chooses it, and the page is about it then; without it, a press opens the card. */
export default memo(function BusCard({ b, line, ids, stopId, star, onPick }) {
  const t = useWords(), [open, setOpen] = useState(false), { trip } = b, aboard = useWaiting((s) => s.ride?.tripId === trip.id), eta = b.eta && <T size={20} w={800}>{until(t, b.eta.seconds)}</T>;
  return (
    <Card>
      <Pressable accessibilityRole="button" accessibilityState={onPick ? undefined : { expanded: open }} onPress={() => (onPick ? onPick(trip.id) : setOpen(!open))}>
        <BusHead b={b} line={line} star={star} right={<>{eta}{!onPick && <Icon name={open ? 'chevron-up' : 'chevron-down'} c="muted" />}</>} more={onPick && <T w={600} c="accent">{t.pickBus}</T>} />
      </Pressable>
      {trip.seats?.booking && <MySeat trip={trip} stops={line?.stops ?? []} stopId={stopId} aboard={aboard} only={!!onPick} />}
      {open && <BusMore b={b} line={line} ids={ids} />}
    </Card>
  );
});
/** Everything else of it: the vehicle, the times, every stop, and the driver. */
export function BusMore({ b, line, ids }) {
  const t = useWords(), { trip } = b, end = b.online && trip.arrival ? trip.arrival : trip.expectedEnd, way = trip.instant || trip.title ? null : trip.direction === 'incoming' ? t.toBase : trip.direction === 'outgoing' ? t.fromBase : null, photo = useGet('/files?kind=bus').data?.find((f) => f.ownerId === b.busId);
  const facts = [[null, b.plate], [null, way], [null, trip.type === 'charter' ? t.whole : null], [null, trip.type === 'mixed' ? t.hasParcels : null], [t.free, trip.seats && `${t.n(trip.seats.free)} / ${t.n(trip.seats.offered)}`], [Date.now() < trip.startAt ? t.leaves : t.started, t.at(trip.startAt)], [t.arrives, end && t.at(end)]].filter(([, v]) => v);
  return (
    <>
      {photo && <ServerPicture path={`/files/${photo.id}`} style={{ height: 150, borderRadius: 10 }} accessibilityLabel={b.name} />}
      {line?.custom && <T w={600}>{t.special}{line.note ? `: ${line.note}` : ''}</T>}
      <View style={{ gap: 2 }}>{facts.map(([k, v]) => <T key={v}>{k ? <T c="muted">{k}: </T> : null}{v}</T>)}</View>
      <Stops list={line?.stops ?? []} bus={b} mine={ids} />
      <Call name={trip.driverName} phone={trip.driverPhone} />
      {!trip.driverPhone && trip.driverName ? <Hint>{t.driver}: {trip.driverName}</Hint> : null}
      {b.lat != null && <Btn small kind="plain" icon="map-outline" label={t.showMap} onPress={() => goTo('map', { focus: { trip: trip.id, bus: b.busId } })} />}
    </>
  );
}
