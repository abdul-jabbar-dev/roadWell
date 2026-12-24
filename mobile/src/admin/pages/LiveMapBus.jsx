// One vehicle of the live map, in a sheet: its trip, its driver, how fast, when it was last heard, the stops ahead, and a call
// or a message to the driver. The same as the card of web/src/BusMap.jsx.
import { useState } from 'react';
import { View } from 'react-native';
import { Btn, Hint, Pill, Row, Rows, Sheet, T, useEvery, useWords } from '../../common/ui.jsx';
import { InfoRow } from '../kit.jsx';
import { kmh, presenceOf, REPORT, tripState } from './today.sums.js';
import { call, stateText } from './Tell.jsx';
import '../words/today.js';

const ETAS = 8;
const PRESENCE = { idle: 'tdNotStarted', paused: 'tdPaused', nogps: 'tdNoGps', offline: 'tdOffline', online: 'tdOnline' };
/** The word of the driver's presence, with how long ago when they are away. */
export function presenceText(t, b) {
  const p = presenceOf(b);
  return p.since != null ? `${t[PRESENCE[p.key]]} · ${t.span(Date.now() - p.since)}` : t[PRESENCE[p.key]];
}
const FULL = { empty: 'empty', seats: 'seats', full: 'full', broken: 'broken' };
/** "in 4 min" for a stop ahead. */
export const etaText = (t, seconds) => (seconds == null ? '' : seconds < 60 ? t.nearly : t.span(seconds * 1000));

export default function BusSheet({ bus: b, line, following, onFollow, onTell, onClose }) {
  const t = useWords(), [, tick] = useState(0);
  useEvery(5000, () => tick((n) => n + 1)); // "last heard" keeps counting
  const trip = b.trip, etas = b.online && !b.offRoute && !b.waiting ? (b.etas ?? []).slice(0, ETAS) : [], state = trip ? tripState(b) : null;
  return (
    <Sheet title={b.name ?? t.tdVehicle} lead={[b.plate, line?.name ?? trip?.title].filter(Boolean).join(' · ')} onClose={onClose}>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
        {state ? <Pill tone={state.tone}>{stateText(t, b)}</Pill> : <Pill tone={b.online ? 'ok' : 'bad'}>{b.online ? t.tdOnline : t.tdOffline}</Pill>}
        {FULL[b.status] && b.status !== 'broken' ? <Pill tone="plan">{t[FULL[b.status]]}</Pill> : null}
        {b.report ? <Pill tone="warn">{t[REPORT[b.report.kind]] ?? b.report.kind}</Pill> : null}
        {line?.custom ? <Pill tone="warn">{t.tdChanged}</Pill> : null}
      </View>
      <Rows>
        {trip && <InfoRow first label={t.tdDriver} value={[trip.driverName, presenceText(t, b)].filter(Boolean).join(' · ')} />}
        <InfoRow first={!trip} label={t.route} value={line?.name ?? trip?.title ?? '—'} />
        {trip?.startAt ? <InfoRow label={t.tdStarted} value={t.at(trip.startAt)} /> : null}
        {trip && (trip.arrival || trip.expectedEnd) ? <InfoRow label={b.online && trip.arrival ? t.tdArrives : t.tdExpected} value={t.at(b.online && trip.arrival ? trip.arrival : trip.expectedEnd)} /> : null}
        <InfoRow label={t.tdTimetable} value={(b.online && t.delay(b.delaySec)) || '—'} />
        <InfoRow label={t.tdSpeed} value={b.online ? `${t.n(kmh(b.speed))} ${t.kmh}` : '—'} />
        <InfoRow label={t.tdAccuracy} value={b.accuracy != null ? `± ${t.far(Math.round(b.accuracy))}` : '—'} />
        <InfoRow label={t.tdHeard} value={b.seenAt && !b.waiting ? `${t.span(Date.now() - b.seenAt)} ${t.tdAgo}` : '—'} />
        {trip?.seats ? <InfoRow label={t.tdSeatsFree} value={t.n(trip.seats.free)} /> : null}
        {trip?.load ? <InfoRow label={t.tdToDeliver} value={t.n((trip.load.parcels ?? 0) - (trip.load.delivered ?? 0))} /> : null}
      </Rows>
      {etas.length > 0 && <Rows>{etas.map((e, i) => <Row key={`${e.stopId}-${i}`} first={i === 0} icon="map-marker" chevron={false} title={e.name} right={etaText(t, e.seconds)} />)}</Rows>}
      {line?.custom && line.note ? <Hint>{line.note}</Hint> : null}
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {trip?.driverPhone ? <Btn small icon="phone" label={t.call} onPress={() => call(trip.driverPhone)} /> : null}
        {trip && onTell ? <Btn small kind="plain" icon="message-text" label={t.tdMessage} onPress={onTell} /> : null}
        {b.lat != null && onFollow ? <Btn small kind={following ? 'brand' : 'plain'} icon="crosshairs-gps" label={following ? t.tdUnfollow : t.tdFollow} onPress={onFollow} /> : null}
      </View>
      {!trip && <T c="muted">{t.tdNoTrip}</T>}
    </Sheet>
  );
}
