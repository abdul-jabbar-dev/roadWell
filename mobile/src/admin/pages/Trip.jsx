// One trip: where its vehicle is and what comes next, who and what is on it, what it cost, and what the office can do with it while
// it runs (message the driver, seats, move riders or parcels, another vehicle or driver, end it). The web's Item.jsx for a trip,
// with TripCard.jsx, TripBill.jsx and TripPath.jsx.
import { useState } from 'react';
import { View } from 'react-native';
import '../words/trips.js';
import { Btn, Card, Empty, Head, Hint, Icon, Pill, Row, Rows, Sheet, T, Trouble, useWords } from '../../common/ui.jsx';
import { Call, dial, Dot, Stops } from '../../common/trips.jsx';
import { troubleOf } from '../../common/words.js';
import Way from '../../common/Way.jsx';
import { api } from '../../common/api.js';
import { useGet, useLive } from '../live.js';
import { useNav } from '../nav.jsx';
import { Confirm, InfoRow, List, Loading, Screen } from '../kit.jsx';
import { usePlace } from '../place.js';
import { lineName, TripPill } from './TripBits.jsx';
import { movable } from './trips.sums.js';
import TripBill from './TripBill.jsx';
import TripChange from './TripChange.jsx';
import TripMove from './TripMove.jsx';
import Tell from './Tell.jsx';
import Seats from './Seats.jsx';
import RideCode from '../../common/RideCode.jsx';

const findBus = (buses, id) => { for (const b of buses.values()) if (b.trip?.id === id) return b; return null; };
const KIND = { passenger: 'passenger', parcel: 'parcel', mixed: 'mixed', charter: 'charter' };
const GROUPS = { 'Driven by': 'trDrivenBy', Riders: 'trRiders', Parcels: 'trParcels' };
const TONE = { ok: 'okFg', bad: 'badFg', plan: 'accent', wait: 'onWarn' };

/** Where the trip drove, on a map. A page of its own, opened over the trip. */
export function TripWay({ id, title, lead, live }) {
  const nav = useNav();
  return <Way title={title} lead={lead} path={`/admin/trips/${id}/path`} every={live ? 20_000 : undefined} onBack={nav.back} />;
}

/** Who waits for this trip, stop by stop; a press shows their names and phones (web: Waiting.jsx, WaitingAt). */
function Waiting({ id, stops }) {
  const t = useWords(), spots = useLive((s) => s.spots), here = (spots ?? []).filter((x) => x.tripId === id && x.n > 0), [open, setOpen] = useState(null);
  if (!here.length) return null;
  const nameOf = (x) => stops?.find((st) => st.id === x.stopId)?.name ?? t.onRoad;
  return (
    <>
      <Head>{`${t.n(here.reduce((n, x) => n + x.n, 0))} ${t.waitingHere}`}</Head>
      <Rows>{here.map((x, i) => <Row key={x.id} first={!i} icon="human-greeting-variant" title={nameOf(x)} right={t.n(x.n)} onPress={() => setOpen(x)} />)}</Rows>
      {open && <Sheet title={nameOf(open)} onClose={() => setOpen(null)}><People spot={open.id} n={open.n} /></Sheet>}
    </>
  );
}
function People({ spot, n }) {
  const t = useWords(), { data, error } = useGet(`/waiting/people?spot=${spot}`, { on: n, lasting: false }), list = Array.isArray(data) ? data : null;
  if (!list) return <Hint>{error ? t.say(troubleOf(error)) : t.wait}</Hint>;
  if (!list.length) return <Hint>{t.trNobodyNow}</Hint>;
  return <Rows>{list.map((p, i) => <Row key={`${p.name}${i}`} first={!i} icon={p.priority ? 'star' : 'account'} title={p.name} sub={[p.memberId, p.since && t.span(Date.now() - p.since)].filter(Boolean).join(' · ') || undefined} chevron={false} right={p.phone ? <Btn small kind="quiet" icon="phone" accessibilityLabel={`${t.call} ${p.name}`} onPress={() => dial(p.phone)} /> : null} />)}</Rows>;
}

