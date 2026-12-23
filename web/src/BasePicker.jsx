// The main location of an organization: its name, and a point on the map.
import { MapContainer, TileLayer, CircleMarker, useMapEvents } from 'react-leaflet';
import { tileProps, Resize } from './BusMap.jsx';
import PlaceSearch from './PlaceSearch.jsx';

function Pick({ onPick }) {
  useMapEvents({ click: (e) => onPick(e.latlng) });
  return null;
}

export default function BasePicker({ name, setName, at, setAt }) {
  const pick = (p) => { setAt({ lat: p.lat, lng: p.lng }); if (p.name && !name) setName(p.name.slice(0, 80)); };
  return (
    <>
      <label>Name of the main location<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Shown as the last stop of every route" required maxLength={80} /></label>
      <span className="muted small">Main location (office, academy, factory): search or click the map. Every route starts or ends here; it cannot move once there are routes.</span>
      <div style={{ height: 320 }}>
        <MapContainer center={[23.7808, 90.4071]} zoom={11} className="map">
          <TileLayer {...tileProps} />
          <Resize />
          <Pick onPick={pick} />
          <PlaceSearch onPick={pick} />
          {at && <CircleMarker center={at} radius={9} pathOptions={{ color: '#5666b0', fillOpacity: 0.9 }} />}
        </MapContainer>
      </div>
    </>
  );
}
