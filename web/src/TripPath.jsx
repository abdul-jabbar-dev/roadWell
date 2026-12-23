// Where a trip really drove, from the positions that the phone sent.
import { useEffect } from 'react';
import { MapContainer, TileLayer, Polyline, CircleMarker, Tooltip, useMap } from 'react-leaflet';
import { fmtTime } from './api.js';
import { useGet } from './useGet.js';
import { tileProps, Resize } from './BusMap.jsx';

function Fit({ points }) {
  const map = useMap(), size = points.length;
  useEffect(() => { map.fitBounds(points, { padding: [30, 30], maxZoom: 16, animate: false }); }, [map, size]); // eslint-disable-line
  return null;
}

export default function TripPath({ id, live }) {
  const { data } = useGet(`/admin/trips/${id}/path`, live ? 20_000 : undefined);
  if (!data) return null;
  const line = data.points.map(([lat, lng]) => [lat, lng]), first = data.points[0], last = data.points.at(-1);
  return (
    <section className="box">
      <h2>Where it drove</h2>
      {line.length < 2 ? <p className="muted">{live ? 'No positions yet.' : 'No positions are kept. They are deleted after 30 days.'}</p> : <>
        <p className="muted">{data.km} km measured{data.topSpeed != null && ` · top speed ${Math.round(data.topSpeed * 3.6)} km/h`} · {fmtTime(first[2])} to {fmtTime(last[2])}</p>
        <div className="path-map"><MapContainer center={line[0]} zoom={13} className="map">
          <TileLayer {...tileProps} /><Resize /><Fit points={[...line, ...data.stops.map((s) => [s.lat, s.lng])]} />
          <Polyline positions={line} interactive={false} pathOptions={{ color: '#5666b0', weight: 5 }} />
          {data.stops.map((s, i) => <CircleMarker key={i} center={[s.lat, s.lng]} radius={5} pathOptions={{ color: '#1a1a1a', weight: 2, fillColor: '#fff', fillOpacity: 1 }}><Tooltip>{s.name}</Tooltip></CircleMarker>)}
          <CircleMarker center={line[0]} radius={7} pathOptions={{ color: '#fff', weight: 2, fillColor: '#136b3e', fillOpacity: 1 }}><Tooltip>First position, {fmtTime(first[2])}</Tooltip></CircleMarker>
          <CircleMarker center={line.at(-1)} radius={7} pathOptions={{ color: '#fff', weight: 2, fillColor: '#b02a20', fillOpacity: 1 }}><Tooltip>Last position, {fmtTime(last[2])}</Tooltip></CircleMarker>
        </MapContainer></div>
      </>}
    </section>
  );
}
