// The small map of a driver from outside: the way, the destination and the vehicle.
import { useEffect, useRef } from 'react';
import { MapContainer, TileLayer, Polyline, CircleMarker, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import { tileProps, Resize } from './BusMap.jsx';

/** Keeps the driver in the middle until they move the map themselves. */
function Follow({ at }) {
  const map = useMap(), free = useRef(false), first = useRef(true);
  useMapEvents({ dragstart: () => { free.current = true; } });
  useEffect(() => {
    if (!at || free.current) return;
    if (first.current) map.setView(at, 15, { animate: false }); else map.panTo(at);
    first.current = false;
  }, [at, map]);
  return null;
}

export default function GuestMap({ at, to, path }) {
  return (
    <MapContainer center={at ?? path?.[0] ?? [to.lat, to.lng]} zoom={13} className="map">
      <TileLayer {...tileProps} /><Resize /><Follow at={at} />
      {path && <Polyline positions={path} interactive={false} pathOptions={{ color: '#5666b0', weight: 6, opacity: 0.85 }} />}
      <CircleMarker center={[to.lat, to.lng]} radius={9} pathOptions={{ color: '#fff', weight: 2, fillColor: '#b02a20', fillOpacity: 1 }}><Tooltip permanent direction="top">{to.name}</Tooltip></CircleMarker>
      {at && <CircleMarker center={at} radius={9} interactive={false} pathOptions={{ color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }} />}
    </MapContainer>
  );
}
