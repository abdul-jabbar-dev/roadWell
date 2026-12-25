// The map of a ride by code: the way, the stops and the vehicle.
import { Polyline, CircleMarker, Tooltip } from 'react-leaflet';
import MapView from './OneMap.jsx';

export default function RideMap({ at, line, stops }) {
  return (
    <MapView center={at ?? [stops[0].lat, stops[0].lng]} zoom={13}>
      {line && <Polyline positions={line} interactive={false} pathOptions={{ color: '#5666b0', weight: 6, opacity: 0.85 }} />}
      {stops.map((s, i) => <CircleMarker key={i} center={[s.lat, s.lng]} radius={6} pathOptions={{ color: '#fff', weight: 2, fillColor: s.passed ? '#8a8f98' : '#b02a20', fillOpacity: 1 }}><Tooltip direction="top">{s.name}</Tooltip></CircleMarker>)}
      {at && <CircleMarker center={at} radius={10} interactive={false} pathOptions={{ color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }} />}
    </MapView>
  );
}
