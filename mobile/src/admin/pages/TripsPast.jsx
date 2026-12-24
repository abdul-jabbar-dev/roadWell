// The trips of a day: when they left and ended, who drove, what they carried, what was paid on the way and how late they were;
// for one stop, every time a vehicle passed it (web: History.jsx). A press opens the trip as it was.
import { memo, useMemo, useState } from 'react';
import { Share, View } from 'react-native';
import '../words/trips.js';
import { Btn, Card, Empty, Head, Hint, Pill, Row, Rows, T, Trouble, useWords } from '../../common/ui.jsx';
import { troubleOf } from '../../common/words.js';
import { useGet } from '../live.js';
import { useNav } from '../nav.jsx';
import { InfoRow, List, Picker, Screen, SearchBox, Stats, useSearch } from '../kit.jsx';
import { usePlace } from '../place.js';
import { dayKey } from '../sums.js';
import { dayFigures, endOf, historyCsv, lastDelay, passesAt, stopNames } from './trips.sums.js';
import { TripWay } from './Trip.jsx';
import Trip from './Trip.jsx';

export const DRIVER = { permanent: 'trPermanent', contract: 'trContract', temporary: 'trTemporary' };
const KIND = { passenger: 'passenger', parcel: 'parcel', mixed: 'mixed', charter: 'charter' };
const WHAT = { pause: 'trEvPause', skip: 'trEvSkip', end: 'trEvEnd', status: 'trEvStatus', net_lost: 'trEvNetLost', net_back: 'trEvNetBack', speeding: 'trEvFast', gps_lost: 'trEvGpsLost', gps_back: 'trEvGpsBack', restarted: 'trEvRestart' };
const PAID = { fuel: 'trCostFuel', toll: 'trCostToll', case: 'trCostCase', maintenance: 'trCostRepair', allowance: 'trCostAllowance', other: 'trCostOther' };
const kmh = (t, ms) => (ms == null ? '—' : `${t.n(Math.round(ms * 3.6))} ${t.kmh}`);
const delayTone = (sec) => (sec == null ? 'done' : sec > 120 ? 'warn' : 'ok');

const PastRow = memo(function PastRow({ x, first, onPress }) {
  const t = useWords(), d = lastDelay(x);
  const sub = [`${t.at(x.started)}${x.ended ? ` – ${t.at(x.ended)}` : ''}`, x.bus_name, x.driver_name, x.riders && `${t.n(x.riders.carried)} ${t.trCarried}`, x.parcels && `${t.n(x.parcels.delivered)}/${t.n(x.parcels.total)} ${t.trParcelsWord}`, x.spent && `${t.taka(x.spent.total)} ${t.trPaidWord}`, x.no_gps && t.trNoGps, x.parcels?.differ > 0 && t.trCountDiffers].filter(Boolean).join(' · ');
  return <Row first={first} title={x.route_name ?? t.noFixed} sub={sub} right={d != null ? <Pill tone={delayTone(d)}>{t.delay(d)}</Pill> : !x.ended && !x.no_gps ? <Pill tone="ok">{t.stLive}</Pill> : null} onPress={onPress} />;
});

