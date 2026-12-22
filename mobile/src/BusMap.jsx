import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { Icon, Text } from './Text.jsx';
import { Camera, GeoJSONSource, Layer, Map, Marker, OfflineManager } from '@maplibre/maplibre-react-native';
import { darker, detours, measure, motion, piece, summary } from './line.js';
import { declutter, nameWidth } from './declutter.js';
import { STATUS, iconOf, isFaculty } from './ride.js';
import { fmtEta } from './format.js';
import { SCALES, savedScale, saveScale } from './scales.js';
import { c, shadow, themed } from './theme.js';
import STREETS from './streets.json'; // OpenFreeMap "liberty" with English names: sharp at any angle, no key needed

import { CAMPUS } from './campus.js';
// Map pieces already seen are kept on the phone, so they are not downloaded again. 30 MB holds the whole service area
// at street level many times over, without filling small phones (the map's own default is 50 MB).
OfflineManager.setMaximumAmbientCacheSize(30_000_000).catch(() => {});
/** Only the area round the university (Dhaka, Gazipur, Savar): 100 km each way. The map cannot be moved or zoomed out past it, so nothing else is fetched. */
const AREA_KM = 100;
const dLat = AREA_KM / 111.32, dLng = AREA_KM / (111.32 * Math.cos((CAMPUS[1] * Math.PI) / 180));
export const SERVICE_AREA = { bounds: [CAMPUS[0] - dLng, CAMPUS[1] - dLat, CAMPUS[0] + dLng, CAMPUS[1] + dLat], minZoom: 7 }; // [west, south, east, north]
export const CLASSIC = {
  version: 8,
  glyphs: STREETS.glyphs,
  sources: { osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19, attribution: '© OpenStreetMap contributors' } },
  layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
};
const ROUND = { 'line-cap': 'round', 'line-join': 'round' };
export const width = (n) => ['interpolate', ['linear'], ['zoom'], 11, n * 0.6, 17, n * 1.5];
export const ARROWS = {
  'symbol-placement': 'line', 'symbol-spacing': 70, 'text-field': '›', 'text-font': ['Noto Sans Bold'], 'text-size': 24, 'text-offset': [0, -0.1],
  'text-keep-upright': false, 'text-rotation-alignment': 'map', 'text-allow-overlap': true, 'text-ignore-placement': true,
};
const GLIDE_MS = 1900; // the camera moves for about the time between two positions

