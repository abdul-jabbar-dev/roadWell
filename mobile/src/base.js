// The main location of the one customer this phone app is still built for. To do: take it from the server (/me -> org.base).
// places (direction 'outgoing', "From base"); anyone elsewhere is going in to the base ('incoming').
import { metres } from './gps.js';

export const BASE = [90.31235, 23.87788]; // [lng, lat]
export const BASE_RADIUS_M = 1500;        // the base, its gates and the road in front

export const atBase = (pos) => pos?.lat != null && pos?.lng != null && metres({ lat: BASE[1], lng: BASE[0] }, pos) <= BASE_RADIUS_M;
/** The way this place points: 'outgoing' at the base, else 'incoming'. */
export const directionAt = (pos) => (atBase(pos) ? 'outgoing' : 'incoming');
