// The map of a driver: the road of the trip, its stops, this vehicle and the others. It exists only while somebody looks at it:
// a map is the most expensive thing in the app, for the memory and for the battery.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, View } from 'react-native';
import { Camera, Map as MapView, Marker } from '@maplibre/maplibre-react-native';
import { useKeepAwake } from 'expo-keep-awake';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { along, angle, darker, isPlace, locate, measure, pathOf, piece } from '../common/line.js';
import { boxOf } from '../common/way.js';
import { declutter, nameWidth } from '../common/declutter.js';
import { DARK, LIGHT, Line, line_, PullZone, Tool, useAwakeScreen, Vehicle, WaitMark, wide } from '../common/mapbits.jsx';
import { Icon, T, useWords } from '../common/ui.jsx';
import { useColors } from '../common/look.js';
import { aheadOf, useDrive } from './drive.js';
import { useLines, useLive, useSpots, usual } from './live.js';
import Waiters from './Waiters.jsx';
import { tester, useTester } from './tester.js';

const OFF_M = 60, FOLLOW_ZOOM = 16, NONE = [];
const KeepOn = () => { useKeepAwake('map'); return null; };

export default function MapPage() {
  const c = useColors(), on = useAwakeScreen(), sharing = useDrive((s) => s.sharing);
  return <View style={{ flex: 1, backgroundColor: c.bg }}>{on && <TheMap />}{on && sharing && <KeepOn />}</View>;
}

