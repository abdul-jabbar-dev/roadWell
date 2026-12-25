import { useEffect, useRef, useState } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import { api } from './api.js';
import { useLiveSteady } from './useLiveBuses.jsx';
import { usePlace, homeBranch } from './place.jsx';
import { PLACE_KIND } from './placeKinds.js';

// OpenStreetMap's free search. Its usage policy forbids search-as-you-type and more than one
// request a second, so we only search on Enter or the button.
const SEARCH_URL = 'https://nominatim.openstreetmap.org/search';

/**
 * Search box on top of a map. Calls onPick({lat, lng, name}) for the chosen place or the device's position.
 * `saved`: offer the saved places of the organization, and to save what was found. Who starts an organization has none yet.
 */
export default function PlaceSearch({ onPick, saved = true }) {
  const mine = usePlace(), live = useLiveSteady(), places = (saved && live?.places) || [];
  const map = useMap();
  const box = useRef(null);
  const busy = useRef(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [note, setNote] = useState('');
  const [open, setOpen] = useState(false); // the list of saved places
  const [found, setFound] = useState(null); // what the search gave, to save it
  const word = query.trim().toLowerCase();
  const near = places.filter((p) => p.name.toLowerCase().includes(word)).slice(0, 30);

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
    setOpen(false);
    setFound(place.full && saved && mine.can('trips') ? place : null);
  }
  async function keep() {
    const { name, lat, lng } = found;
    setFound(null);
    try { await api('/admin/places', { method: 'POST', body: { name: name.slice(0, 80), kind: 'other', lat, lng, branch_id: homeBranch(mine) } }); setNote(`${name} is saved. Change it under Places.`); } catch (e) { setNote(e.message); }
  }

  async function search() {
    const q = query.trim();
    if (!q || busy.current) return;
    busy.current = true;
    setResults(null);
    setOpen(false);
    setFound(null);
    setNote('Searching…');
    try {
      const view = map.getBounds().toBBoxString(); // prefer places near what is on screen
      const res = await fetch(`${SEARCH_URL}?${new URLSearchParams({ q, format: 'jsonv2', limit: '6', viewbox: view })}`);
      if (!res.ok) throw new Error();
      const list = (await res.json()).map((r) => ({
        lat: Number(r.lat), lng: Number(r.lon), name: r.name || r.display_name.split(',')[0], full: r.display_name,
      }));
      setResults(list);
      setNote(list.length ? '' : 'Nothing found. Try another spelling, or click the map.');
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
          onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } }} />
        <button type="button" onClick={search} aria-label="Search">🔍</button>
        {places.length > 0 && <button type="button" onClick={() => { setResults(null); setNote(''); setOpen(!open); }} aria-label="Saved places" aria-expanded={open} title="Saved places">★</button>}
        <button type="button" onClick={locate} aria-label="Use my location" title="Use my location">◎</button>
      </div>
      {note && <div className="place-note">{note}</div>}
      {found && <div className="place-note"><button type="button" className="link" onClick={keep}>★ Save {found.name} as a place</button></div>}
      {open && !results && near.length > 0 && (
        <ul aria-label="Saved places">
          {near.map((p) => <li key={p.id}><button type="button" onClick={() => { choose({ lat: p.lat, lng: p.lng, name: p.name }); setQuery(''); }}><strong>★ {p.name}</strong><span>{PLACE_KIND[p.kind]}{p.note && ` · ${p.note}`}</span></button></li>)}
        </ul>
      )}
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
