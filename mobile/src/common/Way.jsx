// Where a trip was and when, on a map: the times are written along the way, a press on it tells the time at that point, and
// each place where it stood says how long. For the driver who drove it, and for a rider to whom the office shows a parcel trip.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, View } from 'react-native';
import { Camera, Map as MapView, Marker } from '@maplibre/maplibre-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGet } from './live.js';
import { useColors } from './look.js';
import { DARK, LIGHT, Line, line_, PullZone, useAwakeScreen, wide } from './mapbits.jsx';
import { boxOf, labels, timeAt } from './way.js';
import { Empty, Hint, Icon, T, Trouble, useWords } from './ui.jsx';
import { troubleOf } from './words.js';

const TAP_PX = 30;
/** `path`: the address of the way. `every`: ms, while the trip is on. `facts(data)`: lines above the map. */
export default function Way({ title, lead, path, every, facts, onBack }) {
  const t = useWords(), c = useColors(), inset = useSafeAreaInsets(), on = useAwakeScreen(), { data, error } = useGet(path, { every, lasting: false });
  useEffect(() => { const s = BackHandler.addEventListener('hardwareBackPress', () => { onBack(); return true; }); return () => s.remove(); }, [onBack]);
  const points = data?.points ?? [], stood = data?.stays.reduce((n, s) => n + s.to - s.t, 0) ?? 0;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={{ paddingTop: inset.top + 8, paddingHorizontal: 6, paddingBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t.back} onPress={onBack} style={{ width: 46, height: 46, alignItems: 'center', justifyContent: 'center' }}><Icon name="arrow-left" size={26} /></Pressable>
        <View style={{ flex: 1 }}><T size={20} w={800} accessibilityRole="header" numberOfLines={1}>{title}</T>{lead ? <Hint numberOfLines={1}>{lead}</Hint> : null}</View>
      </View>
      <View style={{ paddingHorizontal: 16, paddingBottom: 10, gap: 4 }}>
        {facts?.(data)}
        {points.length > 1 && <Hint>{[t.far(data.km * 1000), `${t.at(points[0][2])} – ${t.at(points.at(-1)[2])}`, stood > 0 && `${t.stood} ${t.span(stood)}`].filter(Boolean).join(', ')}</Hint>}
        {points.length > 1 && <Hint size={14}>{t.tapWay}</Hint>}
      </View>
      {error && !data ? <View style={{ padding: 16 }}><Trouble text={troubleOf(error)} /></View> : !data ? <ActivityIndicator size="large" color={c.accent} style={{ marginTop: 40 }} />
        : points.length < 2 ? <Empty icon="map-marker-path" title={t.noWay} /> : <View style={{ flex: 1 }}>{on && <TheWay data={data} />}</View>}
    </View>
  );
}

function TheWay({ data }) {
  const t = useWords(), c = useColors(), { points, stays, stops } = data, camera = useRef(null), fitted = useRef(false), [ready, setReady] = useState(false), [asked, setAsked] = useState(null), [seen, setSeen] = useState(null);
  const line = useMemo(() => line_(points), [points]), box = useMemo(() => boxOf([...points, ...stops.map((s) => [s.lat, s.lng])]), [points, stops]);
  useEffect(() => { if (ready && !fitted.current) { fitted.current = true; camera.current?.fitBounds(box, { padding: { top: 60, right: 50, bottom: 60, left: 50 }, duration: 0 }); } }, [ready, box]);
  const texts = useMemo(() => (seen ? labels(data, seen, seen.box) : []), [data, seen]);
  const press = (e) => { const [lng, lat] = e.nativeEvent.lngLat; setAsked(timeAt(points, { lat, lng }, (TAP_PX * 78_271.5 * Math.cos((lat * Math.PI) / 180)) / 2 ** (seen?.zoom ?? 13))); };
  const onMove = (e) => { const n = e.nativeEvent; setSeen({ zoom: n.zoom, bearing: n.bearing, pitch: n.pitch ?? 0, box: n.bounds ?? null }); };
  const dot = (key, lat, lng, size, color, label) => <Marker key={key} id={key} lngLat={[lng, lat]}><View collapsable={false} accessibilityLabel={label} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, borderWidth: 3, borderColor: '#fff', elevation: 3 }} /></Marker>;
  return (
    <>
      <MapView androidView="texture" style={{ flex: 1 }} mapStyle={c.dark ? DARK : LIGHT} logo={false} compass={false} touchPitch={false} attributionPosition={{ bottom: 6, left: 6 }} onDidFinishLoadingStyle={() => setReady(true)} onPress={press} onRegionDidChange={onMove}>
        <Camera ref={camera} initialViewState={{ center: [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2], zoom: 12 }} minZoom={6} maxZoom={19} />
        <Line id="way" data={line} paint={{ 'line-color': '#5666b0', 'line-width': wide(6) }} />
        {stops.map((s, i) => <Marker key={`stop${i}`} id={`way-stop-${i}`} lngLat={[s.lng, s.lat]}><View collapsable={false} accessibilityLabel={s.name} style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: '#fff', borderWidth: 2.5, borderColor: '#1a1a1a' }} /></Marker>)}
        {stays.map((s) => dot(`stay${s.t}`, s.lat, s.lng, 18, '#b7791f', t.stood))}
        {dot('way-first', points[0][0], points[0][1], 18, '#136b3e', t.at(points[0][2]))}
        {dot('way-last', points.at(-1)[0], points.at(-1)[1], 18, '#b02a20', t.at(points.at(-1)[2]))}
        {texts.map((x) => (
          <Marker key={`${x.id}-${x.side}`} id={`way-${x.id}`} lngLat={[x.lng, x.lat]} anchor={x.side === 'below' ? 'top' : 'bottom'} offset={[0, x.side === 'below' ? 9 : -9]} onPress={() => setAsked(x)}>
            <View collapsable={false} style={{ borderRadius: 99, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: x.to ? '#f5dfae' : '#1a1a1a', elevation: 2 }}><T size={12} w={600} c={x.to ? '#3a2a00' : '#fff'}>{x.to ? `${t.stood} ${t.span(x.to - x.t)}` : t.at(x.t)}</T></View>
          </Marker>
        ))}
        {asked && <Marker key={`asked${asked.t}`} id="way-asked" lngLat={[asked.lng, asked.lat]}><View collapsable={false} style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 4, borderColor: '#2f6fe0', backgroundColor: '#fff' }} /></Marker>}
      </MapView>
      <PullZone />
      {asked && <Pressable accessibilityRole="button" accessibilityLiveRegion="polite" onPress={() => setAsked(null)} style={{ position: 'absolute', left: 12, right: 12, bottom: 14, backgroundColor: c.card, borderRadius: 16, borderWidth: 1, borderColor: c.line, padding: 14, elevation: 6, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Icon name="clock-outline" /><View style={{ flex: 1 }}><T size={20} w={800}>{asked.to ? `${t.at(asked.t)} – ${t.at(asked.to)}` : t.at(asked.t)}</T><Hint>{asked.to ? `${t.stood} ${t.span(asked.to - asked.t)}` : t.wasHere}</Hint></View><Icon name="close" c="muted" />
      </Pressable>}
    </>
  );
}
