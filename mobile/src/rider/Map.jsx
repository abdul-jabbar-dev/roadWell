// The map of a rider: the roads, their stops, the vehicles, and the way to the stop. It exists only while somebody looks at it:
// a map is the most expensive thing in the app, for the memory and for the battery.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Camera, GeoJSONSource, Layer, Map as MapView, Marker } from '@maplibre/maplibre-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { darker, metres, pathOf } from '../common/line.js';
import { declutter, nameWidth } from '../common/declutter.js';
import { DARK, LIGHT, Line, line_, PullZone, Tool, useAwakeScreen, Vehicle, WaitMark, wide } from '../common/mapbits.jsx';
import { Btn, Hint, Icon, Pill, T, Trouble, useWords } from '../common/ui.jsx';
import { useColors } from '../common/look.js';
import { useLive, usual } from '../common/live.js';
import { going, until } from './BusCard.jsx';
import { find, standAt, useHere } from './here.js';
import { chooseStop, goTo, nav, useLook } from './live.js';
import { real, straight, useCross } from './cross.js';
import { usePref } from '../common/prefs.js';
import { samePlace, tripTo, waitPoint, walkMinutes, WALKED_M, wayLeft } from './pick.js';
import { useWaiting, wait } from './waiting.js';

const TAP_PX = 30, MANY = 25, STOPS_ZOOM = 12.5;
const geo = (points, props) => ({ type: 'Feature', properties: props, geometry: { type: 'LineString', coordinates: points.map(([a, b]) => [b, a]) } });
const all_ = (features) => ({ type: 'FeatureCollection', features });

export default function MapPage() { const c = useColors(), on = useAwakeScreen(); return <View style={{ flex: 1, backgroundColor: c.bg }}>{on && <TheMap />}</View>; }

