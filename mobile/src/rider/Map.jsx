// The map of a rider: the roads, their stops, the vehicles, and the way to the stop. It exists only while somebody looks at it:
// a map is the most expensive thing in the app, for the memory and for the battery.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { Camera, GeoJSONSource, Layer, Map as MapView, Marker } from '@maplibre/maplibre-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { darker, metres, pathOf } from '../common/line.js';
import { declutter, nameWidth } from '../common/declutter.js';
import { DARK, LIGHT, Line, line_, PullZone, Tool, useAwakeScreen, Vehicle, WaitMark, wide } from '../common/mapbits.jsx';
import { Btn, Hint, Icon, Pill, T, Trouble, useWords } from '../common/ui.jsx';
import { useColors } from '../common/look.js';
import { useGet, useLive, usual } from '../common/live.js';
import { going, until } from './BusCard.jsx';
import { find, standAt, useHere } from './here.js';
import { adopt, chooseStop, chooseTrip, goTo, nav, useLook } from './live.js';
import { forgetWalks, real, straight, useCross, useWalk } from './cross.js';
import { usePref } from '../common/prefs.js';
import { dayKey, inDays, lineAt, lineHit, linesOn, samePlace, timesAt, tripTo, waitPoint, walkMinutes, WALKED_M, wayLeft } from './pick.js';
import { troubleOf } from './words.js';
import { useWaiting, wait } from './waiting.js';

const TAP_PX = 30, MANY = 25, STOPS_ZOOM = 12.5, BACK = 7, AHEAD = 7, ISLAND = 52;
const geo = (points, props) => ({ type: 'Feature', properties: props, geometry: { type: 'LineString', coordinates: points.map(([a, b]) => [b, a]) } });
const all_ = (features) => ({ type: 'FeatureCollection', features });

export default function MapPage() { const c = useColors(), on = useAwakeScreen(); return <View style={{ flex: 1, backgroundColor: c.bg }}>{on && <TheMap />}</View>; }

