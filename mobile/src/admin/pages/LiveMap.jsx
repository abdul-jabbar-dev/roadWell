// The Map tab: every vehicle of the place live, with the line of its route, and where riders wait. A press on a vehicle opens
// its card in a sheet (this tab is no Stack). Opened from Today with `focus` ({ busId }), it shows that one and has Back.
// Kept light like the maps of the other apps: only vehicles with a position, only those in sight, drawn without gliding when
// there are many, and no map at all while the app is in the background.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Camera, Map as MapView, Marker } from '@maplibre/maplibre-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { darker, isPlace, linesOf, pathOf } from '../../common/line.js';
import { boxOf } from '../../common/way.js';
import { declutter, nameWidth } from '../../common/declutter.js';
import { DARK, LIGHT, Line, PullZone, Tool, useAwakeScreen, Vehicle, WaitMark, wide } from '../../common/mapbits.jsx';
import { Empty, Hint, Pill, Row, Rows, Sheet, T, useWords } from '../../common/ui.jsx';
import { useColors } from '../../common/look.js';
import { useShown } from '../../common/Shell.jsx';
import { useGet, useLive } from '../live.js';
import { useNav } from '../nav.jsx';
import { usePlace } from '../place.js';
import { SearchBox, useSearch } from '../kit.jsx';
import { liveList, tripState, waitPlaces } from './today.sums.js';
import BusSheet from './LiveMapBus.jsx';
import Tell, { stateText } from './Tell.jsx';
import '../words/today.js';

const MANY = 25, STOPS_ZOOM = 12.5, GREY = '#7a7f8f', NONE = [];
const all_ = (features) => ({ type: 'FeatureCollection', features });
const geo = (points, props) => ({ type: 'Feature', properties: props, geometry: { type: 'LineString', coordinates: points.map(([a, b]) => [b, a]) } });

export default function LiveMap({ focus }) {
  const c = useColors(), awake = useAwakeScreen(), shown = useShown(), on = awake && shown; // opened from Today, it goes when another tab is looked at
  return <View style={{ flex: 1, backgroundColor: c.bg }}>{on && <TheMap focus={focus} />}</View>;
}

/** The routes and trips of the place, as lines: each running trip as it really drives, else its route. */
export function useLines(place) {
  const buses = useLive((s) => s.buses), trips = useMemo(() => [...buses.values()].map((b) => b.trip?.id).filter(Boolean).sort().join(), [buses]);
  const routes = useGet('/routes'), board = useGet('/board', { on: trips }); // a trip that ends by itself changes no list
  return useMemo(() => {
    const mine = (Array.isArray(routes.data) ? routes.data : []).filter((r) => place.inPlace(r.branch_id));
    const day = board.data && { ...board.data, trips: (board.data.trips ?? []).filter((x) => place.inPlace(x.branchId)) };
    return { routes: mine, known: !!routes.data, board: day, error: routes.error ?? board.error, reload: () => { routes.reload(); board.reload(); }, ...linesOf(mine, day?.trips) };
  }, [routes.data, board.data, routes.error, board.error, place.id, place.company]); // eslint-disable-line
}