export default function TripsPast() {
  const t = useWords(), place = usePlace(), nav = useNav(), [back, setBack] = useState(0), [stop, setStop] = useState(null), [kind, setKind] = useState(null);
  const day = useMemo(() => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - back); return d.getTime(); }, [back]);
  const got = useGet(`/history?date=${dayKey(day)}`, { every: back ? undefined : 15_000, lasting: false });
  const all = Array.isArray(got.data) ? got.data : null;
  const trips = useMemo(() => all?.filter((x) => place.inPlace(x.branch_id) && (!kind || x.driver_type === kind)) ?? [], [all, kind, place.id]); // eslint-disable-line
  const fig = useMemo(() => dayFigures(trips), [trips]), stops = useMemo(() => stopNames(trips), [trips]);
  const rows = useMemo(() => (stop ? passesAt(trips, stop) : trips), [trips, stop]);
  const [q, setQ, found] = useSearch(rows, (x) => [x.route_name, x.bus_name, x.plate, x.driver_name]);
  const save = () => Share.share({ title: `trips-${dayKey(day)}.csv`, message: historyCsv(trips) }).catch(() => {});
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Btn small kind="plain" icon="arrow-left" accessibilityLabel={t.trDayBefore} onPress={() => setBack(back + 1)} />
        <T size={18} w={800} center style={{ flex: 1 }}>{t.dayOf(day)}</T>
        <Btn small kind="plain" icon="chevron-right" accessibilityLabel={t.trDayAfter} disabled={!back} onPress={() => setBack(Math.max(0, back - 1))} />
      </View>
      {got.error && !all ? <><Trouble text={troubleOf(got.error)} /><Btn small kind="plain" label={t.again} onPress={got.reload} /></> : null}
      {!all && !got.error ? <Hint center>{t.wait}</Hint> : null}
      {all && trips.length > 0 && !stop && (
        <Stats items={[[t.trTripsWord, t.n(fig.trips)], fig.riders != null && [t.trPassengers, t.n(fig.riders)], fig.delivered != null && [t.trDeliveredOf, `${t.n(fig.delivered)}/${t.n(fig.parcels)}`], fig.cash > 0 && [t.trCash, t.taka(fig.cash)], fig.paid != null && [t.trPaidOnWay, t.taka(fig.paid)]]} />
      )}
      {all && all.length > 0 && (
        <>
          {stops.length > 0 && <Picker label={t.trAtStop} value={stop} none={t.trAllStops} options={stops.map((s) => ({ value: s, label: s }))} onChange={setStop} />}
          <Picker label={t.trDriverKind} value={kind} none={t.trAllDrivers} options={Object.entries(DRIVER).map(([k, w]) => ({ value: k, label: t[w] }))} onChange={setKind} />
          {rows.length > 5 && <SearchBox value={q} onChange={setQ} label={t.trFindPast} />}
        </>
      )}
      {all && !rows.length ? <Card><Empty icon="history" title={t.trNoneThatDay} /></Card> : null}
      {all && rows.length > 0 && (stop
        ? <List items={found} max={50} empty={t.notFound} row={(x, first) => <Row key={x.key} first={first} title={t.at(x.at)} sub={[x.route_name ?? t.noFixed, x.bus_name, x.driver_name].filter(Boolean).join(' · ')} right={x.delay != null ? <Pill tone={delayTone(x.delay)}>{t.delay(x.delay)}</Pill> : null} onPress={() => nav.push(PastTrip, { x })} />} />
        : <List items={found} max={50} empty={t.notFound} row={(x, first) => <PastRow key={x.id ?? `${x.bus_id}-${x.started}`} x={x} first={first} onPress={() => nav.push(PastTrip, { x })} />} />)}
      {all && trips.length > 0 && <Btn small kind="plain" icon="share-variant" label={t.trExport} onPress={save} />}
    </>
  );
}

