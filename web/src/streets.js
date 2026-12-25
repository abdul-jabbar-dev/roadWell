// The streets of the web's maps: the same ones as in the apps (roads, areas and important places, no shop names).
// Loaded when a first map is shown, apart from the rest of the site.
import L from 'leaflet';
import { setWorkerUrl } from 'maplibre-gl';
import worker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'; // Vite must build the library's worker and say where it is
import '@maplibre/maplibre-gl-leaflet';
import 'maplibre-gl/dist/maplibre-gl.css';
import STYLE from '../../mobile/src/common/streets.json';

setWorkerUrl(worker);

export const streets = (attribution) => L.maplibreGL({ style: STYLE, attribution, interactive: false });
