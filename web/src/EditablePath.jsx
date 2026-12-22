import { useState } from 'react';
import { Polyline, Marker, CircleMarker, useMap } from 'react-leaflet';
import L from 'leaflet';
import { darker } from './line.js';

const handle = L.divIcon({ className: 'via-handle', iconSize: [16, 16] });
let droppedAt = 0;
/** Releasing a dragged line also produces a map click; click handlers use this to ignore it. */
export const justDragged = () => Date.now() - droppedAt < 400;

/** Everything the road must pass through: each stop, then the dragged points on the way to the next one. */
export const waypoints = (points) => points.flatMap((p, leg) => [
  { lat: p.lat, lng: p.lng, leg, slot: 0 },
  ...(leg < points.length - 1 ? (p.via ?? []).map(([lat, lng], i) => ({ lat, lng, leg, slot: i + 1 })) : []),
]);

// Where each waypoint sits along the drawn line, searching forwards so a loop cannot confuse it.
function positions(map, line, marks) {
  let from = 0;
  return marks.map((m) => {
    let best = from, bestD = Infinity;
    for (let i = from; i < line.length; i++) {
      const d = map.distance(m, line[i]);
      if (d < bestD) { bestD = d; best = i; } else if (bestD < 150 && d > bestD + 300) break;
    }
    from = best;
    return best;
  });
}

/**
 * A route line that can be dragged onto another road.
 * points: stops in travel order, each with optional `via`. onVia(stopIndex, via) stores a changed leg.
 */
export default function EditablePath({ points, path, color, onVia }) {
  const map = useMap();
  const [drag, setDrag] = useState(null);
  const marks = waypoints(points);
  const line = path ?? marks.map((m) => [m.lat, m.lng]);
  if (marks.length < 2) return null;

  const viaOf = (leg) => [...(points[leg].via ?? [])];

  function grab(e) {
    const down = map.latLngToLayerPoint(e.latlng);
    const pixels = line.map((p) => map.latLngToLayerPoint(p));
    let segment = 0, nearest = Infinity;
    for (let i = 0; i < pixels.length - 1; i++) {
      const d = L.LineUtil.pointToSegmentDistance(down, pixels[i], pixels[i + 1]);
      if (d < nearest) { nearest = d; segment = i; }
    }
    const at = positions(map, line, marks);
    let before = 0;
    while (before < marks.length - 2 && at[before + 1] <= segment) before++;

    L.DomEvent.preventDefault(e.originalEvent);
    map.dragging.disable();
    let dropped = null;
    const move = (ev) => {
      if (!dropped && map.latLngToLayerPoint(ev.latlng).distanceTo(down) < 6) return; // still a click
      dropped = ev.latlng;
      setDrag({ point: dropped, from: marks[before], to: marks[before + 1] });
    };
    const up = () => {
      map.off('mousemove', move);
      document.removeEventListener('mouseup', up);
      map.dragging.enable();
      setDrag(null);
      if (!dropped) return;
      droppedAt = Date.now();
      const { leg, slot } = marks[before];
      const via = viaOf(leg);
      via.splice(slot, 0, [dropped.lat, dropped.lng]);
      onVia(leg, via);
    };
    map.on('mousemove', move);
    document.addEventListener('mouseup', up);
  }

  return (
    <>
      <Polyline smoothFactor={0.3} positions={line} pathOptions={{ color: darker(color), weight: 9 }} />
      <Polyline smoothFactor={0.3} positions={line} pathOptions={{ color, weight: 5.5 }} />
      {/* wide invisible line: easier to grab than the thin one */}
      <Polyline positions={line} pathOptions={{ color, weight: 20, opacity: 0 }} eventHandlers={{ mousedown: grab }} />
      {drag && <Polyline positions={[drag.from, drag.point, drag.to]} pathOptions={{ color, weight: 3, dashArray: '6 8' }} interactive={false} />}
      {drag && <CircleMarker center={drag.point} radius={7} pathOptions={{ color: '#111', fillColor: '#fff', fillOpacity: 1 }} interactive={false} />}
      {marks.filter((m) => m.slot > 0).map((m) => (
        <Marker key={`${m.leg}-${m.slot}-${m.lat}-${m.lng}`} position={m} icon={handle} draggable title="Drag to move, click to remove"
          eventHandlers={{
            dragend: (e) => {
              const p = e.target.getLatLng(), via = viaOf(m.leg);
              via[m.slot - 1] = [p.lat, p.lng];
              onVia(m.leg, via);
            },
            click: () => onVia(m.leg, viaOf(m.leg).filter((_, i) => i !== m.slot - 1)),
          }} />
      ))}
    </>
  );
}
