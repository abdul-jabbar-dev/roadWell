// The map of a driver: the road of the trip, its stops, this vehicle and the others. It exists only while somebody looks at it:
// a map is the most expensive thing in the app, for the memory and for the battery.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Linking, Pressable, View } from 'react-native';
import { Camera, GeoJSONSource, Layer, Map as MapView, Marker, OfflineManager } from '@maplibre/maplibre-react-native';
import { useKeepAwake } from 'expo-keep-awake';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { along, darker, locate, measure, motion, pathOf, piece } from '../line.js';
import { declutter, nameWidth } from '../declutter.js';
import STREETS from '../streets.json';
import DARK from './streets-dark.json';
import { Icon, T, useWords } from './ui.jsx';
import { useColors } from './look.js';
import { useDrive } from './drive.js';
import { useLines, useLive, usual } from './live.js';
import { tester, useTester } from './tester.js';

/** Houses lie flat: standing ones hide the road and are a lot of drawing for a cheap phone. */
const LIGHT = { ...STREETS, layers: STREETS.layers.filter((l) => l.type !== 'fill-extrusion').map((l) => { if (l.id !== 'building') return l; const { maxzoom, ...flat } = l; return flat; }) };

OfflineManager.setMaximumAmbientCacheSize(30_000_000).catch(() => {}); // pieces already seen are not downloaded again
const OFF_M = 60, FOLLOW_ZOOM = 16;
const ROUND = { 'line-cap': 'round', 'line-join': 'round' };
const wide = (n) => ['interpolate', ['linear'], ['zoom'], 11, n * 0.6, 17, n * 1.5];
const line_ = (points) => ({ type: 'FeatureCollection', features: points?.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: points.map(([lat, lng]) => [lng, lat]) } }] : [] });
const Line = ({ id, data, paint }) => <GeoJSONSource id={id} data={data} tolerance={0.1} maxzoom={20}><Layer id={`${id}-line`} type="line" layout={ROUND} paint={paint} /></GeoJSONSource>;

/** Drives to each new position along the road, instead of jumping there. */
function useGlide(lat, lng, heading, line, cum) {
  const [at, setAt] = useState({ lat, lng, heading }), now = useRef(at), last = useRef(0);
  useEffect(() => {
    const began = Date.now(), ms = Math.min(2500, Math.max(600, began - last.current)), way = motion(now.current, { lat, lng, heading }, line, cum);
    last.current = began;
    let frame, drawn = 0;
    const step = () => {
      const time = Date.now(), k = Math.min(1, (time - began) / ms);
      if (time - drawn >= 48 || k === 1) { // 20 pictures a second are smooth enough and spare a weak phone
        drawn = time;
        const p = way(k), old = now.current;
        if (p.lat !== old.lat || p.lng !== old.lng || p.heading !== old.heading) { now.current = p; setAt(p); }
      }
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [lat, lng, heading, line]); // eslint-disable-line
  return at;
}
/** The icon itself points to the north-east, hence the 45 degrees. */
function Vehicle({ id, lat, lng, heading, mine, color, bearing, name, line = [], cum = [] }) {
  const at = useGlide(lat, lng, heading ?? 0, line, cum), size = mine ? 44 : 30;
  return (
    <Marker id={id} lngLat={[at.lng, at.lat]}>
      <View collapsable={false} style={{ alignItems: 'center', width: 120 }}>
        {name ? <T size={11} style={{ opacity: 0 }}> </T> : null}
        <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, borderWidth: 3, borderColor: '#fff', alignItems: 'center', justifyContent: 'center', elevation: 5, transform: [{ rotate: `${Math.round(at.heading - bearing - 45)}deg` }] }}><Icon name="navigation-variant" size={size * 0.55} c="#fff" /></View>
        {name ? <T size={11} w={600} c="#1a1a1a" numberOfLines={1} style={{ backgroundColor: '#ffffffe6', borderRadius: 6, paddingHorizontal: 6, overflow: 'hidden' }}>{name}</T> : null}
      </View>
    </Marker>
  );
}

const useAwakeScreen = () => { const [on, setOn] = useState(AppState.currentState !== 'background'); useEffect(() => { const s = AppState.addEventListener('change', (n) => setOn(n !== 'background')); return () => s.remove(); }, []); return on; };
const KeepOn = () => { useKeepAwake('map'); return null; };

export default function MapPage() {
  const c = useColors(), on = useAwakeScreen(), sharing = useDrive((s) => s.sharing);
  return <View style={{ flex: 1, backgroundColor: c.bg }}>{on && <TheMap />}{on && sharing && <KeepOn />}</View>;
}

