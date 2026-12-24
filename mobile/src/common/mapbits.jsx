// What the maps of both apps are made of: the streets, lines, a vehicle that drives to its new place, and the round buttons.
import { memo, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, View } from 'react-native';
import { GeoJSONSource, Layer, Marker, OfflineManager } from '@maplibre/maplibre-react-native';
import { motion } from './line.js';
import STREETS from './streets.json';
import DARK from './streets-dark.json';
import { Icon, T } from './ui.jsx';
import { useColors } from './look.js';

/** Houses lie flat: standing ones hide the road and are a lot of drawing for a cheap phone. */
export const LIGHT = { ...STREETS, layers: STREETS.layers.filter((l) => l.type !== 'fill-extrusion').map((l) => { if (l.id !== 'building') return l; const { maxzoom, ...flat } = l; return flat; }) };
export { DARK };

OfflineManager.setMaximumAmbientCacheSize(30_000_000).catch(() => {}); // pieces already seen are not downloaded again
const NONE = [], ROUND = { 'line-cap': 'round', 'line-join': 'round' };
export const wide = (n) => ['interpolate', ['linear'], ['zoom'], 11, n * 0.6, 17, n * 1.5];
export const line_ = (points) => ({ type: 'FeatureCollection', features: points?.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: points.map(([lat, lng]) => [lng, lat]) } }] : [] });
/** Never with 'line-dasharray': the map library for Android does not draw such a line at all. */
export const Line = ({ id, data, paint }) => <GeoJSONSource id={id} data={data} tolerance={0.1} maxzoom={20}><Layer id={`${id}-line`} type="line" layout={ROUND} paint={paint} /></GeoJSONSource>;

/** Drives to each new position along the road, instead of jumping there. */
function useGlide(lat, lng, heading, line, cum, still) {
  const [at, setAt] = useState({ lat, lng, heading }), now = useRef(at), last = useRef(0);
  useEffect(() => {
    const began = Date.now(), ms = Math.min(2500, Math.max(600, began - last.current)), way = motion(now.current, { lat, lng, heading }, line, cum);
    last.current = began;
    if (still) { now.current = { lat, lng, heading }; setAt(now.current); return undefined; }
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
/** `mine`: the big one. `still`: it jumps, for a map with many. The icon itself points to the north-east, hence the 45 degrees. */
export const Vehicle = memo(function Vehicle({ id, lat, lng, heading, mine, color, bearing, name, line = NONE, cum = NONE, still, faded, onPress }) {
  const at = useGlide(lat, lng, heading ?? 0, line, cum, still), size = mine ? 44 : 30;
  return (
    <Marker id={id} lngLat={[at.lng, at.lat]} onPress={onPress}>
      <View collapsable={false} accessibilityLabel={name ?? undefined} style={{ alignItems: 'center', width: 120, opacity: faded ? 0.55 : 1 }}>
        {name ? <T size={11} style={{ opacity: 0 }}> </T> : null}
        <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, borderWidth: 3, borderColor: '#fff', alignItems: 'center', justifyContent: 'center', elevation: 5, transform: [{ rotate: `${Math.round(at.heading - bearing - 45)}deg` }] }}><Icon name="navigation-variant" size={size * 0.55} c="#fff" /></View>
        {name ? <T size={11} w={600} c="#1a1a1a" numberOfLines={1} style={{ backgroundColor: '#ffffffe6', borderRadius: 6, paddingHorizontal: 6, overflow: 'hidden' }}>{name}</T> : null}
      </View>
    </Marker>
  );
});

/** False while the app is in the background: then the map is not there at all. */
export const useAwakeScreen = () => { const [on, setOn] = useState(AppState.currentState !== 'background'); useEffect(() => { const s = AppState.addEventListener('change', (n) => setOn(n !== 'background')); return () => s.remove(); }, []); return on; };

export function Tool({ icon, label, on, onPress }) {
  const c = useColors();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!on }} onPress={onPress} android_ripple={{ color: c.ripple }} style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: on ? c.brand : c.card, borderWidth: 1, borderColor: on ? c.brand : c.line, alignItems: 'center', justifyContent: 'center', elevation: 3, overflow: 'hidden' }}><Icon name={icon} size={26} c={on ? 'onBrand' : 'text'} /></Pressable>;
}