export const lines = (points) => ({ type: 'FeatureCollection', features: points?.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: points.map(([lat, lng]) => [lng, lat]) } }] : [] });
const OFF_M = 40; // further from the road than this: show the way back to it
export const Shape = ({ id, data, paint, layout = ROUND }) => <GeoJSONSource id={id} data={data} tolerance={0.1} maxzoom={20}><Layer id={`${id}-line`} type="line" layout={layout} paint={paint} /></GeoJSONSource>;
/** Drives to each new position, along the road where it can, taking as long as the positions are apart. */
function useGlide(lat, lng, heading, line, cum) {
  const [at, setAt] = useState({ lat, lng, heading });
  const now = useRef(at);
  const last = useRef(0);
  useEffect(() => {
    const began = Date.now(), duration = Math.min(2500, Math.max(600, began - last.current));
    last.current = began;
    const way = motion(now.current, { lat, lng, heading }, line, cum);
    let frame, drawn = 0;
    const step = () => {
      const time = Date.now(), k = Math.min(1, (time - began) / duration);
      if (time - drawn >= 32 || k === 1) { // 30 pictures a second is smooth and spares the battery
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

/** A ring that grows and fades, again and again: "this is live" and "this is next". */
export function Pulse({ color, size }) {
  const [beat] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(beat, { toValue: 1, duration: 1600, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [beat]);
  return <Animated.View pointerEvents="none" style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2, backgroundColor: color, opacity: beat.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] }), transform: [{ scale: beat.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }} />;
}

export function Bus({ bus, color, mine, bearing, named, line, cum, onPress }) {
  const { w, h } = iconOf(bus);
  const fc = isFaculty(bus);
  // Another bus is put on its own trip's road.
  const own = useMemo(() => (bus.path ? { line: bus.path, cum: measure(bus.path) } : null), [bus.path]);
  const at = useGlide(bus.lat, bus.lng, bus.heading ?? 0, line ?? own?.line, cum ?? own?.cum);
  const live = bus.online && !bus.waiting;
  return (
    <Marker id={`bus-${bus.busId}`} lngLat={[at.lng, at.lat]} onPress={onPress}>
      <View style={s.busBox} collapsable={false}>
        {named && <Text style={[s.name, { opacity: 0 }]}> </Text>}
        <View style={s.halo}>
          {(mine || live) && <Pulse color={bus.status === 'broken' ? '#c62828' : fc ? '#dc2626' : color} size={60} />}
          {mine && <View style={s.mine} />}
          <View style={{ width: w + 6, height: h, alignItems: 'center', transform: [{ rotate: `${Math.round(at.heading - bearing)}deg` }] }}>
            <View style={[s.mirror, { left: 0 }]} /><View style={[s.mirror, { right: 0 }]} />
            <View style={[s.bus, { width: w, height: h, backgroundColor: color }, fc && { borderColor: '#dc2626', borderWidth: 2.5 }]}>
              <View style={[s.lights, { width: w - 9 }]}><View style={s.light} /><View style={s.light} /></View>
              <View style={[s.glass, { width: w - 7 }]} /><View style={[s.roof, { width: w - 10, height: Math.max(6, h - 27) }]} /><View style={[s.tail, { width: w - 11 }]} />
            </View>
          </View>
        </View>
        {named && <Text style={s.name} numberOfLines={1}>{fc ? 'FC · ' : ''}{bus.status ? `${STATUS[bus.status]?.icon ?? ''} ` : ''}{bus.name}</Text>}
      </View>
    </Marker>
  );
}

/**
 * route: the driver's own route with `stops` in travel order. mine: the driver's bus at its live position.
 * active: false behind another tab and with the screen off.
 * road: the route line and where the bus is on it. trail: the positions driven; only detours are drawn. cover: px hidden by the panel.
 */
function BusMap({ route, road, trail, mine, others, cover, draw }) {
  const camera = useRef(null);
  const [follow, setFollow] = useState(true);
  const [tilted, setTilted] = useState(true); // the way ahead points up, seen from behind the bus
  const [classic, setClassic] = useState(false); // names in English; the classic map has the Bangla ones
  const [seen, setSeen] = useState({ zoom: 12, bearing: 0, pitch: 0 }); // how the map is turned now, in steps
  const { bearing } = seen;
  const { line, cum, here, joinedAt, nextAt } = road;
  const lat = mine?.lat, lng = mine?.lng;
  const [height, setHeight] = useState(600);
  const [scale, setScale] = useState(savedScale);

  // While standing still the GPS direction is noise, so keep the last real one.
  const ahead = useRef(0);
  if ((mine?.speed ?? 0) > 1.5 && mine.heading != null) ahead.current = mine.heading;
  const up = tilted && !mine?.waiting ? Math.round(ahead.current) : 0;

  useEffect(() => {
    const zoom = SCALES[scale].zoom;
    if (follow && lat != null && !mine.waiting) camera.current?.easeTo({ center: [lng, lat], zoom, bearing: up, pitch: tilted ? 50 : 0, padding: { top: tilted ? (height - cover) * 0.35 : 0, bottom: cover, left: 0, right: 0 }, duration: GLIDE_MS, easing: 'linear' });
  }, [follow, tilted, classic, lat, lng, up, mine?.waiting, cover, height, scale]);

  function nextScale() {
    const keys = Object.keys(SCALES), key = keys[(keys.indexOf(scale) + 1) % keys.length];
    setScale(key);
    saveScale(key);
    if (!follow || lat == null || mine.waiting) camera.current?.zoomTo(SCALES[key].zoom, { duration: 400 });
  }

  function showRoute() {
    if (line.length < 2) return;
    setFollow(false);
    const lats = line.map((p) => p[0]), lngs = line.map((p) => p[1]);
    camera.current?.fitBounds([Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)], { padding: { top: 50, right: 76, bottom: cover + 30, left: 40 }, bearing: 0, pitch: 0, duration: 700 });
  }
  // Not driving yet: show the whole route as soon as it is known.
  const bounds = line.length > 1 && (lat == null || mine.waiting) ? `${line[0]}|${line.at(-1)}|${line.length}|${cover}` : null;
  useEffect(() => {
    if (!bounds) return;
    const t = setTimeout(() => { showRoute(); setFollow(true); }, 500);
    return () => clearTimeout(t);
  }, [bounds]); // eslint-disable-line

  const onMove = (e) => {
    const v = e.nativeEvent;
    const to = { zoom: Math.round(v.zoom * 4) / 4, bearing: Math.round(v.bearing / 3) * 3, pitch: Math.round((v.pitch ?? 0) / 10) * 10 };
    setSeen((old) => (old.zoom === to.zoom && old.bearing === to.bearing && old.pitch === to.pitch ? old : to));
  };

  const at = here?.at ?? 0;
  // Time and length on the route, while looking at it rather than driving it.
  const info = useMemo(() => (lat == null || mine?.waiting ? summary(line, route?.stops.length ?? 0) : null), [line, lat == null, mine?.waiting, route?.stops.length]); // eslint-disable-line
  const shapes = useMemo(() => ({
    all: lines(line),
    done: lines(here && joinedAt != null ? piece(line, cum, joinedAt, at) : null),
    leg: lines(here && nextAt != null ? piece(line, cum, at, nextAt) : null),
    back: lines(here && here.off > OFF_M ? [[lat, lng], here.point] : null),
  }), [line, cum, at, joinedAt, nextAt, here?.off > OFF_M && lat, here?.off > OFF_M && lng]); // eslint-disable-line
  const checked = useMemo(() => new WeakMap(), [line]);
  const driven = useMemo(() => ({ type: 'FeatureCollection', features: detours(line, cum, trail, OFF_M, checked).flatMap((part) => lines(part).features) }), [trail, line, cum, checked]);
  const color = route?.color ?? c.brand;
  const next = mine?.etas?.[0];
  const nameOf = (stop) => `${stop.name}${next?.stopId === stop.id && next.seconds != null ? ` · ${fmtEta(next.seconds)}` : ''}`;
  const around = others.filter((b) => b.lat != null && !b.waiting);

  // Most important first. What has no room is left out until you zoom in.
  const stops = route?.stops ?? [], ends = new Set([stops[0], stops.at(-1)]), soon = stops.find((x) => x.id === next?.stopId);
  const pin = (x) => ({ id: `pin${x.id}`, lat: x.lat, lng: x.lng, w: 30, h: 30 });
  const label = (x) => ({ id: `name${x.id}`, lat: x.lat, lng: x.lng, w: nameWidth(nameOf(x)), h: 24, gap: 17 });
  const rest = stops.filter((x) => x !== soon && !ends.has(x));
  const tips = [...ends].filter((x) => x && x !== soon);
  const room = declutter([
    ...(lat != null ? [{ id: 'me', lat, lng, w: 50, h: 50, must: true }] : []),
    ...(soon ? [pin(soon), label(soon)] : []),
    ...tips.map(pin),
    ...around.map((b) => ({ id: `bus${b.busId}`, lat: b.lat, lng: b.lng, w: 34, h: 40, must: true })),
    ...tips.map(label),
    ...around.map((b) => ({ id: `called${b.busId}`, lat: b.lat, lng: b.lng, w: nameWidth(b.name) + 14, h: 18, gap: 27 })),
    ...rest.map(pin), ...rest.map(label),
  ], seen);

  return (
    <View style={{ flex: 1 }} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      <Map key={classic ? 'classic' : 'streets'} style={{ flex: 1 }} mapStyle={classic ? CLASSIC : STREETS} logo={false} compass={false} touchPitch={false} attributionPosition={{ top: 28, left: 6 }} scaleBar scaleBarPosition={{ top: 8, left: 8 }}
        onPress={(e) => { if (draw?.on) { const [lng, lat] = e.nativeEvent.lngLat; draw.onAdd(lat, lng); } }}
        onRegionWillChange={(e) => { if (e.nativeEvent.userInteraction) setFollow(false); }} onRegionIsChanging={onMove} onRegionDidChange={onMove}>
        <Camera ref={camera} initialViewState={{ center: lat != null ? [lng, lat] : CAMPUS, zoom: SCALES[scale].zoom }} minZoom={SERVICE_AREA.minZoom} maxZoom={19} maxBounds={SERVICE_AREA.bounds} />

        {/* Always present, with or without a line, so that their order never changes. */}
        {draw && <Shape id="drawn" data={lines(draw.points)} paint={{ 'line-color': '#d946ef', 'line-width': width(6), 'line-dasharray': [2, 1.5] }} />}
        {draw?.points.map(([plat, plng], i) => <Marker key={`dp${i}`} id={`dp${i}`} lngLat={[plng, plat]}><View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: i === 0 ? '#16a34a' : '#d946ef', borderWidth: 2, borderColor: '#fff' }} /></Marker>)}
        <Shape id="trail" data={driven} paint={{ 'line-color': '#f59e0b', 'line-width': width(6), 'line-opacity': 0.8 }} />
        <Shape id="shadow" data={shapes.all} paint={{ 'line-color': '#0f172a', 'line-width': width(16), 'line-opacity': 0.14, 'line-blur': 3 }} />
        <Shape id="edge" data={shapes.all} paint={{ 'line-color': darker(color), 'line-width': width(11) }} />
        <Shape id="route" data={shapes.all} paint={{ 'line-color': color, 'line-width': width(7), 'line-opacity': shapes.leg.features.length ? 0.55 : 1 }} />
        <Shape id="leg" data={shapes.leg} paint={{ 'line-color': color, 'line-width': width(8) }} />
        <Shape id="done" data={shapes.done} paint={{ 'line-color': '#cbd5e1', 'line-width': width(7) }} />
        <GeoJSONSource id="arrows" data={shapes.all} tolerance={0.1} maxzoom={20}><Layer id="arrows-text" type="symbol" layout={ARROWS} paint={{ 'text-color': '#ffffff', 'text-opacity': ['step', ['zoom'], 0, 13.5, 1] }} /></GeoJSONSource>
        <Shape id="back" data={shapes.back} paint={{ 'line-color': '#dc2626', 'line-width': 4, 'line-dasharray': [1, 1.6] }} />

        {route?.stops.map((stop, i) => {
          const passed = mine?.passed?.includes(stop.id);
          const end = i === route.stops.length - 1;
          const isNext = next?.stopId === stop.id;
          if (!room.has(`pin${stop.id}`)) return null;
          const start = i === 0 && !end;
          return (
            <Marker key={stop.id} id={`stop-${stop.id}`} lngLat={[stop.lng, stop.lat]}>
              <View collapsable={false} accessibilityLabel={stop.name} style={s.pinBox}>
                {isNext && <Pulse color={color} size={46} />}
                <View style={[s.stop, { borderColor: passed ? '#cbd5e1' : '#0f172a' }, passed && { backgroundColor: '#e2e8f0' }, isNext && s.next,
                  start && s.start, start && passed && { borderColor: '#94a3b8' }, end && s.end]}>
                  {end ? <View style={s.endDot} /> : <Text style={s.stopText}>{passed ? '✓' : start ? '' : i + 1}</Text>}
                </View>
              </View>
            </Marker>
          );
        })}
        {route?.stops.map((stop) => {
          const isNext = next?.stopId === stop.id;
          const passed = mine?.passed?.includes(stop.id);
          const side = room.get(`name${stop.id}`);
          if (!side) return null;
          return (
            <Marker key={`name-${stop.id}-${side}`} id={`name-${stop.id}`} lngLat={[stop.lng, stop.lat]} anchor={side === 'below' ? 'top' : 'bottom'} offset={[0, side === 'below' ? 17 : -17]}>
              <View collapsable={false} style={[s.stopName, isNext && { backgroundColor: c.deep }, passed && { opacity: 0.6 }]}>
                <Text style={[s.stopNameText, isNext && { color: '#fff' }]} numberOfLines={1}>{nameOf(stop)}</Text>
              </View>
            </Marker>
          );
        })}

        {(route?.stops ?? []).flatMap((x) => (x.via ?? []).map(([vlat, vlng]) => (
          <Marker key={`via-${vlat}-${vlng}`} id={`via-${vlat}-${vlng}`} lngLat={[vlng, vlat]}><View collapsable={false} style={[s.via, { borderColor: darker(color) }]} /></Marker>
        )))}
        {info && (
          <Marker key="info" id="route-info" lngLat={[info.lng, info.lat]} anchor="bottom" offset={[0, -8]}>
            <View collapsable={false} style={s.bubble}><Text style={s.bubbleTime}>{info.time}</Text><Text style={s.bubbleKm}>{info.distance}</Text></View>
          </Marker>
        )}

        {around.map((b) => <Bus key={b.busId} bus={b} named={room.get(`called${b.busId}`) === 'below'} bearing={bearing} color={b.online ? '#2563eb' : '#94a3b8'} />)}
        {lat != null && <Bus key={`me-${mine.busId}`} bus={mine} bearing={bearing} color={mine.waiting ? '#64748b' : c.brand} line={line} cum={cum} mine />}
      </Map>

      <View style={s.tools}>
        {!follow && lat != null && !mine.waiting && <Tool icon="crosshairs-gps" label="My bus" main onPress={() => setFollow(true)} />}
        {line.length > 1 && <Tool icon="map-marker-path" label="Route" onPress={showRoute} />}
        {lat != null && !mine.waiting && <Tool icon={tilted ? 'video-3d' : 'video-2d'} label={tilted ? 'Behind' : 'North up'} onPress={() => { setTilted(!tilted); setFollow(true); }} />}
        <Tool icon="arrow-expand-all" label={SCALES[scale].label} onPress={nextScale} />
        <Tool icon="layers-outline" label={classic ? 'Classic' : 'Streets'} onPress={() => setClassic(!classic)} last />
      </View>
    </View>
  );
}

