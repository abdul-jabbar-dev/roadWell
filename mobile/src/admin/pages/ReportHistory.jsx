// Trip history: every trip of a day, with its stops and delays, what it carried and what was paid on the way, and where it was.
// Today's list is asked again every 15 seconds, like on the web; an older day once.
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Btn, Card, Head, Hint, Pill, Row, Rows, T, useWords } from '../../common/ui.jsx';
import { useGet } from '../live.js';
import { useNav } from '../nav.jsx';
import { usePlace } from '../place.js';
import { DateField, FormSheet, InfoRow, List, Loading, Picker, Screen, SearchBox, Stats, faultOf, useSearch } from '../kit.jsx';
import { dayKey, dayStartOf } from '../sums.js';
import { plainDigits } from '../../common/words.js';
import { atStop, csv, dayFigures, endOf, lastDelay, shiftDay, stopNames } from './ops.sums.js';
import { shareText } from './ParcelBits.jsx';
import '../words/ops.js';

const KINDS = ['permanent', 'contract', 'temporary'];
const PAID = ['fuel', 'toll', 'case', 'maintenance', 'allowance', 'other'];
const tone = (sec) => (sec == null ? 'done' : sec > 120 ? 'warn' : 'ok');
const kmh = (ms) => (ms == null ? null : Math.round(ms * 3.6));

export default function History() {
  const t = useWords(), place = usePlace(), nav = useNav(), today = dayKey(), [date, setDate] = useState(today);
  const [kind, setKind] = useState(null), [stop, setStop] = useState(null), [pick, setPick] = useState(false);
  const got = useGet(`/history?date=${date}`, { every: date === today ? 15_000 : undefined, lasting: date === today });
  const trips = useMemo(() => (Array.isArray(got.data) ? got.data : []).filter((x) => place.inPlace(x.branch_id) && (!kind || x.driver_type === kind)), [got.data, kind, place.id, place.branches.length]); // eslint-disable-line
  const fig = useMemo(() => dayFigures(trips), [trips]), stops = useMemo(() => stopNames(trips), [trips]);
  const rows = useMemo(() => (stop ? atStop(trips, stop) : trips), [trips, stop]);
  const [q, setQ, found] = useSearch(rows, (x) => [x.route_name, x.bus_name, x.plate, x.driver_name]);
  const share = () => shareText(csv([
    [t.opStarted, t.opEndedCol, t.opMinutes, t.route, t.opBus, t.opPlate, t.opDriver, t.opDriverType, t.opPassengers, t.opGotOffWay, t.opNotCame, t.opSeatsOffered, t.pgParcels, t.opDelivered, t.opNotDelivered, t.opKg, t.opCashTaken, t.opCountDiffers, ...PAID.map((k) => `${t.opPaid}: ${t[`opK${k}`]}`), t.opStopsPassed, t.opTopSpeed, t.opLateLast],
    ...trips.map((x) => [t.clock(x.started), x.ended ? t.clock(x.ended) : '', Math.round((endOf(x) - x.started) / 60_000), x.route_name, x.bus_name, x.plate, x.driver_name, x.driver_type ? t[`opDt${x.driver_type}`] : '', x.riders?.carried ?? '', x.riders?.gotOff ?? '', x.riders?.absent ?? '', x.riders?.seats ?? '', x.parcels?.total ?? '', x.parcels?.delivered ?? '', x.parcels ? x.parcels.failed + x.parcels.open : '', x.parcels?.kg ?? '', x.parcels?.cash ?? '', x.parcels?.differ ?? '', ...PAID.map((k) => x.spent?.[k] ?? ''), x.stops?.length ?? 0, kmh(x.topSpeed) ?? '', lastDelay(x) == null ? '' : Math.round(lastDelay(x) / 60)]),
  ]), `${t.opHistoryTitle} ${date}`);
  return (
    <Screen title={t.opHistoryTitle} refresh={got.reload}>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <Btn small kind="plain" icon="arrow-left" accessibilityLabel={t.opDayBefore} onPress={() => setDate(shiftDay(date, -1))} />
        <Btn small kind="plain" icon="calendar-clock" label={t.dayOf(dayStartOf(date) + 43_200_000)} onPress={() => setPick(true)} style={{ flex: 1 }} />
        <Btn small kind="plain" icon="chevron-right" accessibilityLabel={t.opDayAfter} disabled={date >= today} onPress={() => setDate(shiftDay(date, 1))} />
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><Picker label={t.opStop} value={stop} none={t.opAllStops} onChange={setStop} options={stops.map((s) => ({ value: s, label: s }))} /></View>
        <View style={{ flex: 1 }}><Picker label={t.opDriverType} value={kind} none={t.opAllDrivers} onChange={setKind} options={KINDS.map((k) => ({ value: k, label: t[`opDt${k}`] }))} /></View>
      </View>
      <Loading got={got}>
        {trips.length > 0 && !stop && <Stats items={[[t.trips, t.n(fig.trips)], fig.riderTrips > 0 && [t.opPassengers, t.n(fig.riders)], fig.cargoTrips > 0 && [t.opParcelsGot, `${t.n(fig.delivered)} / ${t.n(fig.parcels)}`], fig.cargoTrips > 0 && fig.cash > 0 && [t.opCashTaken, t.taka(fig.cash)], fig.paidTrips > 0 && [t.opPaidWay, t.taka(fig.paid)]]} />}
        {trips.length > 0 && <Btn small kind="plain" icon="share-variant" label={t.opShareCsv} onPress={share} />}
        <SearchBox value={q} onChange={setQ} label={t.opSearchTrips} />
        <List max={40} items={found} empty={t.opNoTripsDay} row={(x, first) => (stop
          ? <Row key={x.key} first={first} title={`${t.at(x.at)} · ${x.route_name ?? ''}`} sub={[x.bus_name, x.driver_name].filter(Boolean).join(' · ')} right={x.delay == null ? null : <Pill tone={tone(x.delay)}>{t.delay(x.delay)}</Pill>} chevron={false} />
          : <TripRow key={x.id ?? `${x.bus_id}-${x.started}`} x={x} first={first} onPress={() => nav.push(HistoryTrip, { x })} />)} />
      </Loading>
      {pick && <PickDay day={date} max={today} onClose={() => setPick(false)} onPick={setDate} />}
    </Screen>
  );
}

