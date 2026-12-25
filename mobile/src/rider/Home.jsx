// The first page answers one question: when is the bus at my stop, and when do I have to go? Below it what else is near and running.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, Share, Switch, View } from 'react-native';
import { Btn, Card, Empty, Head, Hint, Icon, Page, Pill, Row, Rows, Sheet, T, Trouble, useEvery, useWords } from '../common/ui.jsx';
import { useColors } from '../common/look.js';
import { openSettings, usePull } from '../common/person.jsx';
import { setPref, usePref } from '../common/prefs.js';
import { metres, timeAt } from '../common/line.js';
import { useShown } from '../common/Shell.jsx';
import { Dot, Notice } from '../common/trips.jsx';
import { useLive } from '../common/live.js';
import { troubleOf } from './words.js';
import { alertOff, alertOn, mayTell } from './alerts.js';
import { advice, keyOf, tripTo, waitPoint, walkMinutes, WALKED_M } from './pick.js';
import { find, forgetHere, hereNow, useHere } from './here.js';
import { adopt, chooseRoute, chooseTrip, goTo, nav, useLook } from './live.js';
import { board, calm, notOn, useWaiting, wait } from './waiting.js';
import BusCard, { BusHead, BusMore, REPORT, until } from './BusCard.jsx';
import MySeat from './MySeat.jsx';
import Picker from './Picker.jsx';
import LinkCode from './LinkCode.jsx';

