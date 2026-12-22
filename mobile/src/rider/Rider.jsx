import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, BackHandler, Image, Pressable, StyleSheet, Vibration, View } from 'react-native';
import { Icon, Text } from '../Text.jsx';
import Sheet from '../Sheet.jsx';
import { Button, Notice } from '../ui.jsx';
import { api } from '../api.js';
import { EXPIRED } from '../useLive.js';
import { fmtEta, fmtMetres, fmtTime } from '../format.js';
import { metres } from '../gps.js';
import { pathOf } from '../line.js';
import { c, shadow, themed, useTheme } from '../theme.js';
import { Chip, Empty, Ghosts, Line, useStable } from '../parts.jsx';
import StopPicker from './StopPicker.jsx';
import Welcome from './Welcome.jsx';
import RiderMap from './RiderMap.jsx';
import StopCard from './StopCard.jsx';
import BusCard, { BusRow } from './BusCard.jsx';
import Trips from './Trips.jsx';
import Routes from './Routes.jsx';
import Profile from './Profile.jsx';
import ProfileSetup from './ProfileSetup.jsx';
import { advice, remindAt } from './advice.js';
import { around, walkMinutes } from './near.js';
import { directionAt } from '../campus.js';
import { plannedAt, samePlace } from './lines.js';
import { alertAt, alertNow, allowAlerts, forgetAlerts } from './reminder.js';
import { setNotifyOptions } from '../notify.js';
import { setPrefs, usePrefs } from './prefs.js';
import { useHere } from './useHere.js';
import { useRider } from './useRider.js';
import { useWaitingHere } from './useWaitingHere.js';
import { useAlerts } from '../useAlerts.js';
import WaitingHere from './WaitingHere.jsx';

const TABS = { map: ['map', 'map-outline', 'Live map'], trips: ['calendar-month', 'calendar-month-outline', 'Schedule'], routes: ['routes', 'routes', 'Routes'], me: ['account-circle', 'account-circle-outline', 'Account'] };
const WALKABLE_M = 3000;
const NONE = new Set();

const BUS_NEAR_M = 600; // closer than this, the phone reports its place every 5 s so boarding is noticed

export default function Rider(props) {
  useTheme(); // draw everything again when the look changes
  return usePrefs().ready ? <Home {...props} /> : <Welcome user={props.user} />;
}

