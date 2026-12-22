import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useGlide } from '../glide.js';
import { Camera, GeoJSONSource, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import { Text } from '../Text.jsx';
import { ARROWS, SERVICE_AREA, Bus, CLASSIC, Pulse, Shape, lines as toShape, s as m, width, Tool } from '../BusMap.jsx';
import { darker, locate, measure, pathOf, piece } from '../line.js';
import { declutter, nameWidth } from '../declutter.js';
import { SCALES, savedScale, saveScale } from '../scales.js';
import { fmtEta } from '../format.js';
import { c, themed } from '../theme.js';
import STREETS from '../streets.json';

import { CAMPUS } from '../campus.js';
const ROUND = { 'line-cap': 'round', 'line-join': 'round' };

/**
 * main: the line in full colour, the others step back. follow: a bus the camera stays with.
 * active: false while another tab is open; then nothing is drawn.
 * look: { points: [[lat, lng], …], n } moves the camera there each time `n` changes. cover: px hidden by the panel.
 */
function RiderMap({ lines, trips, main, lineOf, buses, selected, follow, onFollowEnd, me, walkTo, mine: ids, waiting, picking, onPick, onStop, onBus, look, cover }) {
  const camera = useRef(null);
  const [classic, setClassic] = useState(false);
  const [scale, setScale] = useState(savedScale);
  const [seen, setSeen] = useState({ zoom: 12, bearing: 0, pitch: 0 });
  const [ready, setReady] = useState(false);
  const zoom = SCALES[scale].zoom;
  const padding = { top: 110, right: 80, bottom: cover + 40, left: 40 };

  function show(points) {
    if (!points?.length) return;
    const lats = points.map((p) => p[0]), lngs = points.map((p) => p[1]);
    const box = [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
    if (box[2] - box[0] < 0.002 && box[3] - box[1] < 0.002) camera.current?.easeTo({ center: [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2], zoom, padding: { top: 0, right: 0, bottom: cover, left: 0 }, duration: 700 });
    else camera.current?.fitBounds(box, { padding, bearing: 0, pitch: 0, duration: 700 });
  }
  useEffect(() => { if (ready && look) show(look.points); }, [look?.n, ready]); // eslint-disable-line

  const bus = buses.find((b) => b.busId === follow && b.lat != null);
  useEffect(() => {
    if (bus && ready) camera.current?.easeTo({ center: [bus.lng, bus.lat], zoom, padding: { top: 0, right: 0, bottom: cover, left: 0 }, duration: 1500, easing: 'linear' });
  }, [bus?.lat, bus?.lng, zoom, cover, ready]); // eslint-disable-line

  function nextScale() {
    const keys = Object.keys(SCALES), key = keys[(keys.indexOf(scale) + 1) % keys.length];
    setScale(key); saveScale(key);
    if (!bus) camera.current?.zoomTo(SCALES[key].zoom, { duration: 400 });
  }
  const onMove = (e) => {
    const v = e.nativeEvent;
    const to = { zoom: Math.round(v.zoom * 4) / 4, bearing: Math.round(v.bearing / 3) * 3, pitch: 0 };
    setSeen((old) => (old.zoom === to.zoom && old.bearing === to.bearing ? old : to));
  };

  const bright = lines.find((l) => l.key === main);
  const path = useMemo(() => pathOf(bright), [bright]);
  const cum = useMemo(() => measure(path), [path]);
  // Every route is always on the map, in three states:
  //  idle (no trip today): gray and thin;  planned (a trip is assigned but has not started): its colour as a dash-dot line;  running: full colour.
  // A trip the admin made is "running" for the server at once, but until its driver sends a first position it is only planned.
  const unstarted = buses.filter((b) => b.waiting && b.trip).map((b) => b.trip.id).join();
  const { idle, planned, live } = useMemo(() => {
    const notYet = new Set(unstarted.split(',').filter(Boolean).map(Number));
    const feats = (points, properties) => toShape(points).features.map((f) => ({ ...f, properties }));
    const collect = (features) => ({ type: 'FeatureCollection', features });
    const soon = (trips ?? []).filter((t) => !t.active && !t.endedAt);
    const hasSoon = new Set(soon.map((t) => t.routeId));
    return {
      idle: collect(lines.filter((l) => l.tripId == null && !hasSoon.has(l.id)).flatMap((l) => feats(pathOf(l), { main: l.key === main ? 1 : 0 }))),
      planned: collect([...soon.flatMap((t) => feats(pathOf(t), { color: t.color })), ...lines.filter((l) => l.tripId != null && notYet.has(l.tripId)).flatMap((l) => feats(pathOf(l), { color: l.color }))]),
      live: collect(lines.filter((l) => l.tripId != null && !notYet.has(l.tripId)).flatMap((l) => feats(pathOf(l), { color: l.color, edge: darker(l.color) }))),
    };
  }, [lines, trips, main, unstarted]);
  // The part the bus has already driven, when one bus is on this line.
  const on = buses.filter((b) => b.online && !b.waiting && b.lat != null && lineOf(b)?.key === main);
  const driver = on.find((b) => b.busId === selected) ?? (on.length === 1 ? on[0] : null);
  const done = useMemo(() => {
    if (!driver || path.length < 2) return toShape(null);
    const at = locate(path, cum, [driver.lat, driver.lng]);
    return at.off > 150 ? toShape(null) : toShape(piece(path, cum, driver.done?.[0] ? Math.min(at.at, locate(path, cum, driver.done[0]).at) : 0, at.at));
  }, [driver?.busId, driver?.lat, driver?.lng, path, cum]); // eslint-disable-line
  const walk = useMemo(() => toShape(me && walkTo ? [[me.lat, me.lng], [walkTo.lat, walkTo.lng]] : null), [me?.lat, me?.lng, walkTo?.lat, walkTo?.lng]); // eslint-disable-line

  const color = bright?.color ?? c.accent;
  const stops = bright?.stops ?? [], ends = new Set([stops[0], stops.at(-1)]);
  const ahead = stops.findIndex((x) => x.id === driver?.etas[0]?.stopId);
  const eta = (stop) => driver?.etas.find((e) => e.stopId === stop.id)?.seconds;
  const nameOf = (stop) => `${stop.name}${eta(stop) != null ? ` · ${fmtEta(eta(stop))}` : ''}${waiting[stop.id] ? ` 🙋${waiting[stop.id]}` : ''}`;
  const drawn = useGlide(buses); // the same buses, moving smoothly between fixes
  const shown = drawn.filter((b) => b.lat != null && (b.online || b.waiting));

  const pin = (x) => ({ id: `pin${x.id}`, lat: x.lat, lng: x.lng, w: 30, h: 30 });
  const label = (x) => ({ id: `name${x.id}`, lat: x.lat, lng: x.lng, w: nameWidth(nameOf(x)), h: 24, gap: 17 });
  const mine = stops.find((x) => ids.has(x.id)), others = stops.filter((x) => x !== mine && !ends.has(x)), tips = [...ends].filter((x) => x && x !== mine);
  const room = declutter([
    ...shown.map((b) => ({ id: `bus${b.busId}`, lat: b.lat, lng: b.lng, w: 34, h: 40, must: true })),
    ...(mine ? [{ ...pin(mine), must: true }, label(mine)] : []),
    ...tips.map(pin), ...shown.map((b) => ({ id: `called${b.busId}`, lat: b.lat, lng: b.lng, w: nameWidth(b.name) + 14, h: 18, gap: 27 })),
    ...tips.map(label), ...others.map(pin), ...others.map(label),
  ], seen);

  return (
    <View style={{ flex: 1 }}>
      <Map key={classic ? 'classic' : 'streets'} style={{ flex: 1 }} mapStyle={classic ? CLASSIC : STREETS} logo={false} compass={false} touchPitch={false} attributionPosition={{ top: 98, left: 10 }}
        scaleBar scaleBarPosition={{ top: 80, left: 14 }} onDidFinishLoadingMap={() => setReady(true)}
        onPress={(e) => { if (picking) { const [lng, lat] = e.nativeEvent.lngLat; onPick({ lat, lng }); } }}
        onRegionWillChange={(e) => { if (e.nativeEvent.userInteraction) onFollowEnd(); }} onRegionIsChanging={onMove} onRegionDidChange={onMove}>
        <Camera ref={camera} initialViewState={{ center: me ? [me.lng, me.lat] : CAMPUS, zoom: 13 }} minZoom={SERVICE_AREA.minZoom} maxZoom={19} maxBounds={SERVICE_AREA.bounds} />

        <Shape id="idle" data={idle} paint={{ 'line-color': '#9aa5b8', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, ['case', ['==', ['get', 'main'], 1], 3, 2.1], 17, ['case', ['==', ['get', 'main'], 1], 7.5, 5.25]], 'line-opacity': 0.55 }} />
        <Shape id="planned" data={planned} layout={{ 'line-cap': 'butt', 'line-join': 'round' }} paint={{ 'line-color': ['get', 'color'], 'line-width': width(5), 'line-opacity': 0.95, 'line-dasharray': [4, 1.6, 1, 1.6] }} />
        <Shape id="shadow" data={live} paint={{ 'line-color': '#0f172a', 'line-width': width(16), 'line-opacity': 0.14, 'line-blur': 3 }} />
        <Shape id="edge" data={live} paint={{ 'line-color': ['get', 'edge'], 'line-width': width(11) }} />
        <Shape id="route" data={live} paint={{ 'line-color': ['get', 'color'], 'line-width': width(7) }} />
        <Shape id="done" data={done} paint={{ 'line-color': '#cbd5e1', 'line-width': width(7) }} />
        <GeoJSONSource id="arrows" data={live} tolerance={0.1} maxzoom={20}><Layer id="arrows-text" type="symbol" layout={ARROWS} paint={{ 'text-color': '#ffffff', 'text-opacity': ['step', ['zoom'], 0, 13.5, 1] }} /></GeoJSONSource>
        <GeoJSONSource id="walk" data={walk}><Layer id="walk-line" type="line" layout={ROUND} paint={{ 'line-color': '#2563eb', 'line-width': 4, 'line-dasharray': [0.2, 2] }} /></GeoJSONSource>

        {stops.map((stop, i) => {
          if (!room.has(`pin${stop.id}`)) return null;
          const passed = i < ahead || !!driver?.passed?.includes(stop.id), end = i === stops.length - 1, start = i === 0, own = stop === mine;
          return (
            <Marker key={`${main}-${stop.id}`} id={`stop-${stop.id}`} lngLat={[stop.lng, stop.lat]} onPress={() => onStop(stop)}>
              <View collapsable={false} accessibilityLabel={stop.name} style={m.pinBox}>
                {own && <Pulse color="#2563eb" size={46} />}
                <View style={[m.stop, { borderColor: passed ? '#cbd5e1' : own ? '#2563eb' : '#0f172a' }, own && m.next, start && !own && m.start, end && m.end]}>
                  {end ? <View style={m.endDot} /> : <Text style={m.stopText}>{own ? '★' : passed ? '✓' : start ? '' : i + 1}</Text>}
                </View>
              </View>
            </Marker>
          );
        })}
        {stops.map((stop) => {
          const side = room.get(`name${stop.id}`);
          if (!side) return null;
          return (
            <Marker key={`${main}-name-${stop.id}-${side}`} id={`name-${stop.id}`} lngLat={[stop.lng, stop.lat]} anchor={side === 'below' ? 'top' : 'bottom'} offset={[0, side === 'below' ? 17 : -17]} onPress={() => onStop(stop)}>
              <View collapsable={false} style={[m.stopName, stop === mine && { backgroundColor: '#2563eb' }]}><Text style={[m.stopNameText, stop === mine && { color: '#fff' }]} numberOfLines={1}>{nameOf(stop)}</Text></View>
            </Marker>
          );
        })}

        {me && (
          <Marker key="me" id="me" lngLat={[me.lng, me.lat]}>
            <View collapsable={false} accessibilityLabel="You are here" style={m.pinBox}><Pulse color="#2563eb" size={44} /><View style={st.me} /></View>
          </Marker>
        )}
        {shown.map((b) => (
          <Bus key={b.busId} bus={b} named={room.get(`called${b.busId}`) === 'below'} bearing={seen.bearing} mine={b.busId === selected}
            color={b.online && !b.waiting ? lineOf(b)?.color ?? '#2563eb' : '#64748b'} onPress={() => onBus(b)} />
        ))}
      </Map>

      <View style={[m.tools, { top: 78 }]}>
        {me && <Tool icon="crosshairs-gps" label="Me" color="#1d4ed8" onPress={() => { onFollowEnd(); show([[me.lat, me.lng]]); }} />}
        {path.length > 1 && <Tool icon="map-marker-path" label="Route" onPress={() => { onFollowEnd(); show(path); }} />}
        <Tool icon="arrow-expand-all" label={SCALES[scale].label} onPress={nextScale} />
        <Tool icon="layers-outline" label={classic ? 'Classic' : 'Streets'} onPress={() => { setReady(false); setClassic(!classic); }} last />
      </View>
      {picking && <View style={st.pick} pointerEvents="none"><Text style={st.pickText}>Tap the map where you are</Text></View>}
    </View>
  );
}

// Behind another tab the map stands still, however many buses report.
export default memo(RiderMap, (a, b) => (!a.active && !b.active) || Object.keys(b).every((k) => Object.is(a[k], b[k])));

const st = themed(() => StyleSheet.create({
  me: { width: 20, height: 20, borderRadius: 10, borderWidth: 4, borderColor: '#fff', backgroundColor: '#2563eb', elevation: 5 },
  pick: { position: 'absolute', top: 80, left: 14, right: 84, backgroundColor: '#1d4ed8', borderRadius: 14, padding: 12, elevation: 6 },
  pickText: { color: '#fff', fontWeight: '800', textAlign: 'center' },
}));
