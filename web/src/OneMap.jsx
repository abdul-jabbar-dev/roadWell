// Every page that shows a map uses MapView. A map service counts each map that is made and each tile that is fetched, so:
// - inside <OneMap> (the office) one single map is made. It moves to the page or window that shows a map, with its tiles, and that page puts its own lines and marks on it;
// - elsewhere (rider, driver) the page makes its own map, once;
// - `asleep`: nobody can see the map now, so no tiles are fetched.
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MapContainer, useMap } from 'react-leaflet';
import { LeafletContext, createLeafletContext } from '@react-leaflet/core';
import L from 'leaflet';
import './tileGuard.js';

const CREDIT = '&copy; OpenFreeMap &copy; OpenMapTiles &copy; OpenStreetMap contributors', MAX_ZOOM = 19;
/** Puts the streets on a map; gives back what takes them away. A browser that cannot draw them gets plain picture tiles. */
function addStreets(map) {
  let layer = null, gone = false;
  const pictures = () => { layer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; OpenStreetMap contributors', maxZoom: MAX_ZOOM, className: 'soft-tiles' }).addTo(map); };
  import('./streets.js').then(({ streets }) => {
    if (gone) return;
    const drawn = streets(CREDIT);
    try { drawn.addTo(map); layer = drawn; } catch { map.removeLayer(drawn); pictures(); }
  }).catch(() => { if (!gone) pictures(); });
  return () => { gone = true; layer?.remove(); };
}
function Streets() {
  const map = useMap();
  useEffect(() => addStreets(map), [map]);
  return null;
}
const still = { animate: false };

const Shared = createContext(null);

function makeShared() {
  const box = document.createElement('div');
  box.className = 'map';
  let map = null, context = null, tiles = null, left = null; // tiles: takes the streets away // left: what the page showed when a window took the map
  const users = []; // the last one has the map: a window over a page takes it, and the page gets it back
  const give = (user) => {
    const last = users.at(-2);
    user.slot.append(box);
    if (!map) {
      map = L.map(box, { maxZoom: MAX_ZOOM }).setView(user.center, user.zoom);
      context = createLeafletContext(map);
    } else {
      map.stop();
      if (user.borrow) {
        left ??= { center: map.getCenter(), zoom: map.getZoom() };
        map.setView(user.center, user.zoom, still);
      } else if (left) {
        map.setView(left.center, left.zoom, still);
        left = null;
      }
      map.invalidateSize(still);
    }
    last?.show(null);
    user.show(context);
  };
  return {
    box, place: null, // which branch is looked at
    fitted: null, // the branch that the map was last fitted to
    open(user) { users.push(user); give(user); },
    close(user) {
      const had = users.at(-1) === user;
      users.splice(users.indexOf(user), 1);
      if (had && users.length) give(users.at(-1));
    },
    /** After the page has said what to look at, so that nothing is fetched for a view that is left at once. */
    fetchTiles() { if (map && !tiles) tiles = addStreets(map); },
    end() { tiles?.(); map?.remove(); map = context = tiles = left = null; box.remove(); },
  };
}

export function OneMap({ place, children }) {
  const [shared] = useState(makeShared);
  shared.place = place;
  useEffect(() => () => shared.end(), [shared]);
  return <Shared.Provider value={shared}>{children}</Shared.Provider>;
}

/** The map must know when its box changes size (menu opened, phone turned), or part of it stays grey. */
function Resize() {
  const map = useMap();
  useEffect(() => {
    const seen = new ResizeObserver(() => { if (map.getContainer().offsetWidth) map.invalidateSize(still); }); // no width: on no page now
    seen.observe(map.getContainer());
    return () => seen.disconnect();
  }, [map]);
  return null;
}

/** `borrow`: a small map for one question. The page before it finds the map as it left it. `onMap(map)`: once it is there. */
export default function MapView(props) {
  return useContext(Shared) ? <SharedView {...props} /> : <OwnView {...props} />;
}

function OwnView({ center, zoom, asleep, onMap, children }) {
  return <MapContainer center={center} zoom={zoom} maxZoom={MAX_ZOOM} className="map" ref={onMap}>{children}<Resize />{!asleep && <Streets />}</MapContainer>;
}

function SharedView({ center, zoom, borrow, onMap, children }) {
  const shared = useContext(Shared), slot = useRef(null);
  const [context, show] = useState(null); // null while a window has the map
  useLayoutEffect(() => {
    const user = { slot: slot.current, center, zoom, borrow, show };
    shared.open(user);
    return () => shared.close(user);
  }, [shared]); // eslint-disable-line
  useEffect(() => { if (context) { onMap?.(context.map); shared.fetchTiles(); } }, [context]); // eslint-disable-line
  return <><div className="map" ref={slot} />{context && createPortal(<LeafletContext value={context}>{children}<Resize /></LeafletContext>, shared.box)}</>;
}

/** Whether the map can stay as it is: it is already where these points are, on the same branch. Also remembers the branch. */
export function useStay() {
  const shared = useContext(Shared), map = useMap();
  return useMemo(() => (points) => {
    if (!shared) return false;
    const same = shared.fitted === shared.place, box = map.getBounds();
    shared.fitted = shared.place;
    return same && points.some((p) => box.contains(p));
  }, [shared, map]);
}

/** A page whose things are all outside the map moves it to them, once. */
export function Reach({ points }) {
  const map = useMap(), done = useRef(false), any = points.length > 0;
  useEffect(() => {
    if (done.current || !any) return;
    done.current = true;
    const box = map.getBounds();
    if (!points.some((p) => box.contains(p))) map.fitBounds(points, { padding: [50, 50], maxZoom: 14, animate: false });
  }, [any, map]); // eslint-disable-line
  return null;
}
