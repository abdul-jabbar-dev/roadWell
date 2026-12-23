// One point on a small map: click it, search for it, or take a saved place.
import { CircleMarker, useMapEvents } from 'react-leaflet';
import MapView from './OneMap.jsx';
import PlaceSearch from './PlaceSearch.jsx';

function Click({ onPick }) {
  useMapEvents({ click: (e) => onPick({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

/** onPick({ lat, lng, name? }): the name is there when the point was found by its name. */
export default function PointPicker({ at, onPick, center = [23.7808, 90.4071], zoom = 11, height = 320, saved }) {
  return (
    <div style={{ height }}>
      <MapView center={at ?? center} zoom={at ? 15 : zoom} borrow>
        <Click onPick={onPick} />
        <PlaceSearch onPick={onPick} saved={saved} />
        {at && <CircleMarker center={at} radius={9} interactive={false} pathOptions={{ color: '#fff', weight: 2, fillColor: '#5666b0', fillOpacity: 1 }} />}
      </MapView>
    </div>
  );
}
