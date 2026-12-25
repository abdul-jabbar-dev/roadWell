// The Today tab: the day of the place at a glance, the same as web/src/Today.jsx. What cannot wait first (SOS, lost drivers),
// then the figures, the trips on the road with what they cost, what needs the office, the trips to come, where riders wait,
// what drivers did, the notices, and how the last days went. Every list comes from the live connection or one shared answer.
import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { Btn, Card, Choice, Empty, Head, Hint, Icon, Pill, Row, Rows, T, useEvery, useWords } from '../../common/ui.jsx';
import { useColors } from '../../common/look.js';
import { troubleOf } from '../../common/words.js';
import { useGet, useLive } from '../live.js';
import { useNav } from '../nav.jsx';
import { usePlace } from '../place.js';
import { List, Screen } from '../kit.jsx';
import { activity, comingOf, costWords, dayOf, endingPapers, liveList, noticesOf, onTimeShare, REPORT, stuckRuns, tripState, waitingByRoute } from './today.sums.js';
import { wrongWith } from './routes.sums.js';
import LiveMap, { useLines } from './LiveMap.jsx';
import { etaText, presenceText } from './LiveMapBus.jsx';
import Tell, { stateText } from './Tell.jsx';
import Alerts from './TodayAlerts.jsx';
import { Bill, Goods, Notices, Requests } from './TodayParts.jsx';
import TripForm from './TripForm.jsx';
import Schedules from './Schedules.jsx';
import Routes from './Routes.jsx';
import Transport from './Transport.jsx';
import People from './People.jsx';
import '../words/today.js';

const KEPT = 30, NEWS = 3;
const ACTIVITY = { started: 'tdActStarted', ended: 'tdActEnded', goesOn: 'tdActGoesOn', back: 'tdActBack', offline: 'tdActOffline', noGps: 'tdActNoGps', paused: 'tdActPaused' };
const PAGES = { schedules: Schedules, routes: Routes, transport: Transport, people: People };

/** The form of a new trip. `prefill`: the route and direction of a broken one, for another vehicle. */
const startTrip = (nav, prefill) => nav.push(TripForm, prefill ? { prefill } : {});