function TheMap() {
  const t = useWords(), c = useColors(), inset = useSafeAreaInsets(), camera = useRef(null), v = useLook(), here = useHere();
  const ride = useWaiting((s) => !!s.ride), base = useLive((s) => s.me?.org?.base), linked = useLive((s) => s.linked), focus = nav.use((s) => s.focus), picking = nav.use((s) => s.picking);
  const [seen, setSeen] = useState({ zoom: 13, bearing: 0, pitch: 0, box: null }), [state, setState] = useState('loading'), [tapped, setTapped] = useState(null); // tapped: { stop }, { bus: id }, { road: a point where one can wait } or { mine: true }

  // The one that matters: what was asked for, else the chosen route, else the one of my stop, else the nearest.
  const { lines } = v, wanted = focus ? null : v.route ?? (v.own ? lines.find((l) => l.stops.some((s) => s.id === v.own.id))?.id : v.chosen?.routeId);
  const main = useMemo(() => lines.filter((l) => (focus?.trip ? l.tripId === focus.trip : wanted != null && l.id === wanted)), [lines, focus, wanted]), others = useMemo(() => lines.filter((l) => !main.includes(l) && !v.route), [lines, main, v.route]);
  const strong = useMemo(() => all_(main.map((l) => [l, pathOf(l)]).filter(([, p]) => p.length > 1).map(([l, p]) => geo(p, { color: l.color ?? '#5666b0', edge: darker(l.color ?? '#5666b0') }))), [main]);
  const weak = useMemo(() => all_(others.map((l) => [l, pathOf(l)]).filter(([, p]) => p.length > 1).map(([l, p]) => geo(p, { color: l.color ?? '#5666b0' }))), [others]);
  const dots = useMemo(() => all_(others.flatMap((l) => l.stops).map((s) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [s.lng, s.lat] } }))), [others]);
  useEffect(() => { nav.set({ peek: tapped?.stop ? { stop: tapped.stop } : null }); return () => nav.set({ peek: null }); }, [tapped?.stop]); // eslint-disable-line -- a stop of another route: live while it is open
  const afoot = !!v.here && !!v.walkTo && metres(v.here, v.walkTo) < WALKED_M, asked = useCross((s) => s.way), byReal = usePref('cross') === 'real', left = afoot && byReal ? wayLeft(asked, v.here, v.walkTo) : null, found = left ? asked : null;
  const walk = useMemo(() => (afoot && !byReal ? dashes(v.here, v.walkTo) : line_(found && [...found.path, [v.walkTo.lat, v.walkTo.lng]])), [afoot, found, byReal, v.here, v.walkTo?.lat, v.walkTo?.lng]); // eslint-disable-line

  const spot = useWaiting((s) => s.spot), stopId = useWaiting((s) => s.stopId), waitsAt = spot ?? (stopId != null ? lines.flatMap((l) => l.stops).find((s) => s.id === stopId) : null);
  const inBox = (p) => !seen.box || (p.lng >= seen.box[0] && p.lng <= seen.box[2] && p.lat >= seen.box[1] && p.lat <= seen.box[3]);
  const buses = v.list.filter((b) => b.lat != null && !b.waiting && (usual(b) || b.trip) && inBox(b));
  const mainStops = [...new Map(main.flatMap((l) => l.stops).map((s) => [`${s.lat.toFixed(4)},${s.lng.toFixed(4)}`, s])).values()], own = v.stop, first = own && [own, ...mainStops.filter((s) => !v.ids.has(s.id))];
  const stops = first ?? mainStops;
  const room = declutter([
    ...(v.here ? [{ id: 'me', lat: v.here.lat, lng: v.here.lng, w: 24, h: 24, must: true }] : []),
    ...buses.map((b) => ({ id: `v${b.busId}`, lat: b.lat, lng: b.lng, w: 34, h: 34, must: true })),
    ...stops.map((s) => ({ id: `p${s.id}`, lat: s.lat, lng: s.lng, w: 20, h: 20, must: s === own })),
    ...stops.map((s) => ({ id: `n${s.id}`, lat: s.lat, lng: s.lng, w: nameWidth(s.name), h: 24, gap: 14 })),
    ...buses.map((b) => ({ id: `b${b.busId}`, lat: b.lat, lng: b.lng, w: nameWidth(b.name), h: 18, gap: 20 })),
  ], seen);

  const go = (lat, lng, zoom = 15) => camera.current?.easeTo({ center: [lng, lat], zoom, bearing: 0, pitch: 0, duration: 700 });
  const whole = () => {
    const points = main.flatMap((l) => pathOf(l));
    if (points.length < 2) return;
    const lats = points.map((p) => p[0]), lngs = points.map((p) => p[1]);
    camera.current?.fitBounds([Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)], { padding: { top: 100, right: 60, bottom: 120, left: 50 }, bearing: 0, pitch: 0, duration: 600 });
  };
  // Once, when the map is there: what was asked for, or the bus, me and my stop together.
  const shownFor = useRef(null), target = focus && v.list.find((b) => b.busId === focus.bus && b.lat != null), key = focus ? `f${focus.trip}` : 'own';
  useEffect(() => {
    if (state !== 'ready' || shownFor.current === key || (focus ? !target && !main.length : !v.here && !own && !main.length)) return;
    shownFor.current = key;
    if (target) { go(target.lat, target.lng, 14.5); setTapped({ bus: target.busId }); } else if (focus || picking || (!v.here && !own)) whole(); else go((v.here ?? own).lat, (v.here ?? own).lng);
  }, [state, key, !!target, main.length, !!v.here, !!own]); // eslint-disable-line

  const press = (e) => {
    const [lng, lat] = e.nativeEvent.lngLat;
    if (picking) { standAt(lat, lng); goTo('home', { picking: false }); return; }
    const reach = (TAP_PX * 78_271.5 * Math.cos((lat * Math.PI) / 180)) / 2 ** seen.zoom, close = (list) => list.map((x) => [metres(x, { lat, lng }), x]).filter(([d]) => d < reach).sort((a, b) => a[0] - b[0])[0]?.[1];
    const bus = close(buses), stop = !bus && close([...stops, ...(seen.zoom >= STOPS_ZOOM ? others.flatMap((l) => l.stops) : [])]);
    const road = !bus && !stop && !ride ? waitPoint({ lat, lng }, lines, v.every, Math.min(300, Math.max(40, reach))) : null;
    setTapped(bus ? { bus: bus.busId } : stop ? { stop } : road ? { road } : null);
  };
  const onMove = (e) => { const n = e.nativeEvent, [w, s, x, y] = n.bounds ?? []; const px = ((x - w) || 0) * 0.2, py = ((y - s) || 0) * 0.2; setSeen({ zoom: Math.round(n.zoom * 4) / 4, bearing: Math.round(n.bearing / 5) * 5, pitch: Math.round((n.pitch ?? 0) / 10) * 10, box: n.bounds ? [w - px, s - py, x + px, y + py] : null }); };
  const begin = target ?? v.here ?? own ?? main[0]?.stops[0] ?? base ?? { lat: 23.8, lng: 90.4 }, color = main[0]?.color ?? c.brand;

  return (
    <>
      <MapView androidView="texture" /* 'surface' leaves a black strip at the top of the next page */ style={{ flex: 1 }} mapStyle={c.dark ? DARK : LIGHT} logo={false} compass={false} touchPitch={false} attributionPosition={{ bottom: 6, left: 6 }}
        onDidFinishLoadingStyle={() => setState('ready')} onDidFailLoadingMap={() => setState((s) => (s === 'ready' ? s : 'failed'))} onPress={press} onRegionDidChange={onMove}>
        <Camera ref={camera} initialViewState={{ center: [begin.lng, begin.lat], zoom: 13 }} minZoom={6} maxZoom={19} />
        {/* Always there, with or without a line, so that their order never changes. */}
        <Line id="weak" data={weak} paint={{ 'line-color': ['get', 'color'], 'line-width': wide(3), 'line-opacity': 0.45 }} />
        <GeoJSONSource id="dots" data={dots}><Layer id="dots-circle" type="circle" minzoom={STOPS_ZOOM} paint={{ 'circle-radius': 4, 'circle-color': c.dark ? '#262626' : '#ffffff', 'circle-stroke-width': 2, 'circle-stroke-color': c.dark ? '#8a8a8a' : '#6b6b6b' }} /></GeoJSONSource>
        <Line id="edge" data={strong} paint={{ 'line-color': c.dark ? '#00000080' : ['get', 'edge'], 'line-width': wide(9) }} />
        <Line id="strong" data={strong} paint={{ 'line-color': ['get', 'color'], 'line-width': wide(5.5) }} />
        <Line id="walk" data={walk} paint={{ 'line-color': '#2f6fe0', 'line-width': 4, 'line-opacity': 0.85 }} />
        {stops.map((s) => (s === own || room.has(`p${s.id}`)) && (
          <Marker key={s.id} id={`stop-${s.id}`} lngLat={[s.lng, s.lat]} onPress={() => !picking && setTapped({ stop: s })}><View collapsable={false} accessibilityLabel={s.name} style={{ width: s === own ? 28 : 18, height: s === own ? 28 : 18, borderRadius: 14, borderWidth: s === own ? 3 : 4, borderColor: s === own ? '#1a1a1a' : darker(color), backgroundColor: s === own ? '#f5b31b' : '#fff', alignItems: 'center', justifyContent: 'center' }}>{s === own && <Icon name="human-greeting-variant" size={16} c="#1a1a1a" />}</View></Marker>
        ))}
        {stops.map((s) => { const side = room.get(`n${s.id}`); return side ? (
          <Marker key={`${s.id}-${side}`} id={`name-${s.id}`} lngLat={[s.lng, s.lat]} anchor={side === 'below' ? 'top' : 'bottom'} offset={[0, side === 'below' ? 14 : -14]}><View collapsable={false} style={{ maxWidth: 180, borderRadius: 7, paddingHorizontal: 7, paddingVertical: 2, backgroundColor: s === own ? c.go : c.card }}><T size={12} w={600} c={s === own ? 'onGo' : 'text'} numberOfLines={1} maxFontSizeMultiplier={1}>{s.name}</T></View></Marker>
        ) : null; })}
        {v.here && <Marker id="me" lngLat={[v.here.lng, v.here.lat]}><View collapsable={false} style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center', elevation: 3 }}><View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: '#2f6fe0' }} /></View></Marker>}
        {v.here && !waitsAt && !ride && <Marker id="me-name" lngLat={[v.here.lng, v.here.lat]} anchor="top" offset={[0, 14]}><View collapsable={false} style={{ borderRadius: 7, paddingHorizontal: 7, paddingVertical: 2, backgroundColor: '#2f6fe0' }}><T size={12} w={800} c="#fff" maxFontSizeMultiplier={1}>{t.you}</T></View></Marker>}
        {buses.map((b) => <Vehicle key={b.busId} id={`bus-${b.busId}`} lat={b.lat} lng={b.lng} heading={b.heading} bearing={seen.bearing} still={buses.length > MANY} faded={!usual(b)} color={v.lineOf(b)?.color ?? '#7a7f8f'} mine={tapped?.bus === b.busId} name={room.has(`b${b.busId}`) ? b.name : null} onPress={picking ? undefined : () => setTapped({ bus: b.busId })} />)}
        {tapped?.road && <Marker key={`tap${tapped.road.lat},${tapped.road.lng}`} id="road-spot" lngLat={[tapped.road.lng, tapped.road.lat]}><View collapsable={false} style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 5, borderColor: c.go, backgroundColor: '#fff', elevation: 5 }} /></Marker>}
        {waitsAt && <WaitMark key={`mine${waitsAt.lat},${waitsAt.lng}`} own id="my-wait" lat={waitsAt.lat} lng={waitsAt.lng} text={t.you} label={t.waitOn} onPress={() => setTapped({ mine: true })} />}
      </MapView>
      {!picking && <PullZone top={inset.top} more={find} />}
      {state !== 'ready' && <View pointerEvents="none" style={{ position: 'absolute', left: 24, right: 24, top: '42%', alignItems: 'center', gap: 8 }}>{state === 'loading' ? <ActivityIndicator size="large" color={c.accent} /> : <T center w={600}>{t.noMap}</T>}</View>}
      {(picking || !linked) && <View pointerEvents={picking ? 'auto' : 'none'} style={{ position: 'absolute', top: inset.top + 8, left: 12, right: 12, backgroundColor: picking ? c.go : c.card, borderRadius: 14, borderWidth: 1, borderColor: c.line, paddingLeft: 14, paddingVertical: 6, minHeight: 48, flexDirection: 'row', alignItems: 'center' }}>
        <T w={800} c={picking ? 'onGo' : 'text'} style={{ flex: 1 }}>{picking ? t.tapHere : t.noNet}</T>{picking && <Btn small kind="quiet" accessibilityLabel={t.close} icon="close" onPress={() => goTo('home', { picking: false })} />}
      </View>}
      {afoot && !picking && <Cross v={v} left={left} top={inset.top + 8 + (linked ? 0 : 56)} />}
      <View style={{ position: 'absolute', right: 12, bottom: tapped ? undefined : 16, top: tapped ? inset.top + (afoot ? 150 : 70) : undefined, gap: 10 }}>
        {main.length > 0 && <Tool icon="map-marker-path" label={t.wholeRoute} onPress={whole} />}
        <Tool icon="crosshairs-gps" label={t.useHere} onPress={() => (v.here && !v.here.manual ? go(v.here.lat, v.here.lng) : find(true).then(() => { shownFor.current = null; }))} />
      </View>
      {here.state === 'finding' && !v.here && !picking && <View pointerEvents="none" style={{ position: 'absolute', bottom: 20, left: 16, backgroundColor: c.card, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 }}><Hint>{t.finding}</Hint></View>}
      {tapped && !picking && <Tapped at={tapped} v={v} onClose={() => setTapped(null)} />}
    </>
  );
}
/** A broken line, made of short ones: see Line. */
const DASHES = 8, dashes = (a, b) => {
  const at = (part) => [a.lat + (b.lat - a.lat) * part, a.lng + (b.lng - a.lng) * part];
  return { type: 'FeatureCollection', features: Array.from({ length: DASHES }, (_, i) => line_([at(i / DASHES), at((i + 0.5) / DASHES)]).features[0]) };
};
/** The last bit on foot: straight across, or the real way. Straight is worked out here; the real way is asked for by a press only. */
function Cross({ v, left, top }) {
  const t = useWords(), c = useColors(), byReal = usePref('cross') === 'real', { busy, error } = useCross();
  const go = () => real(v.here, v.walkTo), straightAway = Math.round(metres(v.here, v.walkTo)), atStop = v.stop && metres(v.stop, v.walkTo) < 80, bus = atStop ? v.bus?.eta?.seconds : v.chosen?.atRoad?.seconds;
  const minutes = byReal ? left?.minutes : walkMinutes(straightAway), meters = byReal ? left?.meters : straightAway;
  const half = (on, label, onPress) => <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress} android_ripple={{ color: c.ripple }} style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.brand : undefined, borderRadius: 11 }}><T w={on ? 800 : 600} c={on ? 'onBrand' : 'text'} numberOfLines={1} maxFontSizeMultiplier={1.2}>{label}</T></Pressable>;
  return (
    <View style={{ position: 'absolute', top, left: 12, right: 12, backgroundColor: c.card, borderRadius: 14, borderWidth: 1, borderColor: c.line, padding: 4, elevation: 4 }}>
      <View style={{ flexDirection: 'row', gap: 4 }}>{half(!byReal, t.crossStraight, straight)}{half(byReal, t.crossReal, go)}</View>
      <Pressable accessibilityRole={byReal && !left ? 'button' : undefined} disabled={!byReal || !!left || busy} onPress={go} style={{ paddingHorizontal: 10, paddingTop: 6, paddingBottom: 5 }}>
        {minutes != null && <T w={800}>{minutes ? `${t.n(minutes)} ${t.minute} ${t.walkThere}` : t.atStop}{meters && minutes ? <T w={600} c="muted">, {t.far(meters)}</T> : null}{bus != null ? <T w={600}>  •  {t.tabHome}: {until(t, bus)}</T> : null}</T>}
        {byReal ? (left || busy || error ? <Hint size={14}>{busy ? t.crossBusy : error ? t[error] ?? error : t.crossVia}</Hint> : <T w={600} c="accent" style={{ paddingVertical: 6 }}>{t.crossAsk}</T>) : <Hint size={13}>{t.crossNote}{t.stopMark} {t.crossSafe}</Hint>}
      </Pressable>
    </View>
  );
}
/** What was pressed, in one card at the bottom. */
function Tapped({ at, v, onClose }) {
  const t = useWords(), c = useColors(), b = at.bus != null ? v.list.find((x) => x.busId === at.bus) : null, w = useWaiting(), waits = w.stopId != null || !!w.spot;
  useEffect(() => { if (at.mine && !waits) onClose(); }, [at.mine, waits]); // eslint-disable-line
  if (at.mine || at.road) return (
    <View style={{ position: 'absolute', left: 12, right: 12, bottom: 14, backgroundColor: c.card, borderRadius: 16, borderWidth: 1, borderColor: c.line, padding: 14, gap: 8, elevation: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name="human-greeting-variant" /><T size={18} w={800} style={{ flex: 1 }}>{at.mine ? t.waitOn : at.road.name ?? t.onRoad}</T><Btn small kind="quiet" icon="close" accessibilityLabel={t.close} onPress={onClose} /></View>
      {at.road?.line ? <Hint>{at.road.line}</Hint> : null}
      <Trouble text={w.error} />
      {at.mine ? <Btn small kind="plain" busy={w.busy} label={t.waitOff} onPress={() => wait(null)} /> : <Btn icon="hand-back-left-outline" busy={w.busy} label={t.waitHere} onPress={async () => { if (await wait(at.road)) onClose(); }} />}
    </View>
  );
  if (at.bus != null && !b) return null;
  const ids = at.stop && samePlace(at.stop, v.lines), coming = ids ? v.list.map((x) => ({ x, e: x.online && !x.waiting && x.etas?.find((e) => ids.has(e.stopId)) })).filter(({ e }) => e?.seconds != null).sort((p, q) => p.e.seconds - q.e.seconds).slice(0, 3) : [];
  const comes = ids && tripTo(ids, v.lines, v.every);
  const next = b?.waiting ? null : b?.etas?.[0], say = b && b.trip ? going(t, b) : null;
  return (
    <View style={{ position: 'absolute', left: 12, right: 12, bottom: 14, backgroundColor: c.card, borderRadius: 16, borderWidth: 1, borderColor: c.line, padding: 14, gap: 8, elevation: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name={b ? 'bus-side' : 'map-marker'} /><T size={18} w={800} style={{ flex: 1 }}>{b?.name ?? at.stop.name}</T><Btn small kind="quiet" icon="close" accessibilityLabel={t.close} onPress={onClose} style={{ paddingHorizontal: 6 }} /></View>
      {b ? (
        <>
          <Hint>{v.lineOf(b)?.name ?? t.noFixed}</Hint>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>{say && <Pill tone={say[1]}>{say[0]}</Pill>}{b.status && b.status !== 'broken' ? <Pill tone="done">{t[b.status]}</Pill> : null}</View>
          {next && <T>{t.next}: <T w={800}>{next.name}</T>{next.seconds != null ? `, ${until(t, next.seconds)}` : ''}</T>}
          {b.eta && b.eta.stopId !== next?.stopId && <T>{v.stop?.name}: <T w={800}>{until(t, b.eta.seconds)}</T></T>}
        </>
      ) : (
        <>
          {coming.map(({ x, e }) => <View key={x.busId} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}><T style={{ flex: 1 }} numberOfLines={1}>{x.name}</T><T w={800}>{until(t, e.seconds)}</T></View>)}
          {!coming.length && <Hint>{t.noBus}</Hint>}
          {comes && !w.ride && !(w.stopId != null && ids.has(w.stopId)) && <><Trouble text={w.error} /><Btn icon="hand-back-left-outline" busy={w.busy} label={t.waitHere} onPress={async () => { if (await wait(comes)) onClose(); }} /></>}
          {v.own?.id === at.stop.id ? <View style={{ flexDirection: 'row', gap: 6 }}><Icon name="check" c="okFg" /><T w={600} c="okFg">{t.myStop}</T></View> : <Btn small label={t.myStopSet} onPress={() => { chooseStop(at.stop.id, v.routes); onClose(); }} />}
        </>
      )}
    </View>
  );
}
