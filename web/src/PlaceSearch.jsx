import { useEffect, useRef, useState } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';

// OpenStreetMap's free search. Its usage policy forbids search-as-you-type and more than one
// request a second, so we only search on Enter or the button.
const SEARCH_URL = 'https://nominatim.openstreetmap.org/search';

/** Search box on top of a map. Calls onPick({lat, lng, name}) for the chosen place or the device's position. */
export default function PlaceSearch({ onPick }) {
  const map = useMap();
  const box = useRef(null);
  const busy = useRef(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [note, setNote] = useState('');

  // Typing, clicking and scrolling in the box must not move the map or drop a pin.
  useEffect(() => {
    L.DomEvent.disableClickPropagation(box.current);
    L.DomEvent.disableScrollPropagation(box.current);
  }, []);

  function choose(place) {
    map.setView([place.lat, place.lng], 17, { animate: false });
    onPick(place);
    setResults(null);
    setNote('');
  }

  async function search() {
    const q = query.trim();
    if (!q || busy.current) return;
    busy.current = true;
    setResults(null);
    setNote('Searching…');
    try {
      const view = map.getBounds().toBBoxString(); // prefer places near what is on screen
      const res = await fetch(`${SEARCH_URL}?${new URLSearchParams({ q, format: 'jsonv2', limit: '6', viewbox: view })}`);
      if (!res.ok) throw new Error();
      const found = (await res.json()).map((r) => ({
        lat: Number(r.lat), lng: Number(r.lon), name: r.name || r.display_name.split(',')[0], full: r.display_name,
      }));
      setResults(found);
      setNote(found.length ? '' : 'Nothing found. Try another spelling, or click the map.');
    } catch {
      setNote('Search is not available right now. Click the map instead.');
    }
    setTimeout(() => { busy.current = false; }, 1000);
  }

  function locate() {
    setResults(null);
    setNote('Finding you…');
    const failed = () => setNote('Could not read your location.');
    if (!navigator.geolocation) return failed();
    navigator.geolocation.getCurrentPosition((p) => choose({ lat: p.coords.latitude, lng: p.coords.longitude }), failed, { enableHighAccuracy: true, timeout: 15000 });
  }

  return (
    <div className="place-search leaflet-control" ref={box}>
      <div className="place-bar">
        <input type="text" name="place-search" autoComplete="off" placeholder="Search a place…" aria-label="Search a place" value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } }} />
        <button type="button" onClick={search} aria-label="Search">🔍</button>
        <button type="button" onClick={locate} aria-label="Use my location" title="Use my location">◎</button>
      </div>
      {note && <div className="place-note">{note}</div>}
      {results?.length > 0 && (
        <ul>
          {results.map((r) => (
            <li key={`${r.lat},${r.lng}`}><button type="button" onClick={() => choose(r)}><strong>{r.name}</strong><span>{r.full}</span></button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
