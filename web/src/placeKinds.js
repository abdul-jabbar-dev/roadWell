// The kinds of saved place: the same list as in the server's places.js.
export const PLACE_KIND = { branch: 'Branch', depot: 'Depot', factory: 'Factory', office: 'Office', school: 'School or campus', station: 'Station', customer: 'Customer', other: 'Other' };
const SIGN = { branch: '🏢', depot: '🅿️', factory: '🏭', office: '💼', school: '🎓', station: '🚉', customer: '👤', other: '📍' };
/** For L.divIcon: a small square, so that nobody takes it for a stop. */
export const placeIcon = (kind) => ({ className: '', html: `<div class="place-mark">${SIGN[kind] ?? SIGN.other}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] });
