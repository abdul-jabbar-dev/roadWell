import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, BackHandler, Image, Linking, Pressable, StyleSheet, View } from 'react-native';
import { Icon, Text } from './Text.jsx';
import { useKeepAwake } from 'expo-keep-awake';
import * as Battery from 'expo-battery';
import BusMap from './BusMap.jsx';
import Sheet from './Sheet.jsx';
import Schedule from './Schedule.jsx';
import Account, { openBattery } from './Account.jsx';
import { MyRide, ChooseRide, BusStatus, Reports, Stops } from './Ride.jsx';
import { api } from './api.js';
import { useLive, EXPIRED } from './useLive.js';
import { useTracking, askPermissions, start, pause, endTrip, upload, restart, halt, resume, noteTrip } from './tracking.js';
import { Button, Card, Pill, Notice } from './ui.jsx';
import { STATUS, NEAR_M, nearestBus } from './ride.js';
import { locate, measure, pathOf, stopsAt } from './line.js';
import { fmtTime, fmtEta, fmtMetres, kmh } from './format.js';
import { MAX_ERROR_M, metres } from './gps.js';
import { c, themed, useTheme } from './theme.js';
import { Line } from './parts.jsx';
import Riders from './Riders.jsx';
import { useAlerts } from './useAlerts.js';
import Tester from './Tester.jsx';
import { tester, useTester } from './tester.js';
import { t as tr, digits } from './i18n.js';
import { useLang } from './useLang.js';

const TABS = { ride: ['bus', 'bus-side', 'My ride'], schedule: ['calendar-month', 'calendar-month-outline', 'Schedule'], account: ['account-circle', 'account-circle-outline', 'Account'] }; // the words are translated where they are shown
const SNAP_M = 25; // this close to the road, the bus is drawn on it
function KeepAwake() { useKeepAwake(); return null; }

function gpsProblem(g) {
  if (g.problem === 'fake') return tr('A fake-location app is on. Turn it off to share the real position.');
  if (g.problem === 'searching') return tr('Searching for GPS… Move near a window or outside. It continues by itself.');
  if (g.problem === 'rough') return tr('Weak GPS: ±{m} m, need {need} m or better. Keep the phone near a window or outside.', { m: Math.round(g.rough ?? 0), need: MAX_ERROR_M });
  return null;
}