function TheMap() {
  const t = useWords(), c = useColors(), inset = useSafeAreaInsets(), camera = useRef(null), v = useLook(), here = useHere();
  const ride = useWaiting((s) => !!s.ride), base = useLive((s) => s.me?.org?.base), linked = useLive((s) => s.linked), focus = nav.use((s) => s.focus), picking = nav.use((s) => s.picking);
  const [seen, setSeen] = useState({ zoom: 13, bearing: 0, pitch: 0, box: null }), [state, setState] = useState('loading'), [tapped, setTapped] = useState(null); // tapped: { stop }, { bus: id }, { road: a point where one can wait }, { spot: a point of a road, trip: the trip that runs there, reach: metres } or { mine: true }
  // The day shown: 0 today, else days before or after. Another day is only to look at: its routes, no buses, nothing to press that acts.
  const [day, setDay] = useState(0), [days, setDays] = useState(false), other = useGet(day ? `/board?date=${dayKey(inDays(day))}` : null, { lasting: false }), ended = useLive((s) => s.over.join()), had = useRef(ended);
  useEffect(() => { if (focus || picking) setDay(0); }, [focus, picking]);
  useEffect(() => { if (had.current !== ended) { had.current = ended; forgetWalks(); } }, [ended]); // a trip ended: the walks are worked out again
  const lines = useMemo(() => linesOn(day ? other.data : v.board, v, !day), [day, other.data, v.board, v.lines, v.byId]); // eslint-disable-line

  // The one that matters: what was asked for, else the chosen route, else the one of my stop, else the nearest.
  const trip = focus ? focus.trip : v.mine && (!v.mine.auto || v.mine.line.id == null) ? v.mine.line.tripId : null, wanted = focus || trip ? null : v.route ?? v.mine?.line.id ?? (v.own ? lines.find((l) => l.stops.some((s) => s.id === v.own.id))?.id : v.chosen?.routeId);
  const main = useMemo(() => lines.filter((l) => (trip ? l.tripId === trip : wanted != null && l.id === wanted)), [lines, trip, wanted]), others = useMemo(() => lines.filter((l) => !main.includes(l) && !v.route), [lines, main, v.route]);
  const strong = useMemo(() => all_(main.map((l) => [l, pathOf(l)]).filter(([, p]) => p.length > 1).map(([l, p]) => geo(p, { color: l.color ?? '#5666b0', edge: darker(l.color ?? '#5666b0') }))), [main]);
  const weak = useMemo(() => all_(others.map((l) => [l, pathOf(l)]).filter(([, p]) => p.length > 1).map(([l, p]) => geo(p, { color: l.color ?? '#5666b0' }))), [others]);
  const dots = useMemo(() => all_(others.flatMap((l) => l.stops).map((s) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [s.lng, s.lat] } }))), [others]);
  // What was tapped may be of another route, of which nothing live is known: it is looked at while it is open.
  const peekStop = day ? null : tapped?.stop ?? null, peekTrip = tapped?.road?.tripId ?? tapped?.trip ?? null;
  useEffect(() => { nav.set({ peek: peekStop ? { stop: peekStop } : peekTrip ? { trip: peekTrip } : null }); return () => nav.set({ peek: null }); }, [peekStop, peekTrip]);
  useEffect(() => { // its vehicle is known now: one can wait there
    const road = tapped?.trip && !ride ? waitPoint(tapped.spot, v.lines, v.every, tapped.reach) : null;
    if (road) setTapped({ road });
  }, [tapped, v.every]); // eslint-disable-line
  const afoot = !day && !!v.here && !!v.walkTo && metres(v.here, v.walkTo) < WALKED_M, asked = useCross((s) => s.way), byReal = usePref('cross') === 'real', left = afoot && byReal ? wayLeft(asked, v.here, v.walkTo) : null, found = left ? asked : null;
  const walk = useMemo(() => (afoot && !byReal ? dashes(v.here, v.walkTo) : line_(found && [...found.path, [v.walkTo.lat, v.walkTo.lng]])), [afoot, found, byReal, v.here, v.walkTo?.lat, v.walkTo?.lng]); // eslint-disable-line

  const spot = useWaiting((s) => s.spot), stopId = useWaiting((s) => s.stopId), waitsAt = day ? null : spot ?? (stopId != null ? v.lines.flatMap((l) => l.stops).find((s) => s.id === stopId) : null);
  const inBox = (p) => !seen.box || (p.lng >= seen.box[0] && p.lng <= seen.box[2] && p.lat >= seen.box[1] && p.lat <= seen.box[3]);
  const buses = day ? [] : v.list.filter((b) => b.lat != null && !b.waiting && (usual(b) || b.trip) && inBox(b));
  const mainStops = [...new Map(main.flatMap((l) => l.stops).map((s) => [`${s.lat.toFixed(4)},${s.lng.toFixed(4)}`, s])).values()], own = day ? null : v.stop, first = own && [own, ...mainStops.filter((s) => !v.ids.has(s.id))];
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
    const reach = (TAP_PX * 78_271.5 * Math.cos((lat * Math.PI) / 180)) / 2 ** seen.zoom, close = (list) => list.map((x) => [metres(x, { lat, lng }), x]).filter(([d]) => d < reach).sort((a, b) => a[0] - b[0])[0]?.[1];
    // Shown on the road of another route: that route becomes mine, and so its stop, its bus and the walk to it.
    if (picking) { standAt(lat, lng); adopt(lineAt({ lat, lng }, lines, Math.max(150, reach)), v.routes); goTo('home', { picking: false }); return; }
    const bus = close(buses), stop = !bus && close([...stops, ...(seen.zoom >= STOPS_ZOOM ? others.flatMap((l) => l.stops) : [])]);
    if (day) { setTapped(stop ? { stop } : null); return; }
    const road = !bus && !stop && !ride ? waitPoint({ lat, lng }, v.lines, v.every, Math.min(300, Math.max(40, reach))) : null;
    const near = Math.min(300, Math.max(40, reach)), hit = !bus && !stop && !road && !ride ? lineAt({ lat, lng }, lines, near) : null, point = v.here || hit?.tripId ? hit?.point : null;
    setTapped(bus ? { bus: bus.busId } : stop ? { stop } : road ? { road } : point ? { spot: point, trip: hit.tripId, reach: near } : null);
  };
  const onMove = (e) => { const n = e.nativeEvent, [w, s, x, y] = n.bounds ?? []; const px = ((x - w) || 0) * 0.2, py = ((y - s) || 0) * 0.2; setSeen({ zoom: Math.round(n.zoom * 4) / 4, bearing: Math.round(n.bearing / 5) * 5, pitch: Math.round((n.pitch ?? 0) / 10) * 10, box: n.bounds ? [w - px, s - py, x + px, y + py] : null }); };
  const begin = target ?? v.here ?? own ?? main[0]?.stops[0] ?? base ?? { lat: 23.8, lng: 90.4 }, color = main[0]?.color ?? c.brand;
  // How far on foot to what was tapped, today: from where the rider is.
  const aim = tapped?.stop ?? tapped?.road ?? tapped?.spot, walkTo = !day && !ride && !picking && v.here && aim && metres(v.here, aim) >= 30 ? aim : null;
  const board = day ? other : { data: v.board, error: v.error }, note = !board.data || !v.routes ? (board.error ? t.say(troubleOf(board.error)) : day ? t.loading : null) : !lines.length ? t.noTrips : day ? t.viewOnly : null;
  const top = inset.top + 8 + (linked ? 0 : 56), pick = (n) => { setDay(n); setDays(false); setTapped(null); };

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
        {walkTo && <WalkTime key={`walk${walkTo.lat},${walkTo.lng}`} from={v.here} to={walkTo} high={!!tapped.stop} />}
        {(tapped?.road ?? tapped?.spot) && <Marker key={`tap${(tapped.road ?? tapped.spot).lat},${(tapped.road ?? tapped.spot).lng}`} id="road-spot" lngLat={[(tapped.road ?? tapped.spot).lng, (tapped.road ?? tapped.spot).lat]}><View collapsable={false} style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 5, borderColor: c.go, backgroundColor: '#fff', elevation: 5 }} /></Marker>}
        {waitsAt && <WaitMark key={`mine${waitsAt.lat},${waitsAt.lng}`} own id="my-wait" lat={waitsAt.lat} lng={waitsAt.lng} text={t.you} label={t.waitOn} onPress={() => setTapped({ mine: true })} />}
      </MapView>
      {!picking && <PullZone top={inset.top} more={find} />}
      {state !== 'ready' && <View pointerEvents="none" style={{ position: 'absolute', left: 24, right: 24, top: '42%', alignItems: 'center', gap: 8 }}>{state === 'loading' ? <ActivityIndicator size="large" color={c.accent} /> : <T center w={600}>{t.noMap}</T>}</View>}
      {(picking || !linked) && <View pointerEvents={picking ? 'auto' : 'none'} style={{ position: 'absolute', top: inset.top + 8, left: 12, right: 12, backgroundColor: picking ? c.go : c.card, borderRadius: 14, borderWidth: 1, borderColor: c.line, paddingLeft: 14, paddingVertical: 6, minHeight: 48, flexDirection: 'row', alignItems: 'center' }}>
        <T w={800} c={picking ? 'onGo' : 'text'} style={{ flex: 1 }}>{picking ? t.tapHere : t.noNet}</T>{picking && <Btn small kind="quiet" accessibilityLabel={t.close} icon="close" onPress={() => goTo('home', { picking: false })} />}
      </View>}
      {afoot && !picking && <Cross v={v} left={left} top={top + ISLAND} />}
      {!picking && <Island day={day} top={top} open={days} note={note} onOpen={() => setDays(!days)} onDay={pick} />}
      <View style={{ position: 'absolute', right: 12, bottom: tapped && !tapped.spot ? undefined : 16, top: tapped && !tapped.spot ? inset.top + ISLAND + (afoot ? 150 : 70) : undefined, gap: 10 }}>
        {main.length > 0 && <Tool icon="map-marker-path" label={t.wholeRoute} onPress={whole} />}
        <Tool icon="crosshairs-gps" label={t.useHere} onPress={() => (v.here && !v.here.manual ? go(v.here.lat, v.here.lng) : find(true).then(() => { shownFor.current = null; }))} />
      </View>
      {here.state === 'finding' && !v.here && !picking && <View pointerEvents="none" style={{ position: 'absolute', bottom: 20, left: 16, backgroundColor: c.card, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 }}><Hint>{t.finding}</Hint></View>}
      {tapped && !picking && !tapped.spot && <Tapped at={tapped} v={v} lines={lines} board={day ? other.data : null} onClose={() => setTapped(null)} />}
    </>
  );
}
/** A broken line, made of short ones: see Line. */
const DASHES = 8, dashes = (a, b) => {
  const at = (part) => [a.lat + (b.lat - a.lat) * part, a.lng + (b.lng - a.lng) * part];
  return { type: 'FeatureCollection', features: Array.from({ length: DASHES }, (_, i) => line_([at(i / DASHES), at((i + 0.5) / DASHES)]).features[0]) };
};
/** The day the map shows, as a small island at the top. Pressed: a strip of the days around today, without a whole month. */
function Island({ day, top, open, note, onOpen, onDay }) {
  const t = useWords(), c = useColors(), strip = useRef(null), fg = day ? 'onBrand' : 'text';
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top, left: 12, right: 12, alignItems: 'center', gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: c.line, backgroundColor: day ? c.brand : c.card, paddingLeft: 12, paddingRight: day ? 2 : 10, elevation: 4 }}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${t.dayOf(inDays(day))}. ${t.chooseDay}`} onPress={onOpen} hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}><Icon name="calendar-clock-outline" size={18} c={fg} /><T w={800} c={fg} maxFontSizeMultiplier={1.2}>{t.dayOf(inDays(day))}</T><Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} c={fg} /></Pressable>
        {day ? <Pressable accessibilityRole="button" accessibilityLabel={t.backToday} onPress={() => onDay(0)} hitSlop={6} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={18} c={fg} /></Pressable> : null}
      </View>
      {open && <View style={{ alignSelf: 'stretch', backgroundColor: c.card, borderRadius: 14, borderWidth: 1, borderColor: c.line, paddingVertical: 6, elevation: 4 }}>
        <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 6 }}>{Array.from({ length: BACK + AHEAD + 1 }, (_, i) => i - BACK).map((n) => { const on = n === day; return (
          <Pressable key={n} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => onDay(n)} onLayout={on ? (e) => strip.current?.scrollTo({ x: Math.max(0, e.nativeEvent.layout.x - 100), animated: false }) : undefined} android_ripple={{ color: c.ripple }} style={{ minHeight: 44, minWidth: 64, paddingHorizontal: 10, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.text : n ? undefined : c.soft }}><T size={14} w={on || !n ? 800 : 600} c={on ? 'bg' : n < 0 ? 'muted' : 'text'} numberOfLines={1} maxFontSizeMultiplier={1.2}>{t.dayOf(inDays(n))}</T></Pressable>); })}</ScrollView>
      </View>}
      {note && !open ? <View pointerEvents="none" style={{ backgroundColor: c.card, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, elevation: 3 }}><Hint size={13} center>{note}</Hint></View> : null}
    </View>
  );
}
/** "about 6 min" on foot over what was tapped: along the streets when the server says it in time, else straight across. `high`: above the name of a stop. */
function WalkTime({ from, to, high }) {
  const t = useWords(), got = useWalk(from, to);
  return <Marker id="walk-time" lngLat={[to.lng, to.lat]} anchor="bottom" offset={[0, high ? -40 : -16]}><View collapsable={false} accessibilityLabel={got ? `${t.about} ${t.n(got.minutes)} ${t.minute} ${t.walkThere}` : t.wait} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 24, borderRadius: 9, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: '#2f6fe0', elevation: 5 }}><Icon name="walk" size={15} c="#fff" />{got ? <T size={13} w={800} c="#fff" maxFontSizeMultiplier={1}>{t.about} {t.n(got.minutes)} {t.minute}</T> : <ActivityIndicator size="small" color="#fff" />}</View></Marker>;
}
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
function Tapped({ at, v, lines, board, onClose }) {
  const t = useWords(), c = useColors(), b = at.bus != null ? v.list.find((x) => x.busId === at.bus) : null, w = useWaiting(), waits = w.stopId != null || !!w.spot;
  useEffect(() => { if (at.mine && !waits) onClose(); }, [at.mine, waits]); // eslint-disable-line
  // Another day: what came or comes to this place that day, and nothing to press.
  if (board) { const times = at.stop ? timesAt(board, samePlace(at.stop, lines), v.byId) : []; return at.stop ? (
    <View style={{ position: 'absolute', left: 12, right: 12, bottom: 14, backgroundColor: c.card, borderRadius: 16, borderWidth: 1, borderColor: c.line, padding: 14, gap: 8, elevation: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name="map-marker" /><T size={18} w={800} style={{ flex: 1 }}>{at.stop.name}</T><Btn small kind="quiet" icon="close" accessibilityLabel={t.close} onPress={onClose} style={{ paddingHorizontal: 6 }} /></View>
      {times.slice(0, 6).map((x) => <View key={x.key} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}><T style={{ flex: 1 }} numberOfLines={1}>{x.name}{x.bus ? <T c="muted">, {x.bus}</T> : null}</T><T w={800}>{x.starts ? `${t.leaves} ${t.at(x.at)}` : t.at(x.at)}</T></View>)}
      {!times.length && <Hint>{t.noTrips}</Hint>}
      <Hint size={14}>{t.viewOnly}</Hint>
    </View>
  ) : null; }
  if (at.mine || at.road) return (
    <View style={{ position: 'absolute', left: 12, right: 12, bottom: 14, backgroundColor: c.card, borderRadius: 16, borderWidth: 1, borderColor: c.line, padding: 14, gap: 8, elevation: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name="human-greeting-variant" /><T size={18} w={800} style={{ flex: 1 }}>{at.mine ? t.waitOn : at.road.name ?? t.onRoad}</T><Btn small kind="quiet" icon="close" accessibilityLabel={t.close} onPress={onClose} /></View>
      {at.road?.line ? <Hint>{at.road.line}</Hint> : null}
      <Trouble text={w.error} />
      {at.mine ? <Btn small kind="plain" busy={w.busy} label={t.waitOff} onPress={() => wait(null)} /> : <Btn icon="hand-back-left-outline" busy={w.busy} label={t.waitHere} onPress={async () => { if (await wait(at.road)) { adopt(at.road, v.routes); onClose(); } }} />}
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
          {b.trip && !w.ride && b.trip.id !== v.mine?.line.tripId && <Btn small kind="plain" label={t.pickBus} onPress={() => { chooseTrip(b.trip.id); onClose(); goTo('home', { focus: null }); }} />}
        </>
      ) : (
        <>
          {coming.map(({ x, e }) => <View key={x.busId} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}><T style={{ flex: 1 }} numberOfLines={1}>{x.name}</T><T w={800}>{until(t, e.seconds)}</T></View>)}
          {!coming.length && <Hint>{t.noBus}</Hint>}
          {comes && !w.ride && !(w.stopId != null && ids.has(w.stopId)) && <><Trouble text={w.error} /><Btn icon="hand-back-left-outline" busy={w.busy} label={t.waitHere} onPress={async () => { if (await wait(comes)) { const l = v.lines.find((x) => x.tripId === comes.tripId); adopt(l && lineHit(l, at.stop), v.routes); onClose(); } }} /></>}
          {v.own?.id === at.stop.id ? <View style={{ flexDirection: 'row', gap: 6 }}><Icon name="check" c="okFg" /><T w={600} c="okFg">{t.myStop}</T></View> : <Btn small label={t.myStopSet} onPress={() => { chooseStop(at.stop.id, v.routes); onClose(); }} />}
        </>
      )}
    </View>
  );
}