const NEAR = 3, MOST = 6, WALKS = [0, 2, 5, 10, 15, 20];
export default function Home() {
  const t = useWords(), v = useLook(), pull = usePull(find), [sheet, setSheet] = useState(null), [all, setAll] = useState(false), shown = useShown(), [, tick] = useState(0);
  const linked = useLive((s) => s.linked), online = useLive((s) => s.online), expired = useLive((s) => s.expired), here = useHere(), ride = useWaiting((s) => s.ride);
  useEvery(20_000, () => shown && tick((n) => n + 1)); // the times of the timetable and "no signal"
  const none = !v.route && !v.stop && !ride; // nothing says which route: then there is nothing live to show yet
  const trips = v.list.filter((b) => b.trip), runs = v.trips?.some((x) => x.active), idle = v.list.filter((b) => !b.trip && b.online), notice = v.notices?.find((n) => !n.route_id || !v.route || n.route_id === v.route), others = v.near.filter((r) => (v.own && !v.mine) || r !== v.chosen), near = all ? others : others.slice(0, NEAR); // the nearest stop is in the card above already
  const mine = v.mine && chosenOf(v), rest = mine ? trips.filter((b) => b.trip.id !== mine.trip.id) : trips;
  // Trips of other routes: nothing live is known of them until one is chosen. The nearest first.
  const far = (x) => { const l = v.lines.find((o) => o.tripId === x.id), i = l ? v.near.findIndex((r) => r.key === keyOf(l)) : -1; return i < 0 ? 1e9 : i; };
  const away = none || ride || v.route ? [] : every(v, trips).filter((x) => !x.trip && x.id !== mine?.trip.id && !trips.some((b) => b.trip.id === x.id)).sort((a, b) => far(a) - far(b)).slice(0, MOST);
  // Chosen further down: it stands on top now, so that is what has to be seen.
  const top = useRef(null), pick = useCallback((id) => { chooseTrip(id); top.current?.scrollTo({ y: 0, animated: true }); }, []);
  return (
    <Page title={t.tabHome} scroll={top} refresh={pull} right={<Pill tone={linked ? 'ok' : 'warn'}>{linked ? t.live : online ? t.linking : t.noNet}</Pill>}>
      {expired && <Trouble text="expired" />}
      {ride && <Ride ride={ride} bus={v.list.find((b) => b.busId === ride.busId)} />}
      {!ride && mine && !v.stop && <Card strong><Chosen v={v} b={mine} /><More key={mine.trip.id} v={v} b={mine} /></Card>}
      {ride ? null : v.stop ? <StopCard key={mine?.trip.id} v={v} mine={mine} onChange={() => setSheet('stop')} onWalk={() => setSheet('walk')} /> : <Begin v={v} here={here} onChoose={() => setSheet('stop')} />}
      {!ride && (trips.some(underWay) || runs) && <Btn small kind="plain" icon="bus-side" label={t.gotOn} onPress={() => { calm(); setSheet('bus'); }} />}
      {notice && <Pressable accessibilityRole="button" onPress={() => goTo('plan')}><Notice n={notice} /></Pressable>}

      {!ride && <Place here={here} />}
      {near.length > 0 && <Near v={v} list={near} onPick={pick} />}
      {others.length > NEAR && <Btn small kind="quiet" icon={all ? 'chevron-up' : 'chevron-down'} label={all ? t.less : `${t.more} (${t.n(others.length - NEAR)})`} onPress={() => setAll(!all)} />}

      {v.routes?.length > 0 && <Head right={v.routes.length > 1 && <Pressable accessibilityRole="button" accessibilityLabel={t.myRoute} onPress={() => setSheet('route')} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 }}><T w={600} c="accent" numberOfLines={1} style={{ flexShrink: 1 }}>{v.route ? v.byId.get(v.route)?.name ?? t.chooseRoute : none ? t.chooseRoute : t.stopRoutes}</T><Icon name="chevron-down" size={18} c="accent" /></Pressable>}>{t.running}</Head>}
      {v.routes?.length > 0 && !trips.length && !idle.length && !mine && !away.length && (none ? <Rows>{v.routes.slice(0, MOST).map((r, i) => <Row key={r.id} first={!i} title={r.name} right={<Dot color={r.color} />} chevron={false} onPress={() => chooseRoute(r.id, v.routes)} />)}{v.routes.length > MOST && <Row title={t.allRoutes} onPress={() => setSheet('route')} />}</Rows> : <Card><Empty icon="bus-side" title={v.route ? t.noneRoute : ride ? t.noneRuns : t.noneStop} /></Card>)}
      {mine && !rest.length && !idle.length && !away.length && <Hint>{t.noOther}</Hint>}
      {rest.map((b) => <BusCard key={b.trip.id} b={b} line={v.lineOf(b)} ids={v.ids} stopId={v.stop?.id} star={starred(v, b)} onPick={ride ? undefined : pick} />)}
      {away.length > 0 && <Rows>{away.map((x, i) => <Row key={x.id} first={!i} icon="bus-side" title={x.name} sub={x.line} chevron={false} right={<T w={600} c="accent">{t.pickBus}</T>} onPress={() => pick(x.id)} />)}</Rows>}
      {idle.length > 0 && <Rows>{idle.map((b, i) => <Row key={b.busId} first={!i} icon="bus-side" title={b.name} sub={[v.lineOf(b)?.name, b.offRoute ? t.offRoute : `${t.n(Math.round((b.speed ?? 0) * 3.6))} ${t.kmh}`, t.delay(b.delaySec)].filter(Boolean).join(', ')} right={b.eta ? <T w={800}>{until(t, b.eta.seconds)}</T> : null} />)}</Rows>}
      {!v.routes && (v.error ? <Trouble text={troubleOf(v.error)} /> : <Hint center>{t.loading}</Hint>)}
      {v.routes?.length === 0 && <Card><Empty icon="routes" title={t.noRoutes} /><LinkCode /></Card>}

      {['stop', 'route'].includes(sheet) && <Picker only={sheet === 'route'} none={t.stopRoutes} v={v} onClose={() => setSheet(null)} />}
      {sheet === 'bus' && <WhichBus v={v} buses={every(v, trips)} onClose={() => { calm(); setSheet(null); }} />}
      {sheet === 'walk' && <Walk onClose={() => setSheet(null)} />}
    </Page>
  );
}

