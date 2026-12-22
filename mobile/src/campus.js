// Where Manarat International University is. A person (rider or driver) at the university is going out to the other
// places (direction 'outgoing', "From university"); anyone elsewhere is going in to the university ('incoming').
import { metres } from './gps.js';

export const CAMPUS = [90.31235, 23.87788]; // [lng, lat]
export const CAMPUS_RADIUS_M = 1500;        // the campus, its gates and the road in front

export const atCampus = (pos) => pos?.lat != null && pos?.lng != null && metres({ lat: CAMPUS[1], lng: CAMPUS[0] }, pos) <= CAMPUS_RADIUS_M;
/** The way this place points: 'outgoing' at the university, else 'incoming'. */
export const directionAt = (pos) => (atCampus(pos) ? 'outgoing' : 'incoming');