export default function Driver({ user, onLogout }) {
  useLang(); // draw everything again when the language changes
  useTheme(); // and when the look changes
  const { me, routes, trips, notices, buses, connected, waiting, riders, reload, reconnect, error: liveError } = useLive();
  const [tab, setTab] = useState('ride');
  const t = useTracking();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saver, setSaver] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [awake, setAwake] = useState(true); // the app is on the screen

  useEffect(() => {
    const check = () => {
      resume().then(restart).then(upload).catch(() => {}); // after a phone restart: go on, and send what waits
      Battery.isBatteryOptimizationEnabledAsync().then(setSaver).catch(() => {});
    };
    check();
    const sub = AppState.addEventListener('change', (s) => { setAwake(s === 'active'); if (s === 'active') { setNow(Date.now()); check(); } });
    const timer = setInterval(() => { if (AppState.currentState === 'active') setNow(Date.now()); }, 5000); // for "x s ago" and buses going silent
    return () => { sub.remove(); clearInterval(timer); };
  }, []);

  useEffect(() => { // Back returns to the ride first; then Android puts the app in the background
    const sub = BackHandler.addEventListener('hardwareBackPress', () => tab !== 'ride' && (setTab('ride'), true));
    return () => sub.remove();
  }, [tab]);

  const tt = useTester();
  const draw = useMemo(() => (me?.developer && tt.on && tt.mode === 'drawn' ? { on: tt.drawing, points: tt.drawn.points, onAdd: tester.addPoint } : null), [!!me?.developer, tt.on, tt.mode, tt.drawing, tt.drawn]); // eslint-disable-line
  const busId = me?.bus?.id;
  const view = buses.find((b) => b.busId === busId);
  const trip = view?.trip && String(view.trip.id) !== t.ending ? view.trip : null; // ended here, the server does not know yet
  useEffect(() => { if (view && connected) noteTrip(trip?.id ?? null); }, [trip?.id, !!view, connected]);

  // Draw our own bus from this phone's GPS: it is newer than the server's echo.
  const mine = useMemo(() => view && { ...view, ...(t.sharing && t.fix ? { lat: t.fix.lat, lng: t.fix.lng, heading: t.fix.heading ?? view.heading, speed: t.fix.speed, waiting: false } : {}) }, [view, t.sharing, t.fix]);
  const others = useMemo(() => buses.filter((b) => b.busId !== busId).map((b) => ({ ...b, path: trips.find((x) => x.id === b.trip?.id)?.path, online: b.online && now - b.seenAt < 60_000 })), [buses, trips, busId, now]);
  const route = useMemo(() => {
    const r = routes.find((x) => x.id === (view?.routeId ?? me?.bus?.route_id));
    // The admin may have changed the stops or the road for this trip only.
    const own = trips.find((x) => x.id === trip?.id);
    return own ? { name: own.routeName, color: own.color, stops: own.stops, path: own.path ?? (own.custom ? null : r?.[own.direction === 'outgoing' ? 'back' : 'path']), custom: own.custom, note: own.note } : r;
  }, [routes, trips, view?.routeId, me?.bus?.route_id, trip?.id]);

  const [preview, setPreview] = useState(null); // the route being chosen
  const shown = useMemo(() => {
    if (trip || !preview) return route;
    const r = preview.route;
    return preview.direction === 'outgoing' ? { ...r, stops: [...r.stops].reverse(), path: r.back ?? null } : r;
  }, [route, preview, trip?.id]);
  const line = useMemo(() => {
    const points = pathOf(shown), cum = measure(points);
    return { line: points, cum, stops: points.length > 1 ? stopsAt(points, cum, shown.stops) : [] };
  }, [shown]);

  // Where the bus is along its route. Worked out on the phone, so it is as fresh as the GPS.
  const near = useRef(null);
  useEffect(() => { near.current = null; }, [trip?.id, line]);
  const driving = !!trip && mine?.lat != null && !mine.waiting;
  const here = useMemo(() => {
    if (!driving || line.line.length < 2) return null;
    const p = locate(line.line, line.cum, [mine.lat, mine.lng], { near: near.current });
    if (p.off <= 100) near.current = p.at;
    return p;
  }, [driving, line, mine?.lat, mine?.lng]);
  const joined = view?.done?.[0];
  const joinedAt = useMemo(() => (joined && line.line.length > 1 ? locate(line.line, line.cum, joined).at : null), [joined?.join(), line]);
  const distances = line.stops.map((at) => (here ? at - here.at : 0));
  const nextIndex = shown?.stops.findIndex((x) => x.id === view?.etas?.[0]?.stopId) ?? -1;
  const toNext = here && nextIndex >= 0 ? Math.max(0, distances[nextIndex]) : null;
  const nextAt = nextIndex >= 0 ? line.stops[nextIndex] : null;
  const road = useMemo(() => ({ line: line.line, cum: line.cum, here, joinedAt, nextAt }), [line, here, joinedAt, nextAt]);
  const drawn = useMemo(() => (here && here.off <= SNAP_M ? { ...mine, lat: here.point[0], lng: here.point[1] } : mine), [mine, here]);
  const nearest = nearestBus(mine, others, metres);
  const left = here ? line.cum.at(-1) - here.at : null;
  const [cover, setCover] = useState(90);

  const act = (fn) => async () => {
    setError(''); setBusy(true);
    try { await fn(); } catch (e) { setError(e.message); }
    setBusy(false);
  };
  const paused = !!trip && !t.sharing && !view.waiting;
  const startRide = act(() => start(route?.name, trip.id, paused));
  const reconnectNow = act(async () => { await reconnect(); await start(route?.name, trip?.id, true); });
  const resumeRide = act(async () => {
    await askPermissions();
    const { id } = await api('/driver/resume', { method: 'POST' });
    reload();
    await start(me.resume.routeName, id, true);
  });

  // Positions and actions saved without internet: keep trying, also when the GPS is off (paused or ended).
  useEffect(() => {
    if (!t.pending) return;
    upload();
    const timer = setInterval(upload, 10_000);
    // Everything is sent: ask once for the newest state (not every 10 s, which costs data on a weak connection).
    return () => { clearInterval(timer); if (connected) reload(); };
  }, [!!t.pending, connected]); // eslint-disable-line

  const takeRide = (ride) => act(async () => {
    await askPermissions(); // before the trip exists, so a "no" leaves nothing behind
    const { id } = await api('/driver/trips', { method: 'POST', body: ride });
    reload();
    await start(routes.find((r) => r.id === ride.route_id)?.name, id);
  })();
  const confirmCancel = () => Alert.alert(tr('Cancel this ride?'), tr('The bus becomes free again.'), [
    { text: tr('Keep'), style: 'cancel' },
    { text: tr('Cancel ride'), style: 'destructive', onPress: act(() => endTrip(trip.id, { finished: false })) },
  ]);
  const confirmEnd = () => Alert.alert(tr('End this trip?'), left != null && left > 100 ? tr('You are still {dist} from the last stop. For a short stop use Pause. An ended trip can be resumed for 3 hours.', { dist: fmtMetres(left) }) : tr('Students and the admin will see the bus as offline.'), [
    { text: tr('Cancel'), style: 'cancel' },
    { text: tr('End trip'), style: 'destructive', onPress: act(async () => { await endTrip(trip?.id); reload(); }) },
  ]);
  const loginAgain = act(async () => { if (t.sharing) await halt(); await onLogout(); });
  const confirmLogout = () => Alert.alert(tr('Log out?'), t.sharing ? tr('Location sharing will stop.') : undefined, [
    { text: tr('Cancel'), style: 'cancel' },
    { text: tr('Log out'), onPress: act(async () => { if (t.sharing) await halt(); await onLogout(); }) },
  ]);

  const ago = t.sentAt ? Math.max(0, Math.round((now - t.sentAt) / 1000)) : null;
  const live = t.sharing && ago != null && ago < 20 && !t.error;
  const next = view?.etas?.[0];
  const last = view?.etas?.at(-1);
  const minutes = view?.delaySec == null ? null : Math.round(view.delaySec / 60);
  const delay = minutes == null ? null : Math.abs(minutes) < 2 ? { value: tr('On time'), label: tr('Timetable') } : { value: fmtEta(Math.abs(view.delaySec)), label: minutes > 0 ? tr('Late') : tr('Early') };
  const problem = gpsProblem(t);

  const silent = t.sharing && !problem && t.fixAt && now - t.fixAt > 20_000; // the phone gives no position at all
  const offline = t.sharing && (!!t.error || silent) && t.error !== EXPIRED;
  const message = error || (offline ? null : t.error || liveError); // shown through tr(): EXPIRED must stay as it is to be recognised
  const shownStatus = t.pendingStatus === undefined ? view?.status : t.pendingStatus; // said, maybe not sent yet
  const broken = shownStatus === 'broken';
  const status = STATUS[shownStatus];
  const arriving = toNext != null && toNext <= NEAR_M;
  const ahead = (view?.etas ?? []).reduce((n, e) => n + (waiting[e.stopId] ?? 0), 0);
  // A short buzz when someone new starts waiting further on: no need to look at the screen.
  const before = useRef(ahead);
  useEffect(() => { before.current = ahead; }, [ahead]); // eslint-disable-line
  useAlerts({
    buses: [],
    notices: notices.map((n) => ({ id: n.id, text: n.text, route_id: n.route_id, route_name: n.route_name })),
    waitingAhead: t.sharing ? ahead : 0,
    onboard: t.sharing ? riders.onboard[busId]?.count ?? 0 : 0,
  }, { role: 'driver' });

  // What is wrong, in one line: [icon, words]. It stays in sight above the map.
  const trouble = !t.sharing ? null
    : offline ? [silent ? 'satellite-variant' : 'wifi-off', silent ? tr('No GPS. Check that Location is on.') : tr('No internet. Keep driving, the trip is saved.')]
    : message ? ['alert', tr(message)]
    : problem ? ['satellite-variant', problem]
    : !t.fix ? ['satellite-variant', tr('Finding your position…')]
    : view?.offRoute ? ['call-split', tr('Off route. Follow the red line back.')] : null;
  const planned = shown?.stops[nextIndex]?.at;
  let peek;
  if (t.sharing) {
    peek = (
      <View style={s.figures}>
        <Figure value={digits(kmh(t.fix?.speed))} label={tr('km/h')} big />
        <Figure value={delay?.value ?? '—'} label={delay?.label ?? tr('Timetable')} color={view?.delaySec > 300 ? c.bad : c.accent} />
        <Figure value={last?.seconds != null ? fmtTime(now + last.seconds * 1000) : '—'} label={last ? `${trip?.direction === 'outgoing' ? tr('Last stop') : tr('University')} · ${fmtEta(last.seconds)}` : tr('Arrival')} wide />
        <View style={[s.statusIcon, { backgroundColor: status?.bg ?? c.bg }]}><Icon name={status?.glyph ?? 'seat-outline'} size={24} color={status?.fg ?? c.muted} /></View>
      </View>
    );
  } else if (trip) peek = <Peek label={paused ? tr('Trip paused') : trip.self ? tr('You chose this ride') : tr('Your ride is assigned')} title={route?.name ?? tr('Your ride')} value={fmtTime(trip.startAt)} />;
  else peek = <Peek label={me ? tr('No ride assigned to you') : tr('Please wait')} title={me?.resume ? tr('Resume or choose a ride') : me ? tr('Choose your ride') : tr('Loading your ride…')} />;
  const choosing = me && !trip && !t.sharing && !!view === !!me.bus;

  return (
    <View style={{ flex: 1 }}>
      {t.sharing && <KeepAwake />}
      {t.sharing ? (
        <View style={s.drive}>
          <View style={s.top}>
            <Icon name="bus" size={17} color="#bfe0d2" />
            <Text style={s.driveBus} numberOfLines={1}>{[route?.name, me?.bus?.name].filter(Boolean).join(' · ') || tr('Trip running')}</Text>
            <View style={s.live}><View style={[s.liveDot, { backgroundColor: live ? '#4ade80' : '#fabf28' }]} /><Text style={s.liveText}>{offline ? tr('Offline') : live ? tr('Live') : t.fix ? tr('Sending…') : tr('No GPS yet')}</Text></View>
          </View>
          <View style={s.nextRow}>
            <View style={{ flex: 1 }}>
              <Text style={[s.nextLabel, arriving && !broken && { color: '#fabf28' }]}>{broken ? tr('TRIP STOPPED') : arriving ? tr('ARRIVING') : tr('NEXT STOP')}{!broken && toNext != null ? ` · ${fmtMetres(toNext)}` : ''}</Text>
              <Text style={s.nextName} numberOfLines={2}>{broken ? tr('Bus is broken') : next?.name ?? route?.name ?? tr('Finding the next stop…')}</Text>
              {!broken && !!planned && <Text style={s.nextPlan}>{tr('Planned {time}', { time: fmtTime(planned) })}</Text>}
            </View>
            {!broken && (
              <View style={{ alignItems: 'flex-end', gap: 6 }}>
                {next?.seconds != null && <Text style={s.nextEta}>{fmtEta(next.seconds)}</Text>}
                {!!next && !!waiting[next.stopId] && <View style={s.wait}><Icon name="human-greeting-variant" size={17} color="#0d3b35" /><Text style={s.waitText}>{tr('{n} waiting', { n: waiting[next.stopId] })}</Text></View>}
              </View>
            )}
          </View>
          {trouble && (
            <View style={s.trouble} accessibilityLiveRegion="polite">
              <Icon name={trouble[0]} size={20} color={c.warnText} /><Text style={s.troubleText} numberOfLines={3}>{trouble[1]}</Text>
              {offline && <Pressable accessibilityRole="button" hitSlop={8} disabled={busy} onPress={reconnectNow} style={s.again}><Text style={s.againText}>{busy ? tr('Trying…') : tr('Reconnect')}</Text></Pressable>}
              {message === EXPIRED && <Pressable accessibilityRole="button" hitSlop={8} disabled={busy} onPress={loginAgain} style={s.again}><Text style={s.againText}>{tr('Log in')}</Text></Pressable>}
            </View>
          )}
        </View>
      ) : (
        <View style={s.head}>
          <Image source={require('../assets/mark-driver.webp')} style={s.mark} accessibilityLabel="" />
          <View style={{ flex: 1 }}>
            <Text style={s.bus} numberOfLines={1}>{tab !== 'ride' ? tr(TABS[tab][2]) : tr('Hello, {name}', { name: (me ?? user)?.name?.split(' ')[0] ?? tr('driver') })}</Text>
            <Text style={s.muted} numberOfLines={1}>{trip && me?.bus ? `${me.bus.name} · ${me.bus.plate}` : tr('Manarat International University')}</Text>
          </View>
          <View><Pill tone={connected ? 'ok' : 'bad'}>{connected ? tr('Connected') : tr('Connecting…')}</Pill></View>
        </View>
      )}

      {/* Hidden, not removed, while another tab is open: the map keeps its place. */}
      <View style={[{ flex: 1 }, tab !== 'ride' && { display: 'none' }]}>
        <BusMap active={awake && tab === 'ride'} route={shown} road={road} trail={t.trail} mine={drawn} others={others} cover={cover} draw={draw} />
        <Sheet rest={t.sharing ? 'peek' : 'mid'} onCover={setCover} peek={peek}>
          {me?.developer && <Tester line={line} />}
          {!!message && !t.sharing && <Notice>{tr(message)}</Notice>}
          {message === EXPIRED && !t.sharing && <Button title={tr('Log in again')} onPress={loginAgain} />}
          {t.finished && !t.sharing && !trip && <Notice tone="ok">{tr('Trip finished. Location sharing is off.')}</Notice>}
          {route?.custom && <Notice tone="wait">{route.note ? tr('The route is changed for this trip: {note}. Follow the line on the map.', { note: route.note }) : tr('The route is changed for this trip. Follow the line on the map.')}</Notice>}

          {t.sharing && (
            <>
              {t.pending > 1 && <Line icon="cloud-upload-outline" color={c.warnText} strong>{tr('{n} records saved on this phone, sent when there is internet', { n: t.pending })}</Line>}
              {view && <BusStatus bus={{ ...view, status: shownStatus }} now={now} onError={setError} />}
              {trip && <Riders riders={riders} busId={me?.bus?.id} />}
              {broken && <Notice>{tr('Students see that this bus is broken. Tap “Broken” again when it is fixed.')}</Notice>}
              {view && trip && <Reports view={view} onError={setError} />}
              <View style={s.pair}>
                {trip && !offline && <View style={{ flex: 1 }}><Button kind="pause" icon="pause" title={tr('Pause')} busy={busy} onPress={act(pause)} /></View>}
                <View style={{ flex: 1 }}><Button kind="stop" icon="stop" title={tr('End trip')} busy={busy} onPress={confirmEnd} /></View>
              </View>
              {trip && shown && view && <Stops route={shown} view={view} distances={distances} waiting={waiting} ahead={ahead} now={now} />}
              <View style={s.info}>
                <Info icon="map-marker-distance" label={tr('Distance left')} value={fmtMetres(left)} />
                <Info icon="bus-side" label={tr('Nearest bus within {km} km', { km: NEAR_M / 1000 })} value={nearest ? `${nearest.bus.name} · ${fmtMetres(nearest.metres)}` : tr('None')} />
                <Info icon="satellite-variant" label={tr('GPS accuracy')} value={t.fix ? `±${tr('{n} m', { n: Math.round(t.fix.accuracy) })}` : '—'} />
                <Info icon="cloud-upload-outline" label={tr('Last sent')} value={ago == null ? '—' : ago < 5 ? tr('Just now') : tr('{n} s ago', { n: ago })} last />
              </View>
            </>
          )}

          {!t.sharing && trip && me?.bus && (
            <>
              <Button icon="play" title={paused ? tr('Resume trip') : tr('Start this ride')} busy={busy} onPress={startRide} />
              {paused && <Notice tone="wait">{tr('The trip is paused. Students see the bus as offline until you resume.')}</Notice>}
              {paused && <Button kind="stop" icon="stop" title={tr('End trip')} onPress={confirmEnd} />}
              <MyRide paused={paused} trip={trip} route={route} bus={me.bus} now={now} />
              {!paused && !!shown?.stops[0] && <Button kind="ghost" icon="directions" title={tr('Directions to the first stop')} onPress={() => Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${shown.stops[0].lat},${shown.stops[0].lng}&travelmode=driving`).catch(() => {})} />}
              {trip.self && !paused && <Button kind="ghost" icon="close" title={tr('Cancel this ride')} onPress={confirmCancel} />}
            </>
          )}
          {!t.sharing && t.pending > 0 && <Notice tone="wait">{t.ending ? `${tr('The trip has ended on this phone.')} ` : ''}{t.pending > 1 ? tr("{n} saved records will be sent as soon as there is internet. Do not clear the app's data.", { n: t.pending }) : tr("{n} saved record will be sent as soon as there is internet. Do not clear the app's data.", { n: t.pending })}</Notice>}
          {choosing && me.resume && !t.ending && (
            <Card>
              <Text style={s.resumeLabel}>{tr('UNFINISHED TRIP')}</Text>
              <Text style={s.peekTitle}>{me.resume.routeName}</Text>
              <Text style={s.muted}>{tr('{bus} · ended {time}, before the last stop', { bus: me.resume.busName, time: fmtTime(me.resume.endedAt) })}</Text>
              <Button icon="refresh" title={tr('Resume this trip')} busy={busy} onPress={resumeRide} />
            </Card>
          )}
          {choosing && <ChooseRide me={me} routes={routes} buses={buses} busy={busy} onStart={takeRide} onPreview={setPreview} />}
          {saver && (
            <Pressable accessibilityRole="button" onPress={openBattery} style={({ pressed }) => [s.saver, pressed && { opacity: 0.7 }]}>
              <Icon name="battery-alert" size={24} color={c.warnText} />
              <View style={{ flex: 1 }}><Text style={s.saverTitle}>{tr('Battery saving is on')}</Text><Text style={s.saverText}>{tr('The GPS may stop when the screen is off. Tap to fix.')}</Text></View>
              <Icon name="chevron-right" color={c.warnText} />
            </Pressable>
          )}
        </Sheet>
      </View>
      {tab === 'schedule' && <Schedule trips={trips} notices={notices} buses={buses} now={now} loading={!me && !liveError} onRefresh={reload} />}
      {tab === 'account' && <Account user={me ?? user} saver={saver} connected={connected} onLogout={confirmLogout} />}

      <View style={s.tabs}>
        {Object.entries(TABS).map(([key, [full, thin, label]]) => (
          <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: tab === key }} style={s.tab} onPress={() => setTab(key)}>
            <View style={[s.tabIcon, { backgroundColor: tab === key ? c.tint : c.card }]}><Icon name={tab === key ? full : thin} size={23} color={tab === key ? c.dark : c.muted} /></View>
            <Text style={[s.tabText, tab === key && { color: c.dark }]}>{tr(label)}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const Figure = ({ value, label, color = c.text, big, wide }) => (
  <View style={{ flex: wide ? 1.5 : 1 }}>
    <Text style={[s.figure, { color }, big && { fontSize: 26, lineHeight: 28 }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    <Text style={s.figureLabel} numberOfLines={1}>{label}</Text>
  </View>
);
const Info = ({ icon, label, value, last }) => (
  <View style={[s.infoRow, last && { borderBottomWidth: 0 }]}><Icon name={icon} size={19} color={c.dark} /><Text style={{ color: c.muted, flex: 1 }} numberOfLines={1}>{label}</Text><Text style={s.infoValue} numberOfLines={1}>{value}</Text></View>
);

/** The always visible part of the panel. */
function Peek({ label, title, value }) {
  return (
    <View style={s.peek}>
      <View style={{ flex: 1 }}><Text style={s.peekLabel} numberOfLines={1}>{label}</Text><Text style={s.peekTitle} numberOfLines={1}>{title}</Text></View>
      {!!value && <Text style={s.peekValue}>{value}</Text>}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: c.card, borderBottomWidth: 1, borderColor: c.line },
  mark: { width: 44, height: 44 },
  bus: { fontSize: 20, fontWeight: '800', color: c.text },
  muted: { color: c.muted, fontSize: 12 },
  // While driving everything here is read at a glance, from an arm's length away.
  drive: { backgroundColor: c.deep, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12, gap: 6 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  driveBus: { flex: 1, color: '#bfe0d2', fontSize: 14, fontWeight: '600' },
  live: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#ffffff1f', borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4 },
  liveDot: { width: 8, height: 8, borderRadius: 4 },
  liveText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  nextRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  nextLabel: { color: '#bfe0d2', fontSize: 13, fontWeight: '700' },
  nextName: { color: '#fff', fontSize: 25, lineHeight: 30, fontWeight: '800' },
  nextPlan: { color: '#bfe0d2', fontSize: 13 },
  nextEta: { color: '#fff', fontSize: 30, lineHeight: 34, fontWeight: '800' },
  wait: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#fabf28', borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4 },
  waitText: { color: '#0d3b35', fontSize: 14, fontWeight: '800' },
  trouble: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.warnBg, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 9, marginTop: 4 },
  troubleText: { flex: 1, color: c.warnText, fontWeight: '600', lineHeight: 19 },
  again: { minHeight: 40, justifyContent: 'center', backgroundColor: c.warnText, borderRadius: 12, paddingHorizontal: 12 },
  againText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  figures: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  figure: { fontSize: 18, lineHeight: 28, fontWeight: '800' },
  figureLabel: { color: c.muted, fontSize: 12, fontWeight: '600' },
  statusIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  pair: { flexDirection: 'row', gap: 10 },
  saver: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.warnBg, borderRadius: 16, padding: 14 },
  saverTitle: { color: c.warnText, fontWeight: '800', fontSize: 15 },
  saverText: { color: c.warnText, fontSize: 13 },
  info: { backgroundColor: c.card, borderRadius: 16, paddingHorizontal: 14 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46, borderBottomWidth: 1, borderColor: c.line },
  infoValue: { color: c.text, fontWeight: '700', flexShrink: 1 },
  resumeLabel: { color: '#b45309', fontSize: 12, fontWeight: '800', letterSpacing: 0.6 },
  peek: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  peekLabel: { color: c.muted, fontSize: 12, fontWeight: '700' },
  peekTitle: { color: c.text, fontSize: 18, fontWeight: '800' },
  peekValue: { color: c.dark, fontSize: 22, fontWeight: '800' },
  tabs: { flexDirection: 'row', backgroundColor: c.card, borderTopWidth: 1, borderColor: c.line, paddingVertical: 6 },
  tab: { flex: 1, minHeight: 50, alignItems: 'center', justifyContent: 'center', gap: 2 },
  tabIcon: { paddingHorizontal: 18, paddingVertical: 2, borderRadius: 14 },
  tabText: { color: c.muted, fontSize: 12, fontWeight: '700' },
}));
