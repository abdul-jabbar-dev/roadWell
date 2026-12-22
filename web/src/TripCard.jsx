import { iconOf, isFaculty } from './busIcons.js';
import { fmtDelay, fmtTime, BUS_STATUS, REPORTS } from './api.js';

export const directionLabel = { incoming: 'Incoming → University', outgoing: 'Outgoing ← University' };

/** How full the bus is, or that it is broken. Nothing when the driver has not said. */
export function StatusPill({ bus }) {
  const s = BUS_STATUS[bus?.status];
  return s ? <span className={`pill ${s[0]}`}>{s[1]}</span> : null;
}

export const tripStatus = (b) => (b.paused ? 'Paused by the driver' : b.waiting ? 'Waiting for driver' : !b.online ? 'No signal' : b.offRoute ? 'Off route' : fmtDelay(b.delaySec) ?? 'On the way');

/** One active trip. `route` is its line from useLiveBuses: the stops this trip really has, in travel order. */
export default function TripCard({ bus, route, aside, children }) {
  const { trip } = bus;
  const stops = route?.stops ?? [];
  // Stops still ahead have an ETA; everything before them is done.
  const done = bus.waiting || !bus.etas?.length ? 0 : stops.length - bus.etas.length;
  const next = bus.waiting ? stops[0]?.name : bus.etas?.[0]?.name;
  return (
    <div className="trip" style={{ borderLeftColor: route?.color }}>
      {bus.report && <div className="report-note">{REPORTS[bus.report.kind]}: reported by the driver</div>}
      <div className="trip-head">
        <div><strong>{isFaculty(bus, trip) && <span className="pill fc">FC</span>} {iconOf(bus).emoji} {bus.name}</strong> <span className="muted small">{bus.plate}</span><div>{route?.name}</div></div>
        <div>{aside}<span className={`pill ${bus.waiting || bus.paused ? 'wait' : bus.online ? 'ok' : 'bad'}`}>{tripStatus(bus)}</span><StatusPill bus={bus} /></div>
      </div>
      <div className="muted small">{directionLabel[trip.direction]}{trip.driverName && ` · Driver: ${trip.driverName}`}{trip.driverPhone && <> · <a href={`tel:${trip.driverPhone.replace(/[^\d+]/g, '')}`}>📞 {trip.driverPhone}</a></>}</div>
      {route?.custom && <div className="small changed">⚠ Changed for this trip{route.note && `: ${route.note}`}</div>}
      <progress value={done} max={Math.max(1, stops.length - 1)} />
      <div className="trip-times small">
        <span>Start <strong>{fmtTime(trip.startAt)}</strong></span>
        {next && <span>Next <strong>{next}</strong></span>}
        <span>{bus.online && trip.arrival ? 'Arrives' : 'Expected'} <strong>{fmtTime(bus.online && trip.arrival ? trip.arrival : trip.expectedEnd)}</strong></span>
      </div>
      {children}
    </div>
  );
}