/** One trip of the history: what it carried, the stops it passed with their times, and what happened on the way. */
export function PastTrip({ x }) {
  const t = useWords(), nav = useNav(), place = usePlace(), end = endOf(x), r = x.riders, p = x.parcels, s = x.spent;
  const paid = s ? Object.entries(PAID).filter(([k]) => s[k]).map(([k, w]) => `${t[w]} ${t.taka(s[k])}`).join(', ') : '';
  const live = !x.ended && !x.no_gps;
  return (
    <Screen title={x.route_name ?? t.noFixed}>
      <Card>
        <T size={18} w={800}>{t.dayOf(x.started)}, {t.at(x.started)}{x.ended ? ` – ${t.at(x.ended)}` : ''}</T>
        <Hint>{[x.bus_name && `${x.bus_name}${x.plate ? `, ${x.plate}` : ''}`, x.driver_name, x.trip_type && t[KIND[x.trip_type]], x.driver_type && t[DRIVER[x.driver_type]]].filter(Boolean).join(' · ')}</Hint>
        {end != null && !(x.no_gps && !x.ended) ? <Hint>{`${t.trTook} ${t.span(end - x.started)}`}{!x.ended ? ` (${t.trLastSeen})` : ''}</Hint> : null}
        {x.no_gps ? <Pill tone="warn">{t.trNoGpsCame}</Pill> : null}
      </Card>
      {x.trip_id ? (
        <Rows>
          {[
            !x.went_on && !x.no_gps && { key: 'way', icon: 'map-marker-path', title: t.trWay, onPress: () => nav.push(TripWay, { id: x.trip_id, title: x.route_name ?? t.noFixed, lead: [x.bus_name, t.dayOf(x.started)].filter(Boolean).join(', '), live }) },
            place.can('view') && { key: 'trip', icon: 'information-outline', title: s ? t.trOpenBill : t.trOpenTrip, onPress: () => nav.push(Trip, { id: x.trip_id }) },
          ].filter(Boolean).map(({ key, ...row }, i) => <Row key={key} first={!i} {...row} />)}
        </Rows>
      ) : null}
      {x.went_on ? <Hint>{t.trWentOn}</Hint> : null}
      {(r || p || s) && (
        <Rows>
          {r && <InfoRow first label={t.trPassengers} value={[`${t.n(r.carried)} ${t.trCarried}`, r.gotOff > 0 && `${t.n(r.gotOff)} ${t.trGotOffWay}`, r.absent > 0 && `${t.n(r.absent)} ${t.trDidNotCome}`, r.seats != null && `${t.n(r.seats)} ${t.trSeatsOffered}`].filter(Boolean).join(', ')} />}
          {p && <InfoRow first={!r} label={t.trParcels} value={[`${t.n(p.delivered)}/${t.n(p.total)} ${t.trDelivered}`, p.failed > 0 && `${t.n(p.failed)} ${t.trNotDelivered}`, p.open > 0 && `${t.n(p.open)} ${t.trStillOpen}`, t.amount(Math.round((p.kg ?? 0) * 10) / 10, 'kg'), p.cash > 0 && t.taka(p.cash), p.differ > 0 && t.trCountDiffers].filter(Boolean).join(', ')} />}
          {s && <InfoRow first={!r && !p} label={t.trPaidOnWay} value={`${t.taka(s.total)}${paid ? ` (${paid})` : ''}`} />}
        </Rows>
      )}
      <Head>{t.trStopsPassed}</Head>
      {!x.stops?.length ? <Hint>{t.trNoStopPassed}</Hint> : (
        <Rows>{x.stops.map((st, i) => <Row key={`${st.seq}-${st.ts}`} first={!i} title={`${t.n(st.seq)}. ${st.stop_name}`} sub={t.at(st.ts)} chevron={false} right={st.delay_sec != null ? <Pill tone={delayTone(st.delay_sec)}>{t.delay(st.delay_sec)}</Pill> : null} />)}</Rows>
      )}
      {(x.topSpeed != null || x.events?.length > 0) && (
        <>
          <Head>{t.trActivity}</Head>
          <Hint>{`${t.trTopSpeed}: ${kmh(t, x.topSpeed)}`}</Hint>
          {x.events?.length > 0 && <List items={x.events} max={30} row={(e, first) => <Row key={`${e.ts}-${e.type}`} first={first} title={`${t[WHAT[e.type]] ?? e.type}${e.type === 'status' ? `: ${e.value ?? t.trCleared}` : e.type === 'speeding' ? `: ${t.n(e.value)} ${t.kmh}` : ''}`} sub={t.at(e.ts)} chevron={false} />} />}
        </>
      )}
    </Screen>
  );
}
