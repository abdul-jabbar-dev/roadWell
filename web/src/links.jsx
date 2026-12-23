// A link to the page of one thing: a route, vehicle, person, trip, parcel or transport type, with everything it is connected to.
import { usePlace } from './place.jsx';

export const KIND = { route: ['routes', 'Route'], bus: ['transport', 'Vehicle'], person: ['people', 'Person'], trip: ['trips', 'Trip'], parcel: ['parcels', 'Parcel'], type: ['transport', 'Transport type'], plan: ['schedules', 'Schedule'] };
export const itemPath = (kind, id) => (kind === 'plan' ? 'schedules' : `item/${kind}-${id}`);
export function To({ kind, id, children, ...rest }) {
  const place = usePlace();
  return id == null || !KIND[kind] ? <span {...rest}>{children}</span> : <a href={`#/${place.id}/${itemPath(kind, id)}`} {...rest}>{children}</a>;
}
