// What the maps of both apps are made of: the streets, lines, a vehicle that drives to its new place, and the round buttons.
import { memo, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, AppState, PanResponder, Pressable, View } from 'react-native';
import { GeoJSONSource, Layer, Marker, OfflineManager } from '@maplibre/maplibre-react-native';
import { angle, isPlace, isPoint, motion } from './line.js';
import STREETS from './streets.json';
import DARK from './streets-dark.json';
import { Icon, T } from './ui.jsx';
import { useColors } from './look.js';
import { useRefresh } from './person.jsx';

/** Houses lie flat: standing ones hide the road and are a lot of drawing for a cheap phone. */
export const LIGHT = { ...STREETS, layers: STREETS.layers.filter((l) => l.type !== 'fill-extrusion').map((l) => { if (l.id !== 'building') return l; const { maxzoom, ...flat } = l; return flat; }) };
export { DARK };

OfflineManager.setMaximumAmbientCacheSize(15_000_000).catch(() => {}); // pieces already seen are not downloaded again; the roads of a city fit in it
const NONE = [], ROUND = { 'line-cap': 'round', 'line-join': 'round' };
export const wide = (n) => ['interpolate', ['linear'], ['zoom'], 11, n * 0.6, 17, n * 1.5];
/** A line for the map. Points without numbers are left out: NaN in a line is no line at all for the map library. */
export const line_ = (points) => { const good = (points ?? NONE).filter(isPoint); return { type: 'FeatureCollection', features: good.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: good.map(([lat, lng]) => [lng, lat]) } }] : [] }; };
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
  const at = useGlide(lat, lng, angle(heading), line, cum, still), size = mine ? 44 : 30;
  if (!isPlace(at)) return null; // a marker without a place throws, and takes the whole page with it
  return (
    <Marker id={id} lngLat={[at.lng, at.lat]} onPress={onPress}>
      <View collapsable={false} accessibilityLabel={name ?? undefined} style={{ alignItems: 'center', width: 120, opacity: faded ? 0.55 : 1 }}>
        {name ? <T size={11} style={{ opacity: 0 }}> </T> : null}
        <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, borderWidth: 3, borderColor: '#fff', alignItems: 'center', justifyContent: 'center', elevation: 5, transform: [{ rotate: `${Math.round(angle(at.heading) - angle(bearing) - 45)}deg` }] }}><Icon name="navigation-variant" size={size * 0.55} c="#fff" /></View>
        {name ? <T size={11} w={600} c="#1a1a1a" numberOfLines={1} style={{ backgroundColor: '#ffffffe6', borderRadius: 6, paddingHorizontal: 6, overflow: 'hidden' }}>{name}</T> : null}
      </View>
    </Marker>
  );
});

/** False while the app is in the background: then the map is not there at all. */
export const useAwakeScreen = () => { const [on, setOn] = useState(AppState.currentState !== 'background'); useEffect(() => { const s = AppState.addEventListener('change', (n) => setOn(n !== 'background')); return () => s.remove(); }, []); return on; };

const PULL = 70, ROOM = 64; // how far down it must be pulled, and how much of the top of a map listens to it
/** A map moves when it is dragged, so pulling it down to ask again begins at its upper edge. `top`: under the status bar. */
export function PullZone({ top = 0, more }) {
  const c = useColors(), [on, pull] = useRefresh(...(more ? [more] : [])), y = useRef(new Animated.Value(0)).current, now = useRef(pull);
  now.current = pull;
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => g.dy > 8 && g.dy > Math.abs(g.dx),
    onPanResponderMove: (_, g) => y.setValue(Math.max(0, Math.min(PULL * 1.3, g.dy))),
    onPanResponderRelease: (_, g) => { if (g.dy >= PULL) now.current(); Animated.timing(y, { toValue: 0, duration: 200, useNativeDriver: true }).start(); },
    onPanResponderTerminate: () => y.setValue(0),
  })).current;
  const ball = { width: 42, height: 42, borderRadius: 21, backgroundColor: c.card, elevation: 5, alignItems: 'center', justifyContent: 'center' };
  return (
    <>
      <View {...pan.panHandlers} collapsable={false} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: top + ROOM }} />
      <Animated.View pointerEvents="none" style={{ position: 'absolute', top: top - 50, left: 0, right: 0, alignItems: 'center', opacity: y.interpolate({ inputRange: [0, 20], outputRange: [0, 1], extrapolate: 'clamp' }), transform: [{ translateY: y }] }}><View style={ball}><Icon name="refresh" c="accent" /></View></Animated.View>
      {on && <View pointerEvents="none" style={{ position: 'absolute', top: top + 14, left: 0, right: 0, alignItems: 'center' }}><View style={ball}><ActivityIndicator color={c.accent} /></View></View>}
    </>
  );
}

/** Somebody waits here: beside the stop or the point, so that both can still be seen. `text`: how many, or "you". */
export function WaitMark({ id, lat, lng, text, own, label, onPress }) {
  const c = useColors(), [bg, fg] = own ? [c.go, c.onGo] : ['#f0b429', '#1a1a1a'];
  if (!isPlace({ lat, lng })) return null;
  return (
    <Marker id={id} lngLat={[lng, lat]} anchor="left" offset={[10, 0]} onPress={onPress}>
      <View collapsable={false} accessibilityRole="button" accessibilityLabel={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 3, height: 34, borderRadius: 17, paddingLeft: 6, paddingRight: 11, backgroundColor: bg, borderWidth: 2, borderColor: '#fff', elevation: 6 }}><Icon name="human-greeting-variant" size={20} c={fg} /><T size={15} w={800} c={fg}>{text}</T></View>
    </Marker>
  );
}

export function Tool({ icon, label, on, onPress }) {
  const c = useColors();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!on }} onPress={onPress} android_ripple={{ color: c.ripple }} style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: on ? c.brand : c.card, borderWidth: 1, borderColor: on ? c.brand : c.line, alignItems: 'center', justifyContent: 'center', elevation: 3, overflow: 'hidden' }}><Icon name={icon} size={26} c={on ? 'onBrand' : 'text'} /></Pressable>;
}