export default function Today() {
  const t = useWords(), c = useColors(), nav = useNav(), place = usePlace(), me = useLive((s) => s.me), [clock, tick] = useState(0);
  const buses = useLive((s) => s.buses), linked = useLive((s) => s.linked), waiting = useLive((s) => s.waiting), costs = useLive((s) => s.costs), cargo = useLive((s) => s.cargo);
  useEvery(15_000, () => tick((n) => n + 1)); // "online" ends without a message
  const list = useMemo(() => liveList(buses, place.inPlace), [buses, clock, place.id, place.company, me?.branchIds?.join()]); // eslint-disable-line
  const arrived = useLive((s) => s.arrived), sos = useLive((s) => s.sos), day = useMemo(() => dayOf(list, sos), [list, sos]);
  const { routes, known, board, lineOf, reload: reloadLines } = useLines(place);
  const [days, setDays] = useState(7), [open, setOpen] = useState(null), [seenCost, setSeenCost] = useState(0); // open: { tell, bill, goods, join }
  const can = place.can, mayCost = !!me?.org?.costs && can('buses');

  const people = useGet(can('view') ? '/admin/users' : null);
  const planning = useGet(can('view') ? '/admin/planning' : null, { every: 60_000 });
  const cargoKey = useMemo(() => Object.values(cargo ?? {}).reduce((a, b) => a + b, 0), [cargo]);
  const differing = useGet(can('trips') ? '/admin/parcels/differing' : null, { on: cargoKey });
  const figures = useGet(can('view') ? `/admin/figures?days=${days}${place.query ? `&${place.query}` : ''}` : null);
  const tripIds = day.running.map((b) => b.trip.id).join();
  const totals = useGet(mayCost ? '/admin/costs/running' : null, { every: 60_000, on: `${costs[0]?.key ?? 0}|${tripIds}`, lasting: false });
  const busPapers = useGet(can('buses') ? '/files?kind=bus_paper' : null), personPapers = useGet(can('people') ? '/files?kind=person_paper' : null);

  // What drivers did since this page was opened: looked for after every change of the vehicles.
  const before = useRef(new Map()), [events, setEvents] = useState([]);
  useEffect(() => {
    if (!can('view') || !linked) return;
    const news = activity(before.current, list);
    if (news.length) setEvents((old) => [...news.reverse(), ...old].slice(0, KEPT));
  }, [buses, linked]); // eslint-disable-line

  const mine = (Array.isArray(people.data) ? people.data : []).filter((u) => place.inPlace(u.branchId));
  const pending = mine.filter((u) => u.status === 'pending'), drivers = mine.filter((u) => u.role === 'driver').length;
  const wait = waitingByRoute(routes, waiting), coming = comingOf(board, null), notices = noticesOf(board, place.inPlace);
  const wrong = (Array.isArray(differing.data) ? differing.data : []).filter((p) => place.inPlace(p.branchId));
  const stuck = stuckRuns(planning.data?.runs, place.inPlace);
  const ending = endingPapers([
    ['transport', busPapers.data, new Map(day.fleet.map((b) => [b.busId, b.name]))],
    ['people', personPapers.data, new Map(mine.map((u) => [u.id, u.name]))],
  ]);
  const onMap = (b) => nav.push(LiveMap, { focus: { busId: b.busId } });
  const go = (page) => PAGES[page] && nav.push(PAGES[page]);
  const waitingOn = (routeId) => wait.list.find((x) => x.route.id === routeId)?.n ?? 0;
  const driverOf = (trip) => [trip?.driverName, trip?.driverPhone].filter(Boolean).join(', ');

  const needs = [
    ...day.broken.map((b) => { const n = b.trip ? waitingOn(b.routeId) : 0, route = b.trip && lineOf(b); return {
      key: `b${b.busId}`, icon: 'car-emergency', title: `${b.name}: ${t.tdBrokeDown}${route?.name ? ` · ${route.name}` : ''}`,
      sub: b.trip ? (n ? `${t.n(n)} ${t.tdRidersWaitRoute}` : driverOf(b.trip)) : t.tdBrokenIdle,
      button: b.guest ? t.tdOnMap : b.trip ? (can('trips') ? t.tdSendOther : null) : can('buses') ? t.tdOpenVehicles : null,
      run: () => (b.guest ? onMap(b) : b.trip ? startTrip(nav, { route: b.trip.routeId ?? b.routeId, direction: b.trip.direction }) : go('transport')), main: !!b.trip };
    }),
    ...day.lost.map((b) => ({ key: `l${b.busId}`, icon: b.link?.kind === 'gps' ? 'satellite-variant' : 'wifi-off', title: `${b.name}: ${stateText(t, b)}`, sub: driverOf(b.trip),
      button: can('trips') ? t.tdTellDriver : t.tdOnMap, run: () => (can('trips') ? setOpen({ tell: b.trip.id }) : onMap(b)) })),
    ...day.reported.map((b) => ({ key: `r${b.busId}`, icon: 'traffic-light', title: `${b.name}: ${t[REPORT[b.report.kind]] ?? b.report.kind}`, sub: `${t.tdReportedBy} ${b.trip.driverName ?? ''}`, button: t.tdOnMap, run: () => onMap(b) })),
    ...wrong.map((p) => ({ key: `g${p.id}`, icon: 'package-variant-closed', title: `${t.tdParcel} #${p.id}: ${t.tdCountDiffers}`, sub: [p.item, p.busName].filter(Boolean).join(' · '), button: t.tdLook, run: () => setOpen({ goods: p }) })),
    ...stuck.map((r) => ({ key: `s${r.id}`, icon: 'calendar-clock', title: r.state === 'missed' ? `${r.name}: ${t.tdNotStartedRun}` : r.name, sub: `${t.at(r.startAt)}: ${t[wrongWith(r.problem)] ?? r.problem.text}`, button: t.tdOpenSchedule, run: () => go('schedules'), main: r.state === 'waiting' && r.startAt < Date.now() + 2 * 3_600_000 })),
    ...ending.map(({ file, kind, name, state }) => ({ key: `f${file.id}`, icon: 'information-outline', title: `${file.title} · ${name}`, sub: `${state === 'ended' ? t.tdPaperEnded : t.tdPaperUntil} ${t.date(file.until - 1)}`, button: t.tdOpen, run: () => go(kind) })),
    ...(pending.length ? [{ key: 'join', icon: 'account-group', title: `${t.n(pending.length)} ${t.tdWantJoin}`, sub: t.tdJoinMore, button: can('approve') ? t.tdReview : null, run: () => setOpen({ join: true }) }] : []),
  ];

  const next = coming[0], newsShown = mayCost ? (costs ?? []).filter((x) => x.key > seenCost && place.inPlace(x.branchId)).slice(0, NEWS) : [];
  const share = onTimeShare(figures.data), branch = place.branch, org = me?.org;
  const status = !linked ? t.tdConnecting : day.issues ? t.tdNeedsLook : day.running.length ? t.tdAllRunning : t.tdNoTripNow;
  const totalsOf = totals.data && typeof totals.data === 'object' ? totals.data : {};

  return (
    <Screen title={branch?.name ?? org?.name ?? t.tabToday} refresh={() => { totals.reload(); reloadLines(); }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Hint style={{ flexShrink: 1 }}>{branch ? [branch.code, branch.address, branch.managers?.length ? `${t.tdManager} ${branch.managers.join(', ')}` : null].filter(Boolean).join(' · ') : place.branches.length > 1 ? `${t.n(place.branches.length)} ${t.tdBranches}` : t.dayOf(Date.now())}</Hint>
        {branch ? <Pill tone={branch.status === 'paused' ? 'warn' : 'ok'}>{branch.status === 'paused' ? t.paused : t.active}</Pill> : null}
      </View>

      {can('trips') && <Alerts list={list} onTell={(id) => setOpen({ tell: id })} onMap={onMap} />}

      {people.data && known && arrived && can('routes') && <Setup steps={[
        { page: 'routes', title: t.tdStepRoute, text: t.tdStepRouteMore, done: routes.length > 0 },
        { page: 'transport', title: t.tdStepBus, text: t.tdStepBusMore, done: day.fleet.length > 0 },
        { page: 'people', title: t.tdStepDriver, text: t.tdStepDriverMore, done: drivers > 0 },
        { page: 'people', title: t.tdStepCode, text: t.tdStepCodeMore, done: mine.some((u) => u.role === 'rider') },
      ]} go={go} />}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Tile icon={day.issues ? 'alert' : 'check-circle'} label={t.tdStatus} value={status} />
        <Tile icon="bus-side" label={t.tdOnRoad} value={`${t.n(day.running.length - day.guests)} / ${t.n(day.fleet.length)}`} note={day.guests ? `+ ${t.n(day.guests)} ${t.tdInstant}` : null} />
        <Tile icon="clock-outline" label={t.onTime} value={day.moving.length ? `${t.n(day.moving.length - day.late.length)} / ${t.n(day.moving.length)}` : '—'} note={day.late.length ? `${t.n(day.late.length)} ${t.late}` : null} />
        <Tile icon="calendar-clock" label={t.tdNextDeparture} value={next ? t.at(next.at) : '—'} note={next?.name} />
        <Tile icon="alert" label={t.tdOpenIssues} value={t.n(day.issues)} note={day.sos.length ? `SOS: ${day.sos[0].name}` : day.issues && needs[0] ? needs[0].title : null} />
        <Tile icon="human-greeting-variant" label={t.tdRidersWaiting} value={t.n(wait.total)} note={t.tdAtStopsNow} />
      </View>

      {can('trips') && <Btn icon="play" label={t.tdStartTrip} onPress={() => startTrip(nav)} />}

      <Head right={<Btn small kind="quiet" icon="map" label={t.tdOpenMap} onPress={() => nav.push(LiveMap)} />}>{t.tdLiveNow}</Head>
      {newsShown.length > 0 && (
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}><T w={800} style={{ flex: 1 }}>{t.tdCostNews}</T><Btn small kind="quiet" icon="close" accessibilityLabel={t.tdCloseNews} onPress={() => setSeenCost(costs[0].key)} /></View>
          {newsShown.map((x) => { const [what, kind] = costWords(x); return (
            <Row key={x.key} first icon="cash" chevron={x.tripId != null} title={`${x.bus ?? t.tdVehicle}: ${t[kind]} ${t.taka(x.amount ?? 0)}`} sub={`${x.driver ?? t.tdDriver} ${t[what]}`}
              onPress={x.tripId != null ? () => setOpen({ bill: { tripId: x.tripId, name: x.bus } }) : undefined} />
          ); })}
        </Card>
      )}
      <List items={day.running} max={15} empty={can('trips') ? `${t.tdNoBusTrip} ${t.tdStartOne}` : t.tdNoBusTrip} row={(b, first) => {
        const stop = b.waiting ? null : b.etas?.[0], spent = totalsOf[b.trip.id], s = tripState(b);
        return (
          <Row key={b.busId} first={first} icon="bus-side" tone={s.tone === 'bad' ? 'badFg' : 'text'} title={lineOf(b)?.name ?? b.trip.title ?? t.tdTrip}
            sub={[presenceText(t, b), b.name, stop && `${t.next}: ${stop.name} ${etaText(t, stop.seconds)}`, b.trip.seats && `${t.n(b.trip.seats.free)} ${t.tdSeatsFree}`, b.trip.load && `${t.n((b.trip.load.parcels ?? 0) - (b.trip.load.delivered ?? 0))} ${t.tdToDeliver}`].filter(Boolean).join(' · ')}
            right={<View style={{ alignItems: 'flex-end', gap: 4 }}><Pill tone={s.tone}>{stateText(t, b)}</Pill>{spent != null ? <Btn small kind="plain" accessibilityLabel={`${t.tdCostsOf} ${b.name}: ${t.taka(spent)}`} label={t.taka(spent)} onPress={() => setOpen({ bill: { tripId: b.trip.id, name: b.name } })} /> : null}</View>}
            onPress={() => onMap(b)} />
        );
      }} />
      {day.running.length > 0 && <Hint>{`${t.onTime} ${t.n(day.moving.length - day.late.length)} · ${t.late} ${t.n(day.late.length)} · ${t.broken} ${t.n(day.running.filter((b) => b.status === 'broken').length)} · ${t.full} ${t.n(day.running.filter((b) => b.status === 'full').length)}`}</Hint>}

      <Head>{t.tdNeedsYou}</Head>
      {needs.length ? <Rows>{needs.map((n, i) => (
        <View key={n.key} style={{ padding: 12, gap: 8, borderTopWidth: i ? 1 : 0, borderColor: c.line }}>
          <View style={{ flexDirection: 'row', gap: 10 }}><Icon name={n.icon} c="muted" /><View style={{ flex: 1 }}><T w={600}>{n.title}</T>{n.sub ? <Hint size={14}>{n.sub}</Hint> : null}</View></View>
          {n.button ? <Btn small kind={n.main ? 'go' : 'plain'} label={n.button} onPress={n.run} /> : null}
        </View>
      ))}</Rows> : <Card><Empty icon="check-circle" good title={t.tdNothingNow} /></Card>}

      <Head>{t.tdComing}</Head>
      <List items={coming} max={5} empty={t.tdNoComing} row={(x, first) => (
        <Row key={x.key} first={first} icon={x.made ? 'steering' : 'calendar-clock-outline'} chevron={false} title={x.name ?? t.tdTrip} sub={[x.bus, x.driver, !x.made && t.tdFromSchedule].filter(Boolean).join(' · ')} right={`${t.at(x.at)} · ${t.away(x.at - Date.now())}`} />
      )} />

      {wait.list.length > 0 && <>
        <Head>{t.tdRidersWaiting}</Head>
        <Rows>{wait.list.slice(0, 10).map((x, i) => <Row key={x.route.id} first={i === 0} icon="human-greeting-variant" chevron={false} title={x.route.name} right={`${t.n(x.n)} ${t.tdWaitingWord}`} />)}</Rows>
      </>}

      {can('view') && <>
        <Head>{t.tdActivity}</Head>
        {events.length ? <Rows>{events.slice(0, 8).map((e, i) => { const bus = list.find((b) => b.busId === e.busId); return (
          <Row key={`${e.busId}-${e.at}-${e.what}`} first={i === 0} icon="steering" tone={e.tone === 'bad' ? 'badFg' : 'text'} chevron={!!bus} title={`${e.driver || e.name} ${t[ACTIVITY[e.what]]}`} sub={`${e.name} · ${t.span(Date.now() - e.at)} ${t.tdAgo}`} onPress={bus ? () => onMap(bus) : undefined} />
        ); })}</Rows> : <Card><Hint>{t.tdActivityNone}</Hint></Card>}
      </>}

      <Notices notices={notices} routes={routes} place={place} onChange={reloadLines} />

      {can('view') && <>
        <Head>{t.tdFigures}</Head>
        <Choice options={[[7, t.tdLast7], [30, t.tdLast30]]} value={days} onChange={setDays} />
        <Card style={{ flexDirection: 'row' }}>
          <Figure label={t.tdTrips} value={figures.data ? t.n(figures.data.trips ?? 0) : '—'} />
          <Figure label={t.onTime} value={share == null ? '—' : `${t.n(share)}%`} />
          <Figure label={t.tdAvgDelay} value={figures.data?.delaySec == null ? '—' : `${t.n(Math.round(figures.data.delaySec / 60))} ${t.minute}`} />
        </Card>
        {figures.error && !figures.data ? <Hint>{t.say(troubleOf(figures.error))}</Hint> : null}
      </>}

      {open?.tell != null && <Tell tripId={open.tell} onClose={() => setOpen(null)} />}
      {open?.bill && <Bill tripId={open.bill.tripId} name={open.bill.name} onClose={() => { setOpen(null); totals.reload(); }} />}
      {open?.goods && <Goods parcel={open.goods} onSeen={differing.reload} onClose={() => setOpen(null)} />}
      {open?.join && <Requests people={pending} place={place} onDone={people.reload} onClose={() => setOpen(null)} />}
    </Screen>
  );
}

function Tile({ icon, label, value, note }) {
  return (
    <Card style={{ flexGrow: 1, flexBasis: '45%', gap: 2, padding: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Icon name={icon} size={18} c="muted" /><Hint size={14} style={{ flexShrink: 1 }}>{label}</Hint></View>
      <T size={20} w={800} numberOfLines={2}>{value}</T>{note ? <Hint size={13} numberOfLines={2}>{note}</Hint> : null}
    </Card>
  );
}
const Figure = ({ label, value }) => <View style={{ flex: 1 }}><T size={22} w={800}>{value}</T><Hint size={14}>{label}</Hint></View>;

/** What a new organization or branch still needs before its first trip. */
function Setup({ steps, go }) {
  const t = useWords(), left = steps.filter((s) => !s.done);
  if (!left.length) return null;
  return (
    <>
      <Head>{t.tdFirstTrip}</Head>
      <Rows>{steps.map((s, i) => <Row key={`${s.page}${i}`} first={i === 0} icon={s.done ? 'check-circle' : 'circle-outline'} tone={s.done ? 'okFg' : 'text'} title={s.title} sub={s.text} chevron={!s.done} onPress={s.done ? undefined : () => go(s.page)} />)}</Rows>
    </>
  );
}