/** `id`: of the trip. `started`: { note, error } of a trip that was just started here. */
export default function Trip({ id, started }) {
  const t = useWords(), place = usePlace(), nav = useNav(), me = useLive((s) => s.me), edit = place.can('trips');
  const bus = useLive((s) => findBus(s.buses, id)), cargo = useLive((s) => s.cargo[id] ?? 0), rev = bus?.trip?.rev ?? null;
  const got = useGet(`/admin/links/trip/${id}`, { on: `${rev}:${cargo}` }), x = got.data, board = useGet('/board');
  const line = board.data?.trips?.find((d) => d.id === id) ?? null;
  const [open, setOpen] = useState(null);
  const routeItem = x?.groups?.find((g) => g.title === 'Driven by')?.items?.find((i) => i.kind === 'route');
  const live = !!bus, name = bus ? lineName(t, bus, line) : line?.routeName ?? routeItem?.name ?? t.noFixed;
  const shift = movable(x), canMove = !!x && (shift.riders.length + shift.parcels.length) > 0;
  const costs = !!me?.org?.costs && place.can('buses');
  if (got.error?.status === 404 || got.error?.status === 403) return <Screen title={`${t.trTrip} ${t.n(id)}`}><Card><Empty icon="information-outline" title={t.trGone} more={t.trGoneMore} /></Card></Screen>;
  const next = bus?.waiting ? line?.stops?.[0]?.name : bus?.etas?.[0]?.name, ends = bus?.online && bus.trip.arrival ? bus.trip.arrival : bus?.trip.expectedEnd ?? line?.expectedEnd;
  const reload = () => { got.reload(); board.reload(); };
  return (
    <Screen title={`${t.trTrip} ${t.n(id)}`} refresh={reload}>
      {started?.error ? <Trouble text={started.error} /> : null}
      {started?.note ? <Card><T>{started.note}</T></Card> : null}
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Dot color={line?.color} size={12} /><T size={19} w={800} style={{ flex: 1 }}>{name}</T>{bus ? <TripPill bus={bus} /> : x ? <Pill tone="done">{x.active ? t.stWait : t.stOver}</Pill> : null}</View>
        <Hint>{[bus ? `${bus.name}, ${bus.plate}` : line && `${line.busName}, ${line.plate}`, line?.type ? t[KIND[line.type]] : bus?.trip.type && t[KIND[bus.trip.type]], bus?.trip.instant && t.trInstant].filter(Boolean).join(' · ')}</Hint>
        {line?.custom ? <Pill tone="warn">{line.note ? `${t.special}: ${line.note}` : t.special}</Pill> : null}
        {bus?.report ? <Pill tone="warn">{t[{ jam: 'jam', late: 'late', accident: 'accident' }[bus.report.kind]] ?? bus.report.kind}</Pill> : null}
        {bus?.trip.seats ? <T>{t.n(bus.trip.seats.aboard)} {t.trOnBoard}, {t.n(bus.trip.seats.free)} {t.trOf} {t.n(bus.trip.seats.offered)} {t.trSeatsFree}</T> : null}
        {bus?.trip.load ? <T>{t.n(bus.trip.load.parcels)} {t.trParcelsWord}, {t.n(bus.trip.load.delivered)} {t.trDelivered}, {t.amount(Math.round(bus.trip.load.kg * 10) / 10, 'kg')} / {t.amount(bus.trip.load.limit, 'kg')}</T> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 }}>
          {(bus?.trip.startAt ?? line?.startAt) ? <Hint>{t.trLeft} <T w={800}>{t.at(bus?.trip.startAt ?? line.startAt)}</T></Hint> : null}
          {next ? <Hint>{t.trNext} <T w={800}>{next}</T></Hint> : null}
          {live && ends ? <Hint>{bus.online && bus.trip.arrival ? t.trArrives : t.trExpected} <T w={800}>{t.at(ends)}</T></Hint> : null}
        </View>
        {bus ? <Call name={bus.trip.driverName} phone={bus.trip.driverPhone} /> : line ? <Hint>{line.driverName}</Hint> : null}
      </Card>

      <Rows>
        {[
          edit && live && { key: 'talk', icon: 'message-text', title: t.trMessage, sub: bus.link?.kind === 'net' ? t.trPhoneAway : undefined, onPress: () => setOpen('talk') },
          live && x?.seats && { key: 'seats', icon: 'seat-passenger', title: t.trSeatMap, onPress: () => nav.push(Seats, { id }) },
          edit && canMove && { key: 'move', icon: 'account-switch-outline', title: t.trMove, onPress: () => nav.push(TripMove, { id, name: bus?.name }) },
          edit && live && !x?.instant && !bus.trip.instant && { key: 'change', icon: 'bus-side', title: t.trChange, onPress: () => setOpen('change') },
          { key: 'way', icon: 'map-marker-path', title: t.trWay, onPress: () => nav.push(TripWay, { id, title: name, lead: [bus?.name ?? line?.busName, (bus?.trip.startAt ?? line?.startAt) && t.dayOf(bus?.trip.startAt ?? line.startAt)].filter(Boolean).join(', '), live }) },
          edit && live && { key: 'end', icon: 'stop', tone: 'badFg', title: t.trEnd, chevron: false, onPress: () => setOpen('end') },
        ].filter(Boolean).map(({ key, ...r }, i) => <Row key={key} first={!i} {...r} />)}
      </Rows>
      {edit && live && bus && <RideCode tripId={id} canSwitch />}

      {live && <Waiting id={id} stops={line?.stops} />}
      {line?.stops?.length > 0 && <><Head>{t.trStops}</Head><Card><Stops list={line.stops} bus={bus} /></Card></>}

      <Loading got={got}>
        {x?.facts?.length > 0 && <><Head>{t.trDetails}</Head><Rows>{x.facts.map(([k, v], i) => <InfoRow key={`${k}${i}`} first={!i} label={k} value={v} />)}</Rows></>}
        {(x?.groups ?? []).map((g) => (
          <View key={g.title} style={{ gap: 8 }}>
            <Head right={g.total > g.items.length ? <Hint>{t.n(g.items.length)} / {t.n(g.total)}</Hint> : g.total > 1 ? <Hint>{t.n(g.total)}</Hint> : null}>{t[GROUPS[g.title]] ?? g.title}</Head>
            <List items={g.items} max={20} row={(i, first) => <Row key={`${i.kind}${i.id}${i.booking ?? ''}`} first={first} title={i.name} sub={i.more ?? undefined} chevron={false} right={i.tone ? <Icon name="circle" size={14} c={TONE[i.tone] ?? 'muted'} /> : null} />} />
          </View>
        ))}
      </Loading>

      {costs && <TripBill id={id} />}

      {open === 'talk' && <Tell tripId={id} onClose={() => setOpen(null)} />}
      {open === 'change' && bus && <TripChange bus={bus} onClose={() => setOpen(null)} onDone={reload} />}
      {open === 'end' && bus && <Confirm title={`${t.trEndSure} ${bus.name}?`} text={t.trEndMore} label={t.trEnd} work={() => api(`/admin/trips/${id}/end`, { method: 'POST' })} onClose={() => setOpen(null)} onDone={reload} />}
    </Screen>
  );
}
