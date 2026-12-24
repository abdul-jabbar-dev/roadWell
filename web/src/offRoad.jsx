import { locate, measure } from './line.js';

const FAR_M = 30;    // a stop further from the road than this is on another road, or in a field: the bus never reaches it
const ACROSS_M = 12; // the two sides of a divided road are further apart than this

/** For each stop, in travel order: the nearest place of the road, { off: metres beside it, lat, lng }. */
export function besideRoad(stops, path) {
  if (!path || path.length < 2) return stops.map(() => null);
  const cum = measure(path);
  let from = 0;
  return stops.map((s) => {
    const p = locate(path, cum, [s.lat, s.lng], { from }) ?? locate(path, cum, [s.lat, s.lng]);
    from = Math.max(from, p.at);
    return { off: p.off, lat: p.point[0], lng: p.point[1] };
  });
}
export const isFar = (p) => p?.off > FAR_M;
const counted = new WeakMap(); // by road: a table draws often
export function farStops({ stops, path }) {
  if (!path) return 0;
  if (!counted.has(path)) counted.set(path, besideRoad(stops, path).filter(isFar).length);
  return counted.get(path);
}
export const FarPill = ({ route }) => { const n = farStops(route); return n > 0 && <span className="small changed">{n} stop{n > 1 ? 's' : ''} off the road</span>; };
/** Where a stop is on the road back, [lat, lng]. Null when that is the same place. */
export const across = (p) => (p?.off > ACROSS_M && p.off < 150 ? [p.lat, p.lng] : null);

export const OffRoad = ({ at, onMove }) => isFar(at) && (
  <p className="small changed off-road">{Math.round(at.off)} m from the road the bus takes.{onMove && <button type="button" className="ghost small" onClick={() => onMove({ lat: at.lat, lng: at.lng })}>Move onto the road</button>}</p>
);