function TheMap() {
  const t = useWords(), c = useColors(), inset = useSafeAreaInsets(), camera = useRef(null);
  const base = useLive((s) => s.me?.org?.base), buses = useLive((s) => s.buses), mine = useLive((s) => s.mine), linked = useLive((s) => s.linked);
  const sharing = useDrive((s) => s.sharing), fix = useDrive((s) => s.fix), trail = useDrive((s) => s.trail), { lineOf } = useLines();
  const [follow, setFollow] = useState(sharing), [seen, setSeen] = useState({ zoom: 12, bearing: 0, pitch: 0 }), [state, setState] = useState('loading'); // loading, ready, failed
  const pen = useTester((s) => s.drawing && s.on), points = useTester((s) => s.drawn.points);

  const route = lineOf(mine), road = useMemo(() => { const line = pathOf(route); return { line, cum: measure(line) }; }, [route]), { line, cum } = road;
  const spot = sharing && fix ? fix : usual(mine) && mine.lat != null ? mine : null, lat = spot?.lat, lng = spot?.lng;
  const near = useRef(null);
  const here = useMemo(() => { const h = lat != null && line.length > 1 ? locate(line, cum, [lat, lng], { near: near.current }) : null; near.current = h && h.off < OFF_M * 3 ? h.at : null; return h; }, [line, cum, lat, lng]);
  const ahead = useRef(0);
  if (spot?.heading != null && spot.speed > 1.5) ahead.current = spot.heading; // standing still, the direction of a GPS is noise
  const heading = here && here.off < 30 && line.length > 1 && !(spot?.speed > 1.5) && !ahead.current ? along(line, cum, here.at).heading : ahead.current;
  const up = Math.round(heading / 5) * 5;

  useEffect(() => { if (follow && lat != null && state === 'ready') camera.current?.easeTo({ center: [lng, lat], zoom: FOLLOW_ZOOM, bearing: up, pitch: 40, padding: { top: 220, bottom: 0, left: 0, right: 0 }, duration: 1800, easing: 'linear' }); }, [follow, lat, lng, up, state]);
  const whole = () => {
    if (line.length < 2) return;
    setFollow(false);
    const lats = line.map((p) => p[0]), lngs = line.map((p) => p[1]);
    camera.current?.fitBounds([Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)], { padding: { top: 90, right: 70, bottom: 90, left: 50 }, bearing: 0, pitch: 0, duration: 600 });
  };
  const sign = line.length > 1 ? `${line[0]}|${line.at(-1)}|${line.length}` : '';
  useEffect(() => { if (sign && !follow && state === 'ready') whole(); }, [sign, state]); // eslint-disable-line

  const onMove = (e) => {
    const v = e.nativeEvent, to = { zoom: Math.round(v.zoom * 4) / 4, bearing: Math.round(v.bearing / 5) * 5, pitch: Math.round((v.pitch ?? 0) / 10) * 10 };
    setSeen((old) => (old.zoom === to.zoom && old.bearing === to.bearing && old.pitch === to.pitch ? old : to));
  };
  const whole_ = useMemo(() => line_(line), [line]), driven = useMemo(() => line_(trail.map((p) => (Array.isArray(p) ? p : [p.lat, p.lng]))), [trail]), drawnLine = useMemo(() => line_(points), [points]);
  const off = !!here && here.off > OFF_M && sharing;
  const done = useMemo(() => line_(here && sharing && !off ? piece(line, cum, 0, here.at) : null), [line, cum, here, sharing, off]);
  const back = useMemo(() => line_(off ? [[lat, lng], here.point] : null), [off, lat, lng, here]);

  const stops = route?.stops ?? [], next = mine?.waiting ? null : mine?.etas?.[0], passed = new Set(mine?.passed ?? []);
  const others = [...buses.values()].filter((b) => b.busId !== mine?.busId && b.lat != null && usual(b) && !b.waiting), first = [next && stops.find((s) => s.id === next.stopId), stops[0], stops.at(-1)].filter(Boolean);
  const ordered = [...new Set([...first, ...stops])];
  const room = declutter([
    ...(lat != null ? [{ id: 'me', lat, lng, w: 46, h: 46, must: true }] : []),
    ...ordered.map((s) => ({ id: `p${s.id}`, lat: s.lat, lng: s.lng, w: 24, h: 24, must: first.includes(s) })),
    ...ordered.map((s) => ({ id: `n${s.id}`, lat: s.lat, lng: s.lng, w: nameWidth(s.name), h: 24, gap: 14 })),
    ...others.map((b) => ({ id: `b${b.busId}`, lat: b.lat, lng: b.lng, w: nameWidth(b.name), h: 18, gap: 20 })),
  ], seen);
  const color = route?.color ?? c.brand, goal = next ? stops.find((s) => s.id === next.stopId) : stops.at(-1);
  const start = lat != null ? [lng, lat] : line[0] ? [line[0][1], line[0][0]] : base ? [base.lng, base.lat] : [90.4, 23.8];

  return (
    <>
      <MapView androidView="texture" /* 'surface' leaves a black strip at the top of the next page */ style={{ flex: 1 }} mapStyle={c.dark ? DARK : LIGHT} logo={false} compass={false} touchPitch={false} attributionPosition={{ bottom: 6, left: 6 }}
        onDidFinishLoadingStyle={() => setState('ready')} onDidFailLoadingMap={() => setState((s) => (s === 'ready' ? s : 'failed'))}
        onPress={(e) => { if (pen) { const [x, y] = e.nativeEvent.lngLat; tester.addPoint(y, x); } }}
        onRegionWillChange={(e) => { if (e.nativeEvent.userInteraction) setFollow(false); }} onRegionDidChange={onMove}>
        <Camera ref={camera} initialViewState={{ center: start, zoom: 12 }} minZoom={6} maxZoom={19} />
        {/* Always there, with or without a line, so that their order never changes. */}
        <Line id="edge" data={whole_} paint={{ 'line-color': c.dark ? '#00000080' : darker(color), 'line-width': wide(10) }} />
        <Line id="route" data={whole_} paint={{ 'line-color': color, 'line-width': wide(6) }} />
        <Line id="done" data={done} paint={{ 'line-color': c.dark ? '#6b6b6b' : '#b9bfcc', 'line-width': wide(6) }} />
        <Line id="trail" data={driven} paint={{ 'line-color': c.go, 'line-width': wide(2.5), 'line-opacity': 0.9 }} />
        <Line id="back" data={back} paint={{ 'line-color': c.sos, 'line-width': 4, 'line-dasharray': [1, 1.6] }} />
        <Line id="drawn" data={drawnLine} paint={{ 'line-color': '#d946ef', 'line-width': wide(5), 'line-dasharray': [2, 1.5] }} />
        {stops.map((s, i) => room.has(`p${s.id}`) && (
          <Marker key={s.id} id={`stop-${s.id}`} lngLat={[s.lng, s.lat]}><View collapsable={false} accessibilityLabel={s.name} style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 3, borderColor: s === goal ? c.go : passed.has(s.id) ? '#a5a5a5' : '#1a1a1a', backgroundColor: passed.has(s.id) ? '#dcdcdc' : '#fff', alignItems: 'center', justifyContent: 'center' }}>{passed.has(s.id) ? <Icon name="check" size={13} c="#5c5c5c" /> : <T size={11} w={800} c="#1a1a1a" maxFontSizeMultiplier={1}>{t.n(i + 1)}</T>}</View></Marker>
        ))}
        {stops.map((s) => { const side = room.get(`n${s.id}`); return side ? (
          <Marker key={`${s.id}-${side}`} id={`name-${s.id}`} lngLat={[s.lng, s.lat]} anchor={side === 'below' ? 'top' : 'bottom'} offset={[0, side === 'below' ? 14 : -14]}><View collapsable={false} style={{ maxWidth: 180, borderRadius: 7, paddingHorizontal: 7, paddingVertical: 2, backgroundColor: s === goal ? c.go : c.card }}><T size={12} w={600} c={s === goal ? 'onGo' : 'text'} numberOfLines={1} maxFontSizeMultiplier={1}>{s.name}</T></View></Marker>
        ) : null; })}
        {others.map((b) => <Vehicle key={b.busId} id={`bus-${b.busId}`} lat={b.lat} lng={b.lng} heading={b.heading} bearing={seen.bearing} color="#7a7f8f" name={room.has(`b${b.busId}`) ? b.name : null} />)}
        {lat != null && <Vehicle id="mine" mine lat={lat} lng={lng} heading={heading} bearing={seen.bearing} color={c.brand} line={line} cum={cum} />}
      </MapView>
      {state !== 'ready' && <View pointerEvents="none" style={{ position: 'absolute', left: 24, right: 24, top: '42%', alignItems: 'center', gap: 8 }}>{state === 'loading' ? <ActivityIndicator size="large" color={c.accent} /> : <T center w={600}>{t.noMap}</T>}</View>}
      {(next || off || !linked) && <View style={{ position: 'absolute', top: inset.top + 8, left: 12, right: 12, backgroundColor: off ? c.warn : c.card, borderRadius: 14, borderWidth: 1, borderColor: c.line, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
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
function Tool({ icon, label, on, onPress }) {
  const c = useColors();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!on }} onPress={onPress} android_ripple={{ color: c.ripple }} style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: on ? c.brand : c.card, borderWidth: 1, borderColor: on ? c.brand : c.line, alignItems: 'center', justifyContent: 'center', elevation: 3, overflow: 'hidden' }}><Icon name={icon} size={26} c={on ? 'onBrand' : 'text'} /></Pressable>;
}
