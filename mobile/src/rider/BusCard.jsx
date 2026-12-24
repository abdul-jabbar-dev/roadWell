// One vehicle on its way. Closed: which one, where to, when it is at my stop, and is there room. Open: everything else.
import { memo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Btn, Card, Hint, Icon, Pill, T, Trouble, useWords } from '../common/ui.jsx';
import { useColors } from '../common/look.js';
import { ServerPicture } from '../common/photo.jsx';
import { Call, Dot, Stops } from '../common/trips.jsx';
import { useGet, usual } from '../common/live.js';
import { goTo } from './live.js';
import { board, useWaiting } from './waiting.js';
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
export default memo(function BusCard({ b, line, ids, stopId, star }) {
  const t = useWords(), c = useColors(), [open, setOpen] = useState(false), { trip } = b, stops = line?.stops ?? [], [state, tone] = going(t, b);
  const seats = trip.seats, room = ['empty', 'seats', 'full'].includes(b.status) ? b.status : null, next = b.waiting ? null : b.etas?.[0], end = b.online && trip.arrival ? trip.arrival : trip.expectedEnd;
  const done = b.waiting || !b.etas?.length || stops.length < 2 ? 0 : Math.min(1, (stops.length - b.etas.length) / (stops.length - 1));
  const way = trip.instant || trip.title ? t.noFixed : trip.direction === 'incoming' ? t.toBase : trip.direction === 'outgoing' ? t.fromBase : null;
  return (
    <Card>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><T size={18} w={800} numberOfLines={1} style={{ flex: 1 }}>{b.name}</T>{b.eta && <T size={20} w={800}>{until(t, b.eta.seconds)}</T>}<Icon name={open ? 'chevron-up' : 'chevron-down'} c="muted" /></View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Dot color={line?.color} /><T w={600} style={{ flex: 1 }}>{line?.name ?? trip.title ?? t.noFixed}</T></View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          <Pill tone={tone}>{state}</Pill>{star && <Pill>{t.star}</Pill>}{b.report && t[REPORT[b.report.kind]] ? <Pill tone="warn">{t[REPORT[b.report.kind]]}</Pill> : null}
          {seats ? <Pill tone={seats.free > 0 ? 'done' : 'warn'}>{seats.free > 0 ? `${t.free}: ${t.n(seats.free)}` : t.full}</Pill> : room ? <Pill tone={room === 'full' ? 'warn' : 'done'}>{t[room]}</Pill> : null}
        </View>
        {next && <Hint numberOfLines={1}>{t.next}: {next.name}</Hint>}
        {done > 0 && <View accessibilityElementsHidden style={{ height: 5, borderRadius: 3, backgroundColor: c.soft, overflow: 'hidden' }}><View style={{ height: 5, width: `${Math.round(done * 100)}%`, backgroundColor: c.muted }} /></View>}
      </Pressable>
      {seats?.booking && <MySeat trip={trip} stops={stops} stopId={stopId} />}
      {open && <Open b={b} line={line} way={way} end={end} stops={stops} ids={ids} />}
    </Card>
  );
});
function Open({ b, line, way, end, stops, ids }) {
  const t = useWords(), { trip } = b, { ride, busy, error } = useWaiting(), photo = useGet('/files?kind=bus').data?.find((f) => f.ownerId === b.busId);
  const facts = [[null, b.plate], [null, way], [null, trip.type === 'charter' ? t.whole : null], [null, trip.type === 'mixed' ? t.hasParcels : null], [t.free, trip.seats && `${t.n(trip.seats.free)} / ${t.n(trip.seats.offered)}`], [Date.now() < trip.startAt ? t.leaves : t.started, t.at(trip.startAt)], [t.arrives, end && t.at(end)]].filter(([, v]) => v);
  return (
    <>
      {photo && <ServerPicture path={`/files/${photo.id}`} style={{ height: 150, borderRadius: 10 }} accessibilityLabel={b.name} />}
      {line?.custom && <T w={600}>{t.special}{line.note ? `: ${line.note}` : ''}</T>}
      <View style={{ gap: 2 }}>{facts.map(([k, v]) => <T key={v}>{k ? <T c="muted">{k}: </T> : null}{v}</T>)}</View>
      <Stops list={stops} passed={b.passed} mine={ids} />
      <Call name={trip.driverName} phone={trip.driverPhone} />
      {!trip.driverPhone && trip.driverName ? <Hint>{t.driver}: {trip.driverName}</Hint> : null}
      {!b.waiting && ride?.busId !== b.busId && <Btn small kind="plain" icon="check" busy={busy} label={t.gotOnThis} onPress={() => board(b)} />}
      <Trouble text={error} />
      {b.lat != null && <Btn small kind="plain" icon="map-outline" label={t.showMap} onPress={() => goTo('map', { focus: { trip: trip.id, bus: b.busId } })} />}
    </>
  );
}