/** The chosen trip as a vehicle. Until something live is known of it, what the board says. */
const chosenOf = (v) => { const { line, bus } = v.mine, x = v.trips?.find((o) => o.id === line.tripId); return bus ?? { busId: x.busId, name: x.busName, trip: x, online: false, etas: [], passed: [] }; };
const starred = (v, b) => (v.trips?.find((x) => x.id === b.trip.id)?.audience ?? b.audience) === 'priority';
/** Its head, and why it is this one: the nearest by itself, or chosen by hand and then with a way back. */
function Chosen({ v, b }) {
  const t = useWords(), { auto, line } = v.mine;
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: auto ? 0 : 36 }}><Hint size={14} style={{ flex: 1 }}>{!auto ? t.chosenTrip : v.own ? t.stopTrip : t.nearestTrip}</Hint>{!auto && <Pressable accessibilityRole="button" onPress={() => chooseTrip(null)} hitSlop={12}><T w={600} c="accent">{t.toNearest}</T></Pressable>}</View>
      <BusHead b={b} line={line} star={starred(v, b)} />
    </>
  );
}
function More({ v, b }) {
  // Chosen by hand: they want to see it all. By itself: short, so that the other trips are not far down.
  const t = useWords(), [open, setOpen] = useState(!v.mine.auto);
  return <>{b.trip.seats?.booking && <MySeat trip={b.trip} stops={v.mine.line.stops} stopId={v.stop?.id} />}{open && <BusMore b={b} line={v.mine.line} ids={v.ids} />}<Btn small kind="quiet" icon={open ? 'chevron-up' : 'chevron-down'} label={open ? t.less : t.busInfo} onPress={() => setOpen(!open)} /></>;
}
/** The routes that the card is about: of the bus that comes, else the chosen one, else all of this stop. */
function routesOf(v, bus, picked) {
  if (bus) return [v.lineOf(bus)?.name].filter(Boolean);
  if (v.route) return [v.byId.get(v.route)?.name].filter(Boolean);
  if (picked && v.chosen?.key === picked && v.chosen.name) return [v.chosen.name];
  return [...new Set(v.lines.filter((l) => l.name && l.stops.some((s) => v.ids.has(s.id))).map((l) => l.name))];
}

/** Nothing chosen and no place known: the two ways to begin. */
function Begin({ v, here, onChoose }) {
  const t = useWords();
  return (
    <Card>
      <Empty icon="map-marker-question-outline" title={t.findStop} more={t.findStopMore} />
      <Trouble text={{ denied: t.gpsDenied, closed: t.gpsOff }[here.state]} />
      <Btn icon="crosshairs-gps" label={here.state === 'finding' ? t.finding : t.useHere} busy={here.state === 'finding'} onPress={() => locate(here)} />
      <Btn kind="plain" icon="map-marker" label={t.chooseStop} disabled={!v.routes?.length} onPress={onChoose} />
    </Card>
  );
}
/** Asks for the place; when Android no longer asks, its settings are opened. */
const locate = (here) => { const denied = here.state === 'denied'; find(true).then(() => { if (denied && hereNow().state === 'denied') openSettings(); }).catch(() => {}); };