function TheMap({ focus }) {
  const t = useWords(), c = useColors(), inset = useSafeAreaInsets(), nav = useNav(), place = usePlace(), camera = useRef(null);
  const buses = useLive((s) => s.buses), linked = useLive((s) => s.linked), spots = useLive((s) => s.spots), base = useLive((s) => s.me?.org?.base);
  const { lines, lineOf } = useLines(place);
  const [seen, setSeen] = useState({ zoom: 12, bearing: 0, pitch: 0, box: null }), [state, setState] = useState('loading');
  const [picked, setPicked] = useState(focus?.busId ?? null), [follow, setFollow] = useState(null), [list, setList] = useState(false), [tell, setTell] = useState(null), [waits, setWaits] = useState(null);
  // Someone who may follow every branch sees all vehicles; lines stay those of the place.
  const all = useMemo(() => liveList(buses, place.follows ? null : place.inPlace), [buses, place.id, place.follows, place.company]); // eslint-disable-line
  const placed = useMemo(() => all.filter(isPlace), [all]);
  const bus = all.find((b) => b.busId === picked) ?? null, main = bus ? lineOf(bus) : null;
  const inBox = (p) => !seen.box || (p.lng >= seen.box[0] && p.lng <= seen.box[2] && p.lat >= seen.box[1] && p.lat <= seen.box[3]);
  const shown = placed.filter((b) => inBox(b) || b.busId === picked || b.busId === follow);

  const strong = useMemo(() => { const p = pathOf(main); return all_(p.length > 1 ? [geo(p, { color: main.color ?? '#5666b0', edge: darker(main.color ?? '#5666b0') })] : NONE); }, [main]);
  const weak = useMemo(() => all_(lines.filter((l) => l !== main).map((l) => [l, pathOf(l)]).filter(([, p]) => p.length > 1).map(([l, p]) => geo(p, { color: l.tripId ? l.color ?? '#5666b0' : '#9aa5b8' }))), [lines, main]);
  const stops = useMemo(() => (Array.isArray(main?.stops) ? main.stops : NONE).map((s, i) => ({ ...s, k: `${s.id}.${i}` })).filter(isPlace), [main]);
  const trips = useMemo(() => new Set(lines.map((l) => l.tripId).filter(Boolean)), [lines]);
  const wait = useMemo(() => waitPlaces(spots, trips), [spots, trips]);
  const room = declutter([
    ...shown.map((b) => ({ id: `v${b.busId}`, lat: b.lat, lng: b.lng, w: 34, h: 34, must: true })),
    ...stops.map((s) => ({ id: `p${s.k}`, lat: s.lat, lng: s.lng, w: 20, h: 20 })),
    ...shown.map((b) => ({ id: `b${b.busId}`, lat: b.lat, lng: b.lng, w: nameWidth(b.name), h: 18, gap: 20 })),
    ...(seen.zoom >= STOPS_ZOOM ? stops.map((s) => ({ id: `n${s.k}`, lat: s.lat, lng: s.lng, w: nameWidth(s.name), h: 24, gap: 14 })) : NONE),
  ], seen);

  const move = (how, ...args) => { try { Promise.resolve(camera.current?.[how]?.(...args)).catch(() => {}); } catch { /* the next move comes */ } };
  const fit = (points) => {
    const box = boxOf(points);
    if (!box.every(Number.isFinite)) return;
    if (box[0] === box[2] && box[1] === box[3]) move('easeTo', { center: [box[0], box[1]], zoom: 15, duration: 600 });
    else move('fitBounds', box, { padding: { top: 110, right: 70, bottom: 110, left: 50 }, bearing: 0, pitch: 0, duration: 600 });
  };
  const whole = () => { setFollow(null); fit(main ? pathOf(main) : placed.length ? placed.map((b) => [b.lat, b.lng]) : lines.flatMap((l) => pathOf(l))); };
  // Once, when the map is there: the vehicle asked for, else everything.
  const done = useRef(false), target = picked != null && placed.find((b) => b.busId === picked);
  useEffect(() => {
    if (state !== 'ready' || done.current || (!placed.length && !lines.length)) return;
    done.current = true;
    if (target) move('easeTo', { center: [target.lng, target.lat], zoom: 15, duration: 600 }); else whole();
  }, [state, placed.length, lines.length]); // eslint-disable-line
  const followed = follow != null && placed.find((b) => b.busId === follow);
  useEffect(() => { if (followed && state === 'ready') move('easeTo', { center: [followed.lng, followed.lat], zoom: Math.max(seen.zoom, 15), duration: 900 }); }, [followed?.lat, followed?.lng, state]); // eslint-disable-line

  const onMove = (e) => {
    const n = e?.nativeEvent ?? {};
    if (!Number.isFinite(n.zoom)) return;
    const [w, s, x, y] = n.bounds ?? [], px = ((x - w) || 0) * 0.2, py = ((y - s) || 0) * 0.2;
    setSeen({ zoom: Math.round(n.zoom * 4) / 4, bearing: Math.round((n.bearing ?? 0) / 5) * 5, pitch: 0, box: n.bounds ? [w - px, s - py, x + px, y + py] : null });
  };
  const pick = (b) => { setPicked(b.busId); setList(false); if (isPlace(b)) move('easeTo', { center: [b.lng, b.lat], zoom: Math.max(seen.zoom, 14.5), duration: 600 }); };
  const start = target ? [target.lng, target.lat] : placed[0] ? [placed[0].lng, placed[0].lat] : isPlace(base) ? [base.lng, base.lat] : [90.4, 23.8];
  const onRoad = all.filter((b) => b.trip).length, top = inset.top + 8;

  return (
    <>
      <MapView androidView="texture" style={{ flex: 1 }} mapStyle={c.dark ? DARK : LIGHT} logo={false} compass={false} touchPitch={false} attributionPosition={{ bottom: 6, left: 6 }}
        onDidFinishLoadingStyle={() => setState('ready')} onDidFailLoadingMap={() => setState((s) => (s === 'ready' ? s : 'failed'))}
        onRegionWillChange={(e) => { if (e?.nativeEvent?.userInteraction) setFollow(null); }} onRegionDidChange={onMove}>
        <Camera ref={camera} initialViewState={{ center: start, zoom: target ? 15 : 12 }} minZoom={5} maxZoom={19} />
        {/* Always there, with or without a line, so that their order never changes. */}
        <Line id="weak" data={weak} paint={{ 'line-color': ['get', 'color'], 'line-width': wide(3), 'line-opacity': 0.55 }} />
        <Line id="edge" data={strong} paint={{ 'line-color': c.dark ? '#00000080' : ['get', 'edge'], 'line-width': wide(9) }} />
        <Line id="strong" data={strong} paint={{ 'line-color': ['get', 'color'], 'line-width': wide(5.5) }} />
        {stops.map((s) => room.has(`p${s.k}`) && (
          <Marker key={s.k} id={`stop-${s.k}`} lngLat={[s.lng, s.lat]}><View collapsable={false} accessibilityLabel={s.name} style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 4, borderColor: darker(main?.color ?? '#5666b0'), backgroundColor: '#fff' }} /></Marker>
        ))}
        {stops.map((s) => { const side = room.get(`n${s.k}`); return side ? (
          <Marker key={`${s.k}-${side}`} id={`name-${s.k}-${side}`} lngLat={[s.lng, s.lat]} anchor={side === 'below' ? 'top' : 'bottom'} offset={[0, side === 'below' ? 14 : -14]}><View collapsable={false} style={{ maxWidth: 180, borderRadius: 7, paddingHorizontal: 7, paddingVertical: 2, backgroundColor: c.card }}><T size={12} w={600} numberOfLines={1} maxFontSizeMultiplier={1}>{s.name}</T></View></Marker>
        ) : null; })}
        {wait.map((w) => <WaitMark key={`${w.key}-${w.n}`} id={`wait-${w.key}`} lat={w.lat} lng={w.lng} text={t.n(w.n)} label={`${t.n(w.n)} ${t.waitingHere}`} onPress={() => setWaits(w)} />)}
        {shown.map((b) => <Vehicle key={b.busId} id={`bus-${b.busId}`} lat={b.lat} lng={b.lng} heading={b.heading} bearing={seen.bearing} still={shown.length > MANY} faded={!b.online}
          color={b.online || b.waiting ? lineOf(b)?.color ?? c.brand : GREY} mine={b.busId === picked} name={room.has(`b${b.busId}`) || b.busId === picked ? b.name : null} onPress={() => setPicked(b.busId)} />)}
      </MapView>
      <PullZone top={inset.top} />
      {state !== 'ready' && <View pointerEvents="none" style={{ position: 'absolute', left: 24, right: 24, top: '42%', alignItems: 'center', gap: 8 }}>{state === 'loading' ? <ActivityIndicator size="large" color={c.accent} /> : <T center w={600}>{t.noMap}</T>}</View>}
      <View pointerEvents="box-none" style={{ position: 'absolute', top, left: 12, right: 12, flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
        {nav.depth ? <Tool icon="arrow-left" label={t.back} onPress={nav.back} /> : null}
        <View pointerEvents="none" style={{ flex: 1, alignItems: 'center' }}>
          <View style={{ backgroundColor: linked ? c.card : c.warn, borderRadius: 22, borderWidth: 1, borderColor: c.line, paddingHorizontal: 14, minHeight: 44, justifyContent: 'center', elevation: 4 }}>
            <T w={800} c={linked ? 'text' : 'onWarn'} maxFontSizeMultiplier={1.2}>{linked ? `${t.n(onRoad)} ${t.tdOnRoadNow}` : t.noNet}</T>
          </View>
          {!placed.length ? <View style={{ marginTop: 6, backgroundColor: c.card, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, elevation: 3 }}><Hint size={13} center>{t.tdNoPosition}</Hint></View> : null}
        </View>
      </View>
      <View style={{ position: 'absolute', right: 12, bottom: 16, gap: 10 }}>
        <Tool icon="bus-side" label={t.tdAllVehicles} onPress={() => setList(true)} />
        <Tool icon="map-marker-path" label={t.tdShowAll} onPress={whole} />
      </View>
      {list && <Vehicles all={all} lineOf={lineOf} onPick={pick} onClose={() => setList(false)} />}
      {bus && !list && tell == null && <BusSheet bus={bus} line={main} following={follow === bus.busId} onFollow={() => setFollow(follow === bus.busId ? null : bus.busId)}
        onTell={place.can('trips') && bus.trip ? () => setTell(bus.trip.id) : null} onClose={() => setPicked(null)} />}
      {tell != null && <Tell tripId={tell} onClose={() => setTell(null)} />}
      {waits && <Waiting at={waits} lines={lines} onClose={() => setWaits(null)} />}
    </>
  );
}

