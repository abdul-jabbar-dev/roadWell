// A small map for routes and places: the line, numbered stops, saved places, and the point that was just pressed.
// The same map library and streets as the rider and driver maps (common/mapbits.jsx). A press gives { lat, lng }.
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Camera, GeoJSONSource, Layer, Map as MapView, Marker } from '@maplibre/maplibre-react-native';
import STREETS from '../../common/streets.json';
import DARK from '../../common/streets-dark.json';
import { Icon, T, useWords } from '../../common/ui.jsx';
import { useColors } from '../../common/look.js';
import { boxOf } from '../../common/way.js';
import { isSpot } from './routes.sums.js';
import '../words/routes.js';

// The same streets and lines as common/mapbits.jsx; that file also sets the map cache when it loads, which the app does once
// already, so it is not loaded here.
const LIGHT = { ...STREETS, layers: STREETS.layers.filter((l) => l.type !== 'fill-extrusion').map((l) => { if (l.id !== 'building') return l; const { maxzoom, ...flat } = l; return flat; }) };
const ROUND = { 'line-cap': 'round', 'line-join': 'round' };
const wide = (n) => ['interpolate', ['linear'], ['zoom'], 11, n * 0.6, 17, n * 1.5];
const line_ = (points) => { const good = (points ?? []).filter((p) => Number.isFinite(p?.[0]) && Number.isFinite(p?.[1])); return { type: 'FeatureCollection', features: good.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: good.map(([lat, lng]) => [lng, lat]) } }] : [] }; };
/** Never with 'line-dasharray': the map library for Android does not draw such a line at all. */
const Line = ({ id, data, paint }) => <GeoJSONSource id={id} data={data} tolerance={0.1} maxzoom={20}><Layer id={`${id}-line`} type="line" layout={ROUND} paint={paint} /></GeoJSONSource>;
const SIGN = { depot: 'bus-side', end: 'flag-checkered', place: 'map-marker', pick: 'crosshairs-gps' };

/** `points`: [{ key, lat, lng, name, kind: 'depot' | 'stop' | 'end' | 'place', n }]. `line`: [[lat, lng]], else straight between the points. */
function RouteMap({ points, line, color, pick, onPress, height = 280 }) {
  const t = useWords(), c = useColors(), camera = useRef(null), [state, setState] = useState('loading');
  const shown = useMemo(() => (points ?? []).filter(isSpot), [points]);
  const way = useMemo(() => line_(Array.isArray(line) && line.length > 1 ? line : shown.filter((p) => p.kind !== 'place').map((p) => [p.lat, p.lng])), [line, shown]);
  const all = useMemo(() => [...shown, ...(isSpot(pick) ? [pick] : [])].map((p) => [p.lat, p.lng]), [shown, pick]);
  const sign = all.map((p) => p.join(',')).join(';');
  const move = (how, ...args) => { try { Promise.resolve(camera.current?.[how]?.(...args)).catch(() => {}); } catch { /* the map is not there yet */ } };
  useEffect(() => {
    if (state !== 'ready' || !all.length) return;
    if (all.length === 1) move('easeTo', { center: [all[0][1], all[0][0]], zoom: 15, duration: 500 });
    else { const box = boxOf(all); if (box.every(Number.isFinite)) move('fitBounds', box, { padding: { top: 50, right: 40, bottom: 40, left: 40 }, duration: 500 }); }
  }, [sign, state]); // eslint-disable-line
  const start = all[0] ? [all[0][1], all[0][0]] : [90.4, 23.8];
  const tone = color ?? c.brand;
  return (
    <View style={{ height, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: c.line, backgroundColor: c.card }}>
      <MapView androidView="texture" style={{ flex: 1 }} mapStyle={c.dark ? DARK : LIGHT} logo={false} compass={false} touchPitch={false} touchRotate={false} attributionPosition={{ bottom: 4, left: 4 }}
        onDidFinishLoadingStyle={() => setState('ready')} onDidFailLoadingMap={() => setState((s) => (s === 'ready' ? s : 'failed'))}
        onPress={(e) => { const [lng, lat] = e?.nativeEvent?.lngLat ?? []; if (onPress && Number.isFinite(lat) && Number.isFinite(lng)) onPress({ lat, lng }); }}>
        <Camera ref={camera} initialViewState={{ center: start, zoom: 12 }} minZoom={5} maxZoom={19} />
        <Line id="rt-edge" data={way} paint={{ 'line-color': c.text, 'line-opacity': 0.35, 'line-width': wide(9) }} />
        <Line id="rt-route" data={way} paint={{ 'line-color': tone, 'line-width': wide(5.5) }} />
        {shown.map((p) => (
          <Marker key={p.key} id={`rt-${p.key}`} lngLat={[p.lng, p.lat]}>
            <View collapsable={false} accessibilityLabel={p.name} style={{ minWidth: 26, height: 26, borderRadius: 13, paddingHorizontal: 4, borderWidth: 2, borderColor: p.kind === 'place' ? c.text : tone, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' }}>
              {SIGN[p.kind] ? <Icon name={SIGN[p.kind]} size={14} /> : <T size={12} w={800} maxFontSizeMultiplier={1}>{t.n(p.n)}</T>}
            </View>
          </Marker>
        ))}
        {isSpot(pick) && <Marker id="rt-pick" lngLat={[pick.lng, pick.lat]}><View collapsable={false} accessibilityLabel={t.rtPicked} style={{ width: 34, height: 34, borderRadius: 17, borderWidth: 3, borderColor: c.sos ?? tone, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' }}><Icon name="crosshairs-gps" size={18} /></View></Marker>}
      </MapView>
      {state !== 'ready' && <View pointerEvents="none" style={{ position: 'absolute', left: 16, right: 16, top: '40%', alignItems: 'center' }}>{state === 'loading' ? <ActivityIndicator color={c.accent} /> : <T center w={600}>{t.noMap}</T>}</View>}
    </View>
  );
}
export default memo(RouteMap);