/** `mine`: the trip that the rider chose, then the card is about that one. */
function StopCard({ v, mine, onChange, onWalk }) {
  const t = useWords(), c = useColors(), { stop, own, chosen, bus, after, planned, known, walk, tooFar } = v;
  const passes = !own && chosen?.roadWalk < chosen?.walk - 150 && chosen.roadWalk <= WALKED_M;
  const waiting = useLive((s) => s.waiting), w = useWaiting(), picked = nav.use((s) => s.picked), alert = usePref('alert') ?? false, [mute, setMute] = useState(false);
  const count = [...v.ids].reduce((n, id) => n + (waiting[id] ?? 0), 0), waits = w.stopId != null || !!w.spot;
  // The timetable alone may say there is nothing more today while a trip on a route of this stop runs: it never says both.
  const ids = new Set(v.ids), here = bus || mine ? [] : v.list.flatMap((b) => (b.trip ? v.lineOf(b)?.stops?.filter((s) => ids.has(s.id)).map((s) => !b.waiting && !!b.passed?.includes(s.id)) ?? [] : [])), running = here.includes(false), gone = here.includes(true);
  // At the stop it is the stop. On the road of a trip, between two stops, that very place is offered first.
  const able = mine ? v.every.filter((b) => b.trip?.id === mine.trip.id) : v.every, comes = tripTo(v.ids, v.lines, able), beside = v.here && !v.here.manual && metres(v.here, stop) > 100 ? waitPoint(v.here, v.lines, able, 80) : null;
  const wentBy = mine && !mine.waiting && v.mine.line.stops.some((s) => ids.has(s.id) && mine.passed?.includes(s.id)), names = mine ? [] : routesOf(v, bus, picked);
  useEffect(() => { if (alert) mayTell().then((ok) => setMute(!ok)); }, [alert]);
  const a = bus && !tooFar ? advice(bus.eta.seconds, walk) : null, tone = !a ? 'plan' : a.say === 'later' ? 'ok' : 'warn';
  const words = !bus ? null : tooFar ? t.sayFar : { later: t.leaveIn.replace('#', t.span((a?.minutes ?? 0) * 60_000)), now: t.sayNow, run: t.sayRun, there: t.sayThere, soon: t.saySoon }[a.say];
  const flip = async (on) => { if (!on) return alertOff(); setMute(!(await alertOn(bus?.trip?.direction ?? planned?.direction))); return undefined; };
  const share = () => Share.share({ message: `${bus.name}, ${stop.name}: ${t.shareText} ${t.at(timeAt(bus, bus.eta))}` }).catch(() => {});
  const box = { plan: [c.plan, c.onPlan], ok: [c.ok, c.onOk], warn: [c.warn, c.onWarn] }[tone];
  return (
    <Card strong>
      {mine && <><Chosen v={v} b={mine} /><View style={{ height: 1, backgroundColor: c.line, marginHorizontal: -14 }} /></>}
      <Pressable accessibilityRole="button" accessibilityLabel={`${stop.name}. ${t.change}`} onPress={onChange} android_ripple={{ color: c.ripple }} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
        <Icon name="map-marker" size={24} /><View style={{ flex: 1 }}><T size={20} w={800}>{stop.name}</T><Hint size={14}>{own ? t.myStop : t.nearest}{v.here ? `, ${t.far(Math.round(metres(v.here, stop)))}` : ''}</Hint>{names.length > 0 && <Hint size={14} numberOfLines={2}>{t.route}: {names.join(', ')}</Hint>}</View><T w={600} c="accent">{t.change}</T>
      </Pressable>

      {bus ? (
        <>
          <View accessible><T size={38} w={800}>{until(t, bus.eta.seconds)}</T><T c="muted" numberOfLines={2}><T w={600}>{bus.name}</T>{bus.eta.meters != null ? `, ${t.far(bus.eta.meters)} ${t.awayFrom}` : ''}</T></View>
          <View accessibilityLiveRegion="polite" style={{ backgroundColor: box[0], borderRadius: 12, padding: 12 }}><T size={tooFar ? 16 : 20} w={tooFar ? 600 : 800} c={box[1]}>{words}</T></View>
          {bus.report && t[REPORT[bus.report.kind]] ? <T w={600}>{t[REPORT[bus.report.kind]]}: {t.mayLast}</T> : null}
          {bus.status ? <Pill tone={bus.status === 'broken' ? 'bad' : bus.status === 'full' ? 'warn' : 'ok'}>{t[bus.status]}</Pill> : null}
          {passes && <Hint>{t.passes}: {t.far(chosen.roadWalk)}{chosen.atRoad ? `, ${until(t, chosen.atRoad.seconds)}` : ''}</Hint>}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><View style={{ flex: 1 }}>{after ? <Hint>{t.afterThat}: {after.name}, {until(t, after.eta.seconds)}</Hint> : null}</View><Btn small kind="quiet" icon="share-variant" label={t.share} onPress={share} style={{ paddingHorizontal: 4 }} /></View>
        </>
      ) : (
        mine ? <View style={{ gap: 2 }}><T w={600}>{wentBy ? t.wentBy : mine.waiting ? t.stWait : t.noTimeYet}</T>{planned && !wentBy ? <><Hint>{t.byPlan}:</Hint><T size={30} w={800}>{t.at(planned.at)}</T></> : null}</View>
        : <View style={{ gap: 2 }}>{running ? <T w={600}>{t.runsNoTime}</T> : gone ? <T w={600}>{t.wentBy}</T> : null}{planned ? <><Hint>{t.noBus}{t.stopMark} {t.planned}:</Hint><T size={30} w={800}>{t.at(planned.at)}</T>{planned.route ? <Hint>{planned.route}</Hint> : null}</> : running ? null : <T w={600}>{t.noMore}</T>}</View>
      )}

      <View style={{ borderTopWidth: 1, borderColor: c.line, marginHorizontal: -14 }}>
        <Row first icon="walk" title={known != null ? (known ? `${t.n(known)} ${t.minute} ${t.walkThere}` : t.atStop) : `${t.walkNeed}: ${walk ? `${t.n(walk)} ${t.minute}` : t.walkNone}`} onPress={known == null ? onWalk : undefined} />
        <Row icon={alert ? 'bell-ring' : 'bell-outline'} title={t.alert} sub={alert ? (mute ? t.alertDenied : t.alertMore) : null} onPress={alert && mute ? openSettings : undefined} chevron={false} right={<Switch accessibilityLabel={t.alert} value={alert} onValueChange={flip} trackColor={{ true: c.brand, false: c.line }} thumbColor="#fff" />} />
      </View>
      {waits ? <View style={{ gap: 8 }}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center' }}><Icon name="check-circle" c="okFg" /><T w={600} c="okFg" style={{ flexShrink: 1 }}>{t.waitOn}{w.spot ? ` (${t.onRoad})` : ''}</T></View><Btn small kind="plain" busy={w.busy} label={t.waitOff} onPress={() => wait(null)} /></View>
        : <View style={{ gap: 8 }}>
          {beside && <Btn icon="hand-back-left-outline" busy={w.busy} label={t.waitHere} sub={beside.name ?? t.onRoad} onPress={() => wait(beside).then((ok) => ok && adopt(beside, v.routes))} />}
          {comes ? <Btn icon={beside ? undefined : 'hand-back-left-outline'} small={!!beside} kind={beside ? 'plain' : 'go'} busy={w.busy} label={beside ? `${stop.name}: ${t.waitAt}` : t.waitHere} sub={beside ? undefined : stop.name} onPress={() => wait(comes)} /> : !beside && <Hint size={14} center>{t.waitNoTrip}</Hint>}
          {(comes || beside) && <Hint size={14} center>{t.waitTap}</Hint>}
        </View>}
      <Trouble text={w.error} />
      {count > 0 && <Hint center>{t.n(count)} {t.waitingHere}</Hint>}
      {mine && <View style={{ borderTopWidth: 1, borderColor: c.line, marginHorizontal: -14, padding: 14, paddingBottom: 0, gap: 10 }}><More v={v} b={mine} /></View>}
    </Card>
  );
}
const underWay = (b) => b.trip && !b.waiting;
/** All that run: live those that I look at, the others from the list of the day. */
const every = (v, trips) => { const live = trips.filter(underWay), known = new Set(trips.map((b) => b.trip.id)); return [...live, ...(v.trips ?? []).filter((x) => x.active && !known.has(x.id)).map((x) => ({ id: x.id, busId: x.busId, name: x.busName, line: x.routeName }))]; };
/** Said by hand. The nearest one is on top, for most often it is that one. */
function WhichBus({ v, buses, onClose }) {
  const t = useWords(), { busy, error } = useWaiting(), far = (b) => (v.here && b.lat != null ? metres(v.here, b) : Infinity);
  const list = buses.map((b) => [far(b), b]).sort(([a, x], [b, y]) => (a === b ? x.name.localeCompare(y.name) : a - b));
  return <Sheet title={t.whichBus} lead={t.autoOn} busy={busy} onClose={onClose}><Trouble text={error} /><Rows>{list.map(([m, b], i) => <Row key={b.busId} first={!i} icon="bus-side" title={b.name} sub={b.line ?? v.lineOf(b)?.name} right={m < Infinity ? t.far(m) : ''} chevron={false} onPress={() => !busy && board(b).then((ok) => ok && onClose())} />)}</Rows></Sheet>;
}
function Ride({ ride, bus }) {
  const t = useWords(), { busy, error } = useWaiting(), last = bus?.etas?.at(-1), next = bus?.online ? bus.etas?.[0] : null;
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><Icon name="bus-side" size={30} c="okFg" /><View style={{ flex: 1 }}><T size={18} w={800} c="okFg">{t.onBus}</T><T>{ride.busName}</T>{next && <Hint>{t.next}: {next.name}{next.seconds != null ? `, ${until(t, next.seconds)}` : ''}</Hint>}{last && last !== next && <Hint>{t.arrives}: {t.at(timeAt(bus, last))}</Hint>}</View></View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Btn small kind="plain" icon="logout" busy={busy} label={t.gotOff} onPress={() => notOn('off')} style={{ flex: 1 }} />
        <Btn small kind="quiet" busy={busy} label={t.wrongBus} onPress={() => notOn('wrong')} style={{ flex: 1 }} />
      </View>
      <Trouble text={error} />
    </Card>
  );
}
function Walk({ onClose }) {
  const t = useWords(), walk = usePref('walk') ?? 5;
  return <Sheet title={t.walkSheet} onClose={onClose}><Rows>{WALKS.map((m, i) => <Row key={m} first={!i} title={m ? `${t.n(m)} ${t.minute}` : t.walkNone} chevron={false} right={m === walk ? <Icon name="check" c="accent" /> : null} onPress={() => { setPref({ walk: m }); onClose(); }} />)}</Rows></Sheet>;
}