function Home({ user, onLogout }) {
  const live = useRider();
  const { me, routes, trips, notices, lineOf, waiting, riders, connected, now, error } = live;
  const prefs = usePrefs();
  const where = useHere();
  const { here } = where;
  const [tab, setTab] = useState('map');
  const [choosing, setChoosing] = useState(false);
  const [picked, setPicked] = useState(null); // the route tapped under "Routes near you"
  const [selected, setSelected] = useState(null); // bus id
  const [follow, setFollow] = useState(null);
  const [look, setLook] = useState(null);
  const [cover, setCover] = useState(300);
  const lookAt = (points) => { setFollow(null); setLook((l) => ({ points, n: (l?.n ?? 0) + 1 })); };

  // At the university only the trips that leave it are shown; anywhere else only the trips going to it. Routes with no trip and the
  // bus you chose stay. While you are on a bus the choice is kept, because the road carries you away from where you got on.
  const riding = useRef(false), mode = useRef(null);
  if (here && !riding.current) mode.current = directionAt(here);
  const { lines, buses } = useMemo(() => {
    const want = mode.current;
    if (!want) return { lines: live.lines, buses: live.buses };
    return {
      lines: live.lines.filter((l) => !l.tripId || !l.direction || l.direction === want),
      buses: live.buses.filter((b) => !b.trip?.direction || b.trip.direction === want || b.busId === selected),
    };
  }, [live.lines, live.buses, mode.current, selected]); // eslint-disable-line

  const nearby = useMemo(() => (here ? around(here, lines, buses, now) : []), [here, lines, buses]); // eslint-disable-line
  // What they tapped, else their own route, else the nearest.
  const mineEntry = nearby.find((r) => r.key === picked) ?? nearby.find((r) => r.routeId === prefs.route);
  // Nothing coming on my own route today? Then the nearest other trip that is running and not yet passed, or still to come, is the one to catch.
  const hasTrip = (r) => !!(r.atStop || r.atRoad || r.planned || r.notStarted);
  const capture = !picked && !(mineEntry && hasTrip(mineEntry)) ? nearby.find(hasTrip) : null;
  const chosen = capture ?? mineEntry ?? nearby[0];
  const ownStop = useMemo(() => [...lines, ...routes].flatMap((l) => l.stops).find((s) => s.id === prefs.stop), [lines, routes, prefs.stop]);
  const own = capture ? undefined : ownStop; // my stop is on a route with nothing coming
  const onlyRoute = capture ? null : prefs.route;
  const stop = own ?? chosen?.stop;
  const everyLine = useMemo(() => [...lines, ...routes], [lines, routes]);
  const ids = useMemo(() => samePlace(stop, everyLine), [stop?.id, everyLine]); // eslint-disable-line
  const walkTo = chosen && (own ?? (chosen.roadWalk < chosen.walk - 150 ? chosen.point : chosen.stop));
  const toStop = here && stop ? metres(here, stop) : null;
  const walkMin = toStop != null && toStop <= WALKABLE_M ? walkMinutes(toStop) : null;
  const walk = walkMin ?? prefs.walk;

  const list = useMemo(() => buses
    .map((b) => ({ ...b, eta: (stop && b.online && b.etas.find((e) => ids.has(e.stopId) && e.seconds != null)) || null }))
    .sort((a, b) => (a.eta?.seconds ?? 1e9) - (b.eta?.seconds ?? 1e9)), [buses, ids]); // eslint-disable-line
  const running = list.filter((b) => (b.trip || b.online) && (!onlyRoute || b.routeId === onlyRoute));
  // The advice is for a bus that can still take you.
  const coming = list.filter((b) => b.eta && b.status !== 'broken' && (!onlyRoute || !own || b.routeId === onlyRoute));
  const next = coming.find((b) => b.status !== 'full') ?? coming[0];
  const after = coming.find((b) => b !== next);
  const waitStop = useRef(null); // the stop where the coming bus is expected, set below
  const getWaitStop = useCallback(() => waitStop.current, []);
  waitStop.current = next?.eta.stopId ?? stop?.id ?? null;
  // Nothing to wait for: no bus is running, or every bus has already passed my stop. "I'm waiting here" is off, and a waiting person is stopped.
  const noBus = !running.length || (!!stop && !coming.length && !chosen?.notStarted);
  const canWait = (me ?? user)?.role === 'student';
  const busNear = !!here && buses.some((b) => b.online && !b.waiting && b.lat != null && metres(here, b) < BUS_NEAR_M);
  const waitHere = useWaitingHere({ here, name: (me ?? user)?.name, studentId: me?.studentId, faculty: !!me?.faculty, getStop: getWaitStop, auto: prefs.autoBoard !== false && canWait, canRide: running.length > 0, busNear });
  const onBus = waitHere.state?.state === 'onboard';
  riding.current = onBus;
  useAlerts({
    buses: buses.map((b) => ({ busId: b.busId, name: b.name, status: b.status, routeId: b.routeId, waiting: !!b.waiting })),
    notices: notices.map((n) => ({ id: n.id, text: n.text, route_id: n.route_id, route_name: n.route_name })),
    mine: waitHere.state ? { state: waitHere.state.state, busName: waitHere.state.busName } : null,
  }, { role: 'student', route: prefs.route, types: { started: prefs.nStarted, problems: prefs.nProblems, notices: prefs.nNotices, boarding: prefs.nBoarding } }, prefs.alerts);
  useEffect(() => { setNotifyOptions({ sound: prefs.sound, vibrate: prefs.vibrate, quiet: prefs.quiet }); }, [prefs.sound, prefs.vibrate, prefs.quiet]);
  useEffect(() => { if (noBus && waitHere.active && waitHere.state?.state !== 'onboard') waitHere.stop(); }, [noBus, waitHere.active, waitHere.state?.state]); // eslint-disable-line
  const planned = stop ? plannedAt(trips, ids, now) : null;
  const tooFar = walkMin > 20; // nobody runs for a bus that far away
  const say = !next ? null : tooFar ? { tone: 'wait', text: 'A long walk. See below when the bus passes the road near you.', go: false } : advice(next.eta.seconds, walk + (prefs.lead ?? 0));
  const bus = list.find((b) => b.busId === selected);

  const ofRoute = (id) => lines.find((l) => l.id === id);
  const main = (bus ? lineOf(bus)?.key : null) ?? (chosen && lines.find((l) => l.id === chosen.routeId && (l.direction === 'outgoing') === chosen.outgoing)?.key)
    ?? ofRoute(prefs.route)?.key ?? ofRoute(routes.find((r) => r.stops.some((s) => s.id === prefs.stop))?.id)?.key ?? lines.at(-1)?.key;

  // First look: this person and where they would walk; without a location, the whole route.
  const looked = useRef('');
  useEffect(() => {
    const line = lines.find((l) => l.key === main);
    if (here && walkTo && looked.current !== 'me') {
      looked.current = 'me';
      const far = metres(here, walkTo) > 5000;
      lookAt(far ? pathOf(line) : [[here.lat, here.lng], [walkTo.lat, walkTo.lng]]);
    } else if (!here && line && !looked.current) { looked.current = 'route'; lookAt(pathOf(line)); }
  }, [!!here, !!walkTo, main]); // eslint-disable-line

  // "Leave now": once for each trip and stop, and never for a bus that is only planned.
  const told = useRef(null);
  const key = say?.go ? `${next.trip?.id ?? next.busId}-${stop.id}` : null;
  const wording = next && stop ? `${next.name} reaches ${stop.name} in about ${fmtEta(next.eta.seconds)}` : '';
  useEffect(() => {
    if (!prefs.alerts || !prefs.nLeave || !key || told.current === key || AppState.currentState !== 'active') return;
    told.current = key;
    alertNow(say.text, wording);
  }, [prefs.alerts, prefs.nLeave, key]); // eslint-disable-line
  // Closed or in the background nothing is received, so Android gets the time to show the alert by itself.
  const plan = useRef(null);
  plan.current = prefs.alerts && prefs.nLeave && next && !tooFar && told.current !== `${next.trip?.id ?? next.busId}-${stop.id}`
    ? { eta: next.eta.seconds, walk: walk + (prefs.lead ?? 0), body: `${next.name} should reach ${stop.name} soon. Open MIU Rider for the exact time.` } : null;
  useEffect(() => {
    forgetAlerts();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') forgetAlerts();
      if (state !== 'background' || !plan.current) return;
      const at = remindAt(plan.current.eta, plan.current.walk);
      if (at) alertAt(at, 'Time to go to your bus', plan.current.body);
    });
    return () => sub.remove();
  }, []);

  // Asked after the location question is answered: Android shows one question at a time.
  const asked = !!here || !!where.error;
  useEffect(() => { if (asked) allowAlerts().catch(() => {}); }, [asked]);

  useEffect(() => { // Back closes what is open first
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (where.picking) where.cancel(); else if (selected) { setSelected(null); setFollow(null); } else if (tab !== 'map') setTab('map'); else return false;
      return true;
    });
    return () => sub.remove();
  }, [tab, selected, where.picking]); // eslint-disable-line

  function setStop(s) {
    if (s) Vibration.vibrate(15);
    const route = routes.find((r) => r.stops.some((x) => x.id === s?.id));
    setPrefs({ stop: s?.id ?? null, ...(s && prefs.route && route ? { route: route.id } : {}) });
  }
  function onStop(s) {
    const here = samePlace(s, everyLine);
    const times = list.map((b) => [b, b.etas.find((e) => here.has(e.stopId))?.seconds]).filter(([b, x]) => b.online && x != null).slice(0, 3).map(([b, x]) => `${b.name}: ${fmtEta(x)}`);
    const later = plannedAt(trips, here, now);
    Alert.alert(s.name, [times.join('\n') || (later ? `Next planned: ${fmtTime(later.at)} (${later.route})` : 'No bus on the way'), waiting[s.id] ? `${waiting[s.id]} waiting here` : ''].filter(Boolean).join('\n'), [
      { text: 'Close', style: 'cancel' },
      here.has(prefs.stop) ? { text: 'Forget my stop', onPress: () => setStop(null) } : { text: 'Set as my stop', onPress: () => { setStop(s); setTab('map'); } },
    ]);
  }
  function openBus(b) {
    setSelected(b.busId); setTab('map');
    if (b.lat != null) setFollow(b.busId);
  }
  function openRoute(id) {
    const line = ofRoute(id);
    setSelected(null); setTab('map');
    setPicked(nearby.find((r) => r.routeId === id)?.key ?? null);
    if (!nearby.length) setPrefs({ route: id });
    if (line) lookAt(pathOf(line));
  }
  const leave = () => Alert.alert('Log out?', undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Log out', onPress: async () => { forgetAlerts(); if (canWait) await api('/waiting', { method: 'POST', body: { stopId: null } }).catch(() => {}); await waitHere.stop(); onLogout(); } },
  ]);

  const mapStop = useStable(onStop), mapBus = useStable(openBus), mapPick = useStable((p) => { looked.current = ''; where.pick(p); }), mapFree = useStable(() => setFollow(null));
  const walked = bus || !walkTo || !here || metres(here, walkTo) > 5000 ? null : walkTo;

  const notice = notices.find((n) => !n.route_id || !prefs.route || n.route_id === prefs.route);
  const etaOf = (b) => ({ value: fmtEta(b.eta.seconds), under: fmtTime(now + b.eta.seconds * 1000) });
  const peek = where.picking ? { over: 'Set your place', title: 'Tap the map where you are' }
    : bus ? { over: `${lineOf(bus)?.name ?? 'Bus'}${bus.eta && stop ? ` · to ${stop.name}` : ''}`, title: bus.name, ...(bus.eta && etaOf(bus)) }
    : stop ? { over: `${own ? 'My stop' : 'Nearest stop'}${next ? ` · ${next.name}` : ''}`, title: stop.name, ...(next ? etaOf(next) : planned && { value: fmtTime(planned.at), under: 'Planned' }) }
    : { over: connected ? 'Welcome' : 'Please wait', title: routes.length ? 'Choose your stop' : 'Loading routes…' };

  // A student must have given the ID (faculty: the phone number) before using the app.
  // (Only when the server knows these fields: an older server has no `studentId` in /me and could not save them.)
  if (me?.role === 'student' && 'studentId' in me && (me.faculty ? !me.phone : !me.studentId)) return <ProfileSetup me={me} onSaved={live.reload} onLogout={leave} />;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {tab !== 'map' && (
        <View style={s.top}><Image source={require('../../assets/mark-student.webp')} style={s.mark} accessibilityLabel="" /><Text style={s.screen}>{TABS[tab][2]}</Text><Live on={connected} /></View>
      )}

      {/* Hidden, not removed, while another tab is open: the map keeps its place. */}
      <View style={[{ flex: 1 }, tab !== 'map' && { display: 'none' }]}>
        <RiderMap active={tab === 'map'} lines={lines} trips={trips} main={main} lineOf={lineOf} buses={buses} selected={selected} follow={follow} onFollowEnd={mapFree} me={here} walkTo={walked}
          mine={own ? ids : NONE} waiting={waiting} picking={where.picking} onPick={mapPick} onStop={mapStop} onBus={mapBus} look={look} cover={cover} />
        <Pressable accessibilityRole="search" accessibilityLabel="Search a stop or route" style={({ pressed }) => [s.search, pressed && { backgroundColor: c.soft }]} onPress={() => setChoosing(true)}>
          <Icon name="magnify" size={24} color={c.dark} />
          <Text style={[s.searchText, own && { color: c.text }]} numberOfLines={1}>{own ? own.name : 'Where do you get on?'}</Text>
          <Live on={connected} />
        </Pressable>
        <Sheet rest={where.picking ? 'peek' : 'mid'} again={`${selected}-${look?.n}`} onCover={setCover} peek={onBus && !where.picking && !bus ? (
          <View style={s.peek}>
            <View style={s.onBusIcon}><Icon name="bus-side" size={24} color="#fff" /></View>
            <View style={{ flex: 1 }}><Text style={s.peekTitle} numberOfLines={1}>You are on {waitHere.state.busName ?? 'the bus'}</Text><Text style={s.peekLabel} numberOfLines={1}>Counted on the bus automatically{riders.onboard[waitHere.state.busId]?.count ? ` · ${riders.onboard[waitHere.state.busId].count} on board` : ''}</Text></View>
          </View>
        ) : (
          <View style={s.peek}>
            <View style={{ flex: 1 }}><Text style={s.peekLabel} numberOfLines={1}>{peek.over}</Text><Text style={s.peekTitle} numberOfLines={1}>{peek.title}</Text></View>
            {!!peek.value && <View style={{ alignItems: 'flex-end' }}><Text style={s.peekValue}>{peek.value}</Text><Text style={s.peekLabel}>{peek.under}</Text></View>}
          </View>
        )}>
          {error === EXPIRED ? <><Notice>{error}</Notice><Button title="Log in again" onPress={onLogout} /></>
            : !!error && <Notice tone="wait">{live.saved ? 'No connection. You see the last saved routes and times. ' : ''}{error}</Notice>}
          {/* First in the panel, also while a bus is open: the button must never be hidden below something else. */}
          {canWait && <WaitingHere here={here} locationError={where.error} wait={waitHere} riders={riders} buses={buses} noBus={noBus} />}
          {bus ? (
            <BusCard bus={bus} route={lineOf(bus)} now={now} mine={ids} following={follow === bus.busId}
              onFollow={() => setFollow(follow === bus.busId ? null : bus.busId)} onClose={() => { setSelected(null); setFollow(null); }} onStop={onStop} />
          ) : (
            <>
              {capture && <Notice tone="wait">{mineEntry ? 'No trip on your route now. ' : ''}Nearest trip: {capture.name}{capture.outgoing ? ' · from university' : ''}{capture.notStarted && !capture.atStop ? '. Its driver has not started yet.' : '.'}</Notice>}
              {!nearby.some(hasTrip) && !!nearby.length && <Notice tone="wait">Today no upcoming or ongoing trip on your route.</Notice>}
              {stop && !onBus && <StopCard stop={stop} ids={ids} own={!!own} bus={next} color={lineOf(next)?.color ?? c.accent} now={now} after={after} say={say} planned={planned} walkMin={walkMin} waiting={waiting} canWait={canWait} onForget={() => setStop(null)} />}
              {notice && <Pressable accessibilityRole="button" onPress={() => setTab('trips')}><View style={s.news}><Icon name="bullhorn" size={20} color={c.warnText} /><Text style={s.newsText} numberOfLines={3}>{notice.text}</Text></View></Pressable>}

              <View style={s.headRow}>
                <Text style={s.heading}>Routes near you</Text>
                <Chip icon="crosshairs-gps" title="Find me" onPress={() => { if (here) lookAt([[here.lat, here.lng]]); looked.current = ''; where.follow(true); }} />
                <Chip icon="gesture-tap" title="On map" onPress={where.choose} />
              </View>
              {!!where.error && <Text style={s.muted}>{where.error}</Text>}
              {!here && !where.error && <Ghosts n={1} />}
              {nearby.filter((r, i) => i < 2 || hasTrip(r) || r.key === chosen?.key).slice(0, 4).map((r) => (
                <Pressable key={r.key} accessibilityRole="button" accessibilityState={{ selected: r.key === chosen?.key }} style={[s.near, r.key === chosen?.key && s.nearOn]}
                  onPress={() => { setPicked(r.key); if (prefs.route) setPrefs({ route: r.routeId }); if (prefs.stop) setPrefs({ stop: r.stop.id }); lookAt(pathOf(ofRoute(r.routeId))); }}>
                  <View style={[s.stripe, { backgroundColor: r.color }]} />
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={s.nearName} numberOfLines={1}>{r.name}{r.outgoing ? ' · from university' : ''}</Text>
                    <Line icon="bus-stop">{r.stop.name} · {r.walk <= WALKABLE_M ? `${walkMinutes(r.walk)} min walk` : fmtMetres(r.walk)}</Line>
                    {(r.atRoad || r.roadWalk < r.walk - 150) && <Line icon="road-variant">Road {fmtMetres(r.roadWalk)} away{r.atRoad ? ` · passes in ${fmtEta(r.atRoad.seconds)}` : ''}</Line>}
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={[s.nearTime, !r.atStop && { color: c.muted, fontSize: 15 }]}>{r.atStop ? fmtEta(r.atStop.seconds) : r.planned ? fmtTime(r.planned) : 'No bus'}</Text>
                    {!r.atStop && !!r.planned && <Text style={s.muted}>planned</Text>}
                  </View>
                </Pressable>
              ))}

              <Text style={s.heading}>Buses on the way</Text>
              {!running.length && <Empty icon="bus-side" title={prefs.route ? 'No bus on your route now' : 'No bus is running now'} text="Buses appear here as soon as a driver starts." />}
              {running.map((b) => <BusRow key={b.busId} bus={b} route={lineOf(b)} onPress={() => openBus(b)} />)}
            </>
          )}
        </Sheet>
      </View>
      {tab === 'trips' && <Trips today={trips} notices={notices} buses={buses} prefs={prefs} mine={own ? ids : NONE} now={now} loading={!me && !live.saved && !error} onRefresh={live.reload} onShow={(t) => { const b = buses.find((x) => x.busId === t.busId); if (b) openBus(b); }} />}
      {tab === 'routes' && <Routes routes={routes} mine={own ? ids : NONE} loading={!me && !live.saved && !error} onRefresh={live.reload} prefs={prefs} buses={buses} onStop={onStop} onShow={openRoute} />}
      {tab === 'me' && <Profile user={me ?? user} prefs={prefs} routes={routes} stop={own} connected={connected} onForgetStop={() => setStop(null)} onLogout={leave} onChooseStop={() => setChoosing(true)} onSaved={live.reload} />}
      <StopPicker open={choosing} routes={routes} here={here} mine={own ? ids : NONE} onClose={() => setChoosing(false)}
        onPick={(x) => { setSelected(null); setTab('map'); setPicked(null); if (x && prefs.route && !routes.find((r) => r.id === prefs.route)?.stops.some((y) => metres(x, y) <= 80)) setPrefs({ route: null }); setStop(x); if (x) lookAt([[x.lat, x.lng]]); else if (here) lookAt([[here.lat, here.lng]]); }} />

      <View style={s.tabs}>
        {Object.entries(TABS).map(([id, [full, thin, label]]) => (
          <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: tab === id }} style={s.tab} onPress={() => setTab(id)}>
            <View style={[s.tabIcon, { backgroundColor: tab === id ? c.tint : c.card }]}><Icon name={tab === id ? full : thin} size={23} color={tab === id ? c.dark : c.muted} /></View>
            <Text style={[s.tabText, tab === id && { color: c.dark }]}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const Live = ({ on }) => <View style={[s.live, { backgroundColor: on ? c.okBg : c.badBg }]}><View style={[s.dot, { backgroundColor: on ? c.accent : c.bad }]} /><Text style={{ color: on ? c.okText : c.badText, fontSize: 12, fontWeight: '700' }}>{on ? 'Live' : 'Offline'}</Text></View>;

const s = themed(() => StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: c.card, borderBottomWidth: 1, borderColor: c.line },
  mark: { width: 42, height: 42, marginVertical: -4 },
  screen: { flex: 1, fontSize: 24, fontWeight: '800', color: c.text },
  live: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 5 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  search: { position: 'absolute', top: 12, left: 12, right: 12, height: 54, borderRadius: 27, backgroundColor: c.card, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 16, paddingRight: 10, ...shadow, elevation: 6 },
  searchText: { flex: 1, fontSize: 16, fontWeight: '600', color: c.muted },
  muted: { color: c.muted, fontSize: 13 },
  peek: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  onBusIcon: { width: 46, height: 46, borderRadius: 23, backgroundColor: c.go, alignItems: 'center', justifyContent: 'center' },
  peekLabel: { color: c.muted, fontSize: 12, fontWeight: '600' },
  peekTitle: { color: c.text, fontSize: 19, fontWeight: '800' },
  peekValue: { color: c.dark, fontSize: 24, fontWeight: '800' },
  news: { flexDirection: 'row', gap: 10, backgroundColor: c.warnBg, borderRadius: 14, padding: 12 },
  newsText: { flex: 1, color: c.warnText, lineHeight: 20 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  heading: { flex: 1, fontSize: 17, fontWeight: '800', color: c.text },
  near: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.card, borderRadius: 18, borderWidth: 2, borderColor: c.card, padding: 12 },
  nearOn: { borderColor: c.accent },
  stripe: { width: 6, alignSelf: 'stretch', borderRadius: 3 },
  nearName: { fontSize: 16, fontWeight: '800', color: c.text },
  nearTime: { fontSize: 18, fontWeight: '800', color: c.dark },
  tabs: { flexDirection: 'row', backgroundColor: c.card, borderTopWidth: 1, borderColor: c.line, paddingVertical: 6 },
  tab: { flex: 1, minHeight: 50, alignItems: 'center', justifyContent: 'center', gap: 2 },
  tabIcon: { paddingHorizontal: 18, paddingVertical: 3, borderRadius: 16 },
  tabText: { color: c.muted, fontSize: 12, fontWeight: '600' },
}));