/** Every vehicle of the place in a list, to find one: a press shows it on the map. */
function Vehicles({ all, lineOf, onPick, onClose }) {
  const t = useWords(), sorted = useMemo(() => [...all].sort((a, b) => (!!b.trip - !!a.trip) || String(a.name).localeCompare(String(b.name))), [all]);
  const [q, setQ, found] = useSearch(sorted, (b) => [b.name, b.plate, b.trip?.driverName, lineOf(b)?.name]);
  return (
    <Sheet title={t.tdAllVehicles} lead={`${t.n(all.length)} ${t.tdVehicles}`} onClose={onClose}>
      {all.length > 8 && <SearchBox value={q} onChange={setQ} />}
      {found.length ? <Rows>{found.slice(0, 200).map((b, i) => (
        <Row key={b.busId} first={i === 0} icon="bus-side" title={b.name ?? t.tdVehicle} sub={[lineOf(b)?.name ?? b.trip?.title, b.trip?.driverName, !isPlace(b) && t.tdNoPlace].filter(Boolean).join(' · ')}
          right={b.trip ? <Pill tone={tripState(b).tone}>{stateText(t, b)}</Pill> : <Pill tone="done">{t.tdIdle}</Pill>} onPress={() => onPick(b)} />
      ))}</Rows> : <Empty icon="bus-side" title={all.length ? t.notFound : t.tdNoVehicles} />}
    </Sheet>
  );
}

/** Riders who wait at one place. */
function Waiting({ at, lines, onClose }) {
  const t = useWords(), line = lines.find((l) => l.tripId === at.tripId) ?? lines.find((l) => l.stops?.some((s) => s.id === at.stopId));
  const stop = line?.stops?.find((s) => s.id === at.stopId);
  return <Sheet title={`${t.n(at.n)} ${t.waitingHere}`} lead={[stop?.name ?? t.onRoad, line?.name].filter(Boolean).join(', ')} onClose={onClose}><Hint>{t.tdWaitNote}</Hint></Sheet>;
}