/** The routes around the rider: when a bus is at the nearest stop, and when it passes on the road beside them. */
function Near({ v, list, onPick }) {
  const t = useWords(), c = useColors();
  // The trip that runs there is chosen with it: the next one at the stop, else the next on the road, else any.
  const tap = (r) => { if (v.route) chooseRoute(r.routeId, v.routes); if (v.own) setPref({ stop: r.stop.id }); onPick((r.atStop ?? r.atRoad)?.bus.trip?.id ?? v.lines.find((l) => l.tripId && keyOf(l) === r.key)?.tripId ?? null); nav.set({ picked: r.key }); };
  return (
    <>
      <Head>{t.nearMe}</Head>
      <Rows>{list.map((r, i) => {
        const near = r.roadWalk < r.walk - 150 && r.roadWalk <= WALKED_M, at = r.atStop?.seconds ?? null;
        return (
          <Pressable key={r.key} accessibilityRole="button" accessibilityState={{ selected: r === v.chosen }} onPress={() => tap(r)} android_ripple={{ color: c.ripple }} style={{ paddingHorizontal: 14, paddingVertical: 12, gap: 3, borderTopWidth: i ? 1 : 0, borderColor: c.line, backgroundColor: r === v.chosen ? c.soft : undefined }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Dot color={r.color} /><T w={600} style={{ flex: 1 }}>{r.name ?? t.noFixed}{r.outgoing ? ` (${t.fromBase})` : ''}</T>{at != null ? <T w={800}>{until(t, at)}</T> : r.planned ? <T w={600} c="muted">{t.at(r.planned)}</T> : null}</View>
            <Hint size={14}>{r.stop.name}, {t.far(r.walk)}{r.walk <= WALKED_M ? `, ${t.n(v.known != null && v.ids.has(r.stop.id) ? v.known : walkMinutes(r.walk))} ${t.minute} ${t.walkThere}` : ''}</Hint>
            {near && <Hint size={14}>{t.passes}: {t.far(r.roadWalk)}{r.atRoad ? `, ${until(t, r.atRoad.seconds)}` : ''}</Hint>}
          </Pressable>
        );
      })}</Rows>
    </>
  );
}
/** Where the rider is: by the phone, or shown on the map. */
function Place({ here }) {
  const t = useWords(), place = here.at;
  return (
    <>
      {here.state === 'denied' || here.state === 'closed' ? <Rows><Row first icon="crosshairs-gps" title={here.state === 'denied' ? t.gpsDenied : t.gpsOff} sub={here.state === 'denied' ? t.gpsDeniedMore : t.gpsOffMore} onPress={() => locate(here)} /></Rows> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn small kind="plain" icon="crosshairs-gps" busy={here.state === 'finding'} label={t.useHere} onPress={() => { if (place && !place.manual) forgetHere(); locate(here); }} style={{ flex: 1 }} />
        <Btn small kind="plain" icon="map-marker" label={t.onMap} onPress={() => goTo('map', { picking: true })} style={{ flex: 1 }} />
      </View>
      {place?.manual && <Hint size={14}>{t.placeSet}</Hint>}
    </>
  );
}