function TheMap() {
  const t = useWords(), c = useColors(), inset = useSafeAreaInsets(), camera = useRef(null);
  const base = useLive((s) => s.me?.org?.base), buses = useLive((s) => s.buses), mine = useLive((s) => s.mine), linked = useLive((s) => s.linked);
  const sharing = useDrive((s) => s.sharing), fix = useDrive((s) => s.fix), skipped = useDrive((s) => s.skipped), trail = useDrive((s) => s.trail), { lineOf } = useLines();
  const [follow, setFollow] = useState(sharing), [seen, setSeen] = useState({ zoom: 12, bearing: 0, pitch: 0 }), [state, setState] = useState('loading'); // loading, ready, failed
  const pen = useTester((s) => s.drawing && s.on), points = useTester((s) => s.drawn.points);

  const [asked, setAsked] = useState(null); // the key of the place whose riders are looked at
  const route = lineOf(mine), spots = useSpots(route), at = spots.find((s) => s.key === asked), road = useMemo(() => { const line = pathOf(route); return { line, cum: measure(line) }; }, [route]), { line, cum } = road;
  // Only stops that can be drawn, each with its number on the route and a key of its own: a route may pass one stop twice.
  const stops = useMemo(() => (Array.isArray(route?.stops) ? route.stops : NONE).map((s, i) => ({ ...s, n: i + 1, k: `${s.id}.${i}` })).filter(isPlace), [route]);
  const spot = sharing && isPlace(fix) ? fix : usual(mine) && isPlace(mine) ? mine : null, lat = spot?.lat, lng = spot?.lng;
  const near = useRef(null);
  const here = useMemo(() => { const h = lat != null && line.length > 1 ? locate(line, cum, [lat, lng], { near: near.current }) : null; near.current = h && h.off < OFF_M * 3 ? h.at : null; return h; }, [line, cum, lat, lng]);
  const ahead = useRef(0);
  if (Number.isFinite(spot?.heading) && spot.speed > 1.5) ahead.current = spot.heading; // standing still, the direction of a GPS is noise
  const heading = angle(here && here.off < 30 && line.length > 1 && !(spot?.speed > 1.5) && !ahead.current ? along(line, cum, here.at).heading : ahead.current);
  const up = Math.round(heading / 5) * 5;
  // The camera throws while its map is not there yet (or no more): a moment later it is, and a lost move does no harm.
  const move = (how, ...args) => { try { Promise.resolve(camera.current?.[how]?.(...args)).catch(() => {}); } catch { /* the next move comes */ } };

  useEffect(() => { if (follow && lat != null && state === 'ready') move('easeTo', { center: [lng, lat], zoom: FOLLOW_ZOOM, bearing: up, pitch: 40, padding: { top: 220, bottom: 0, left: 0, right: 0 }, duration: 1800, easing: 'linear' }); }, [follow, lat, lng, up, state]);
  const whole = () => {
    if (line.length < 2) return;
    setFollow(false);
    const box = boxOf(line); // not Math.min(...all): a long road has more points than a function may take
    if (box.every(Number.isFinite)) move('fitBounds', box, { padding: { top: 90, right: 70, bottom: 90, left: 50 }, bearing: 0, pitch: 0, duration: 600 });
  };
  const sign = line.length > 1 ? `${line[0]}|${line.at(-1)}|${line.length}` : '';
  useEffect(() => { if (sign && !follow && state === 'ready') whole(); }, [sign, state]); // eslint-disable-line

  const onMove = (e) => {
    const v = e?.nativeEvent ?? {};
    if (!Number.isFinite(v.zoom) || !Number.isFinite(v.bearing)) return;
    const to = { zoom: Math.round(v.zoom * 4) / 4, bearing: Math.round(v.bearing / 5) * 5, pitch: Math.round(angle(v.pitch) / 10) * 10 };
    setSeen((old) => (old.zoom === to.zoom && old.bearing === to.bearing && old.pitch === to.pitch ? old : to));
  };
  const whole_ = useMemo(() => line_(line), [line]), driven = useMemo(() => line_((trail ?? NONE).map((p) => (Array.isArray(p) ? p : [p?.lat, p?.lng]))), [trail]), drawnLine = useMemo(() => line_(points), [points]);
  const off = !!here && here.off > OFF_M && sharing;
  const done = useMemo(() => line_(here && sharing && !off ? piece(line, cum, 0, here.at) : null), [line, cum, here, sharing, off]);
  const back = useMemo(() => line_(off ? [[lat, lng], here.point] : null), [off, lat, lng, here]);

  const next = mine?.waiting ? null : aheadOf(mine?.trip?.id, mine?.etas, skipped)[0], passed = new Set(Array.isArray(mine?.passed) ? mine.passed : NONE);
  const others = [...buses.values()].filter((b) => b.busId !== mine?.busId && isPlace(b) && usual(b) && !b.waiting), first = [next && stops.find((s) => s.id === next.stopId), stops[0], stops.at(-1)].filter(Boolean);
  const ordered = [...new Set([...first, ...stops])];
  const room = declutter([
    ...(lat != null ? [{ id: 'me', lat, lng, w: 46, h: 46, must: true }] : []),
    ...ordered.map((s) => ({ id: `p${s.k}`, lat: s.lat, lng: s.lng, w: 24, h: 24, must: first.includes(s) })),
    ...ordered.map((s) => ({ id: `n${s.k}`, lat: s.lat, lng: s.lng, w: nameWidth(s.name), h: 24, gap: 14 })),
    ...others.map((b) => ({ id: `b${b.busId}`, lat: b.lat, lng: b.lng, w: nameWidth(b.name), h: 18, gap: 20 })),
  ], seen);
  const color = route?.color ?? c.brand, goal = next ? stops.find((s) => s.id === next.stopId) : stops.at(-1);
  const start = lat != null ? [lng, lat] : line[0] ? [line[0][1], line[0][0]] : isPlace(base) ? [base.lng, base.lat] : [90.4, 23.8];

  return (
    <>
      <MapView androidView="texture" /* 'surface' leaves a black strip at the top of the next page */ style={{ flex: 1 }} mapStyle={c.dark ? DARK : LIGHT} logo={false} compass={false} touchPitch={false} attributionPosition={{ bottom: 6, left: 6 }}
        onDidFinishLoadingStyle={() => setState('ready')} onDidFailLoadingMap={() => setState((s) => (s === 'ready' ? s : 'failed'))}
        onPress={(e) => { const [x, y] = e?.nativeEvent?.lngLat ?? []; if (pen && Number.isFinite(x) && Number.isFinite(y)) tester.addPoint(y, x); }}
        onRegionWillChange={(e) => { if (e?.nativeEvent?.userInteraction) setFollow(false); }} onRegionDidChange={onMove}>
        <Camera ref={camera} initialViewState={{ center: start, zoom: 12 }} minZoom={6} maxZoom={19} />
        {/* Always there, with or without a line, so that their order never changes. */}
        <Line id="edge" data={whole_} paint={{ 'line-color': c.dark ? '#00000080' : darker(color), 'line-width': wide(10) }} />
        <Line id="route" data={whole_} paint={{ 'line-color': color, 'line-width': wide(6) }} />
        <Line id="done" data={done} paint={{ 'line-color': c.dark ? '#6b6b6b' : '#b9bfcc', 'line-width': wide(6) }} />
        <Line id="trail" data={driven} paint={{ 'line-color': c.go, 'line-width': wide(2.5), 'line-opacity': 0.9 }} />
        <Line id="back" data={back} paint={{ 'line-color': c.sos, 'line-width': 4 }} />
        <Line id="drawn" data={drawnLine} paint={{ 'line-color': '#d946ef', 'line-width': wide(5) }} />
        {stops.map((s) => room.has(`p${s.k}`) && (
          <Marker key={s.k} id={`stop-${s.k}`} lngLat={[s.lng, s.lat]}><View collapsable={false} accessibilityLabel={s.name} style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 3, borderColor: s === goal ? c.go : passed.has(s.id) ? '#a5a5a5' : '#1a1a1a', backgroundColor: passed.has(s.id) ? '#dcdcdc' : '#fff', alignItems: 'center', justifyContent: 'center' }}>{passed.has(s.id) ? <Icon name="check" size={13} c="#5c5c5c" /> : <T size={11} w={800} c="#1a1a1a" maxFontSizeMultiplier={1}>{t.n(s.n)}</T>}</View></Marker>
        ))}
        {stops.map((s) => { const side = room.get(`n${s.k}`); return side ? (
          <Marker key={`${s.k}-${side}`} id={`name-${s.k}-${side}`} lngLat={[s.lng, s.lat]} anchor={side === 'below' ? 'top' : 'bottom'} offset={[0, side === 'below' ? 14 : -14]}><View collapsable={false} style={{ maxWidth: 180, borderRadius: 7, paddingHorizontal: 7, paddingVertical: 2, backgroundColor: s === goal ? c.go : c.card }}><T size={12} w={600} c={s === goal ? 'onGo' : 'text'} numberOfLines={1} maxFontSizeMultiplier={1}>{s.name}</T></View></Marker>
        ) : null; })}
        {others.map((b) => <Vehicle key={b.busId} id={`bus-${b.busId}`} lat={b.lat} lng={b.lng} heading={b.heading} bearing={seen.bearing} color="#7a7f8f" name={room.has(`b${b.busId}`) ? b.name : null} />)}
        {lat != null && <Vehicle id="mine" mine lat={lat} lng={lng} heading={heading} bearing={seen.bearing} color={c.brand} line={line} cum={cum} />}
        {spots.map((s) => <WaitMark key={`${s.key}-${s.n}`} id={`wait-${s.key}`} lat={s.lat} lng={s.lng} text={t.n(s.n)} label={`${t.n(s.n)} ${t.waitingHere}`} onPress={() => setAsked(s.key)} />)}
      </MapView>
      <PullZone top={inset.top} />
      {at && <Waiters at={at} onClose={() => setAsked(null)} />}
      {state !== 'ready' && <View pointerEvents="none" style={{ position: 'absolute', left: 24, right: 24, top: '42%', alignItems: 'center', gap: 8 }}>{state === 'loading' ? <ActivityIndicator size="large" color={c.accent} /> : <T center w={600}>{t.noMap}</T>}</View>}
      {(next || off || !linked) && <View pointerEvents="none" style={{ position: 'absolute', top: inset.top + 8, left: 12, right: 12, backgroundColor: off ? c.warn : c.card, borderRadius: 14, borderWidth: 1, borderColor: c.line, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}><T size={14} c={off ? 'onWarn' : 'muted'}>{off ? t.offRoute : next ? t.next : t.noNet}</T>{next ? <T size={18} w={800} c={off ? 'onWarn' : 'text'} numberOfLines={1}>{next.name}</T> : null}</View>
        {next && <T size={18} w={800} c={off ? 'onWarn' : 'text'}>{next.seconds == null ? t.far(next.meters) : next.seconds < 60 ? t.nearly : t.span(next.seconds * 1000)}</T>}
      </View>}
      <View style={{ position: 'absolute', right: 12, bottom: 16, gap: 10 }}>
        {goal && <Tool icon="directions" label={t.guide} onPress={() => Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${goal.lat},${goal.lng}&travelmode=driving`).catch(() => {})} />}
        {line.length > 1 && <Tool icon="map-marker-path" label={t.wholeRoute} onPress={whole} />}
        {lat != null && <Tool icon="crosshairs-gps" label={t.myBus} on={follow} onPress={() => setFollow(true)} />}
      </View>
    </>
  );
}