function TripRow({ x, first, onPress }) {
  const t = useWords(), late = lastDelay(x);
  const sub = [`${t.at(x.started)} – ${x.ended ? t.at(x.ended) : x.no_gps ? t.opNotEnded : `${t.at(x.last_seen)} ${t.opLastSeen}`}`, x.bus_name, x.driver_name, x.no_gps && t.opNoGps, x.spent && `${t.taka(x.spent.total)} ${t.opPaidShort}`, x.parcels?.differ > 0 && t.opDiffers].filter(Boolean).join(' · ');
  return <Row first={first} icon="steering" title={x.route_name ?? t.noFixed} sub={sub} onPress={onPress} right={late == null ? null : <Pill tone={tone(late)}>{t.delay(late)}</Pill>} />;
}

function PickDay({ day, max, onClose, onPick }) {
  const t = useWords(), [d, setD] = useState(day), plain = plainDigits(d).trim();
  return (
    <FormSheet title={t.opChooseDay} label={t.opShow} fault={() => faultOf([['date', d, true]]) || (plain > max ? 'opFuture' : '')} save={async () => onPick(plain)} onClose={onClose}>
      <DateField label={t.dateWord} value={d} onChangeText={setD} />
    </FormSheet>
  );
}

/** One trip of the history: what it carried, its stops against the timetable, what happened on the way, and its way on a map. */
function HistoryTrip({ x }) {
  const t = useWords(), nav = useNav(), r = x.riders, p = x.parcels, s = x.spent;
  const took = x.no_gps && !x.ended ? null : t.span(endOf(x) - x.started);
  return (
    <Screen title={x.route_name ?? t.noFixed}>
      <Hint>{[x.bus_name, x.plate, x.driver_name, x.driver_type && t[`opDt${x.driver_type}`]].filter(Boolean).join(' · ')}</Hint>
      {x.trip_id && !x.went_on && !x.no_gps ? <Btn kind="plain" icon="map-marker-path" label={t.opWhereWhen} onPress={() => nav.push(TripWay, { x })} /> : null}
      <Rows>
        <InfoRow first label={t.opStarted} value={t.at(x.started)} />
        <InfoRow label={t.opEndedCol} value={x.ended ? t.at(x.ended) : x.no_gps ? t.opNotEnded : `${t.at(x.last_seen)} (${t.opLastSeen})`} />
        <InfoRow label={t.opTook} value={took} />
        <InfoRow label={t.opTopSpeed} value={kmh(x.topSpeed) == null ? null : `${t.n(kmh(x.topSpeed))} ${t.kmh}`} />
        <InfoRow label={t.opTimetable} value={lastDelay(x) == null ? null : t.delay(lastDelay(x))} />
      </Rows>
      {x.no_gps && <Hint c="badFg">{t.opNoGpsCame}</Hint>}
      {(x.went_on || r || p || s) && (
        <Card>
          {x.went_on && <Hint>{t.opWentOn}</Hint>}
          {r && <T>{t.opPassengers}: <T w={800}>{t.n(r.carried)}</T>{r.gotOff > 0 ? `, ${t.n(r.gotOff)} ${t.opGotOffWayShort}` : ''}{r.absent > 0 ? `, ${t.n(r.absent)} ${t.opNotCameShort}` : ''}{r.seats != null ? `. ${t.n(r.seats)} ${t.opSeatsOfferedShort}` : ''}</T>}
          {p && <T>{t.pgParcels}: <T w={800}>{t.n(p.delivered)}</T> / {t.n(p.total)} {t.opDeliveredWord}{p.failed > 0 ? `, ${t.n(p.failed)} ${t.opNotDeliveredShort}` : ''}{p.open > 0 ? `, ${t.n(p.open)} ${t.opStillOpen}` : ''}. {t.n(p.kg)} {t.opKg}{p.cash > 0 ? `, ${t.taka(p.cash)} ${t.opTaken}` : ''}</T>}
          {p?.differ > 0 && <T c="badFg" w={600}>{t.opCountDiffers}: {t.n(p.differ)}</T>}
          {s && <T>{t.opPaidWay}: <T w={800}>{t.taka(s.total)}</T> ({PAID.filter((k) => s[k]).map((k) => `${t[`opK${k}`]} ${t.taka(s[k])}`).join(', ')})</T>}
        </Card>
      )}
      <Head>{t.opStopsPassed}</Head>
      {!x.stops?.length ? <Hint>{t.opNoStopPassed}</Hint> : (
        <Rows>{x.stops.map((st, i) => <Row key={`${st.seq}-${st.ts}`} first={!i} chevron={false} title={`${t.n(st.seq)}. ${st.stop_name}`} sub={t.at(st.ts)} right={st.delay_sec == null ? null : <Pill tone={tone(st.delay_sec)}>{t.delay(st.delay_sec)}</Pill>} />)}</Rows>
      )}
      {x.events?.length > 0 && (
        <>
          <Head>{t.opOnTheWay}</Head>
          <Rows>{x.events.map((e, i) => <Row key={`${e.ts}-${e.type}-${i}`} first={!i} chevron={false} title={`${t[`opE${e.type}`] ?? e.type}${e.type === 'status' ? `: ${e.value ?? t.opCleared}` : e.type === 'speeding' ? `: ${e.value} ${t.kmh}` : ''}`} sub={t.at(e.ts)} />)}</Rows>
        </>
      )}
    </Screen>
  );
}

/** The map library is big: it is loaded only when somebody opens a trip's way, as on the web. */
const TripWay = ({ x }) => { const t = useWords(), nav = useNav(), Way = require('../../common/Way.jsx').default; return <Way title={x.route_name ?? t.noFixed} lead={[x.bus_name, t.dayOf(x.started)].filter(Boolean).join(', ')} path={`/admin/trips/${x.trip_id}/path`} every={x.ended ? undefined : 20_000} onBack={nav.back} />; };