export const Tool = ({ icon, label, color = c.text, main, last, onPress }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [s.tool, last && { borderBottomWidth: 0 }, main && { backgroundColor: c.brand }, pressed && { opacity: 0.6 }]}>
    <Icon name={icon} size={22} color={main ? c.onBrand : color} /><Text style={[s.toolText, main && { color: c.onBrand }]} numberOfLines={1}>{label}</Text>
  </Pressable>
);

// Behind another tab, and with the screen off, nothing is drawn: a trip lasts long and the battery must too.
export default memo(BusMap, (a, b) => (!a.active && !b.active) || Object.keys(b).every((k) => Object.is(a[k], b[k])));

export const s = themed(() => StyleSheet.create({
  busBox: { alignItems: 'center', width: 110 },
  halo: { width: 60, height: 60, alignItems: 'center', justifyContent: 'center' },
  mine: { position: 'absolute', width: 54, height: 54, borderRadius: 27, backgroundColor: '#137c4126', borderWidth: 1.5, borderColor: '#137c4166' },
  bus: { borderRadius: 8, borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 3, elevation: 6 },
  mirror: { position: 'absolute', top: 7, width: 5, height: 5, borderRadius: 1.5, backgroundColor: '#1f2937' },
  lights: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 1 },
  light: { width: 3, height: 3, borderRadius: 1.5, backgroundColor: '#fde047' },
  glass: { height: 7, borderTopLeftRadius: 6, borderTopRightRadius: 6, borderBottomLeftRadius: 2, borderBottomRightRadius: 2, backgroundColor: '#e6f6ff', marginTop: -2 },
  roof: { borderRadius: 3, backgroundColor: '#ffffff4d' },
  tail: { height: 2, borderRadius: 1, backgroundColor: '#e6f6ff' },
  name: { backgroundColor: '#fff', color: '#10302b', fontSize: 11, fontWeight: '700', paddingHorizontal: 7, paddingVertical: 1, borderRadius: 8, overflow: 'hidden' },
  pinBox: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  stop: { width: 24, height: 24, borderRadius: 12, borderWidth: 4, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', elevation: 3 },
  next: { width: 30, height: 30, borderRadius: 15 },
  start: { width: 20, height: 20, borderRadius: 10, borderWidth: 4, borderColor: '#0f172a' },
  end: { width: 28, height: 28, borderRadius: 14, borderBottomLeftRadius: 0, borderWidth: 2, borderColor: '#fff', backgroundColor: '#e53935', transform: [{ translateY: -20 }, { rotate: '-45deg' }] }, // a drop, its tip on the place
  endDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#7f1d1d' },
  via: { width: 9, height: 9, borderRadius: 5, borderWidth: 2, backgroundColor: '#fff' },
  bubble: { alignItems: 'center', backgroundColor: '#1d4ed8', borderRadius: 9, paddingHorizontal: 11, paddingVertical: 5, elevation: 4 },
  bubbleTime: { color: '#fff', fontSize: 13, fontWeight: '800' },
  bubbleKm: { color: '#dbeafe', fontSize: 11 },
  stopText: { color: '#0f172a', fontSize: 11, fontWeight: '800' },
  stopName: { maxWidth: 170, backgroundColor: '#ffffffee', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, elevation: 2 },
  tools: { position: 'absolute', top: 12, right: 12, width: 58, borderRadius: 18, backgroundColor: c.card, overflow: 'hidden', ...shadow },
  tool: { height: 54, alignItems: 'center', justifyContent: 'center', gap: 1, borderBottomWidth: 1, borderColor: c.line },
  toolText: { color: c.muted, fontSize: 10, fontWeight: '600' },
  stopNameText: { color: '#10302b', fontSize: 12, fontWeight: '700' },
}));
