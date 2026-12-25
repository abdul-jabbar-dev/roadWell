import { iconOf, isPriority } from './busIcons.js';
import { LoadLine } from './load.jsx';
import { fmtDelay, fmtTime, BUS_STATUS, REPORTS } from './api.js';

export const directionLabel = { incoming: 'Incoming → Base', outgoing: 'Outgoing ← Base' };
/** `trip.title` is there only when the trip follows no route: then its name says where it goes. */
const wayOf = (trip) => (trip.instant ? 'Instant trip' : trip.title ? 'One-time trip' : directionLabel[trip.direction]);

/** How full the bus is, or that it is broken. Nothing when the driver has not said. */
export function StatusPill({ bus }) {
  const s = BUS_STATUS[bus?.status];
  return s ? <span className={`pill ${s[0]}`}>{s[1]}</span> : null;
}

/** What is wrong with the contact to the driver. */
export const LINK = { net: 'Disconnected', gps: 'No location' };
const minutesOf = (b) => Math.floor((Date.now() - b.lostAt) / 60_000);
export const linkText = (b) => `${LINK[b.link.kind]}${minutesOf(b) ? ` · ${minutesOf(b)} min` : ''}`;
/** The office cannot see where this vehicle is now. */
export const isLost = (b) => !b.waiting && !b.paused && (!!b.link || !b.online);

export const tripStatus = (b) => (b.sos ? 'SOS' : b.status === 'broken' ? 'Stopped' : b.paused ? 'Paused by the driver' : b.waiting ? 'Waiting for driver' : b.link ? linkText(b) : !b.online ? 'No signal' : b.offRoute ? 'Off route' : fmtDelay(b.delaySec) ?? 'On the way');

const LATE_SEC = 120;
export const isLate = (b) => b.online && !b.link && !b.paused && !b.waiting && b.delaySec > LATE_SEC;
/** The colour that goes with tripStatus. */
export const tripTone = (b) => (b.sos ? 'bad' : b.status === 'broken' ? 'done' : b.waiting || b.paused ? 'wait' : isLost(b) ? 'bad' : b.offRoute || isLate(b) ? 'wait' : 'ok');

/** The name of a vehicle or its route is red while its driver calls for help. */
export const alarm = (b) => (b.sos ? 'sos-name' : undefined);

/** One active trip. `route` is its line from useLiveBuses: the stops this trip really has, in travel order. */
export default function TripCard({ bus, route, aside, children }) {
  const { trip } = bus;
  const stops = route?.stops ?? [], ends = bus.online && trip.arrival ? trip.arrival : trip.expectedEnd; // none when only the driver knows where to
  // Stops still ahead have an ETA; everything before them is done.
  const done = bus.waiting || !bus.etas?.length ? 0 : stops.length - bus.etas.length;
  const next = bus.waiting ? stops[0]?.name : bus.etas?.[0]?.name;
  return (
    <div className="trip" style={{ borderLeftColor: route?.color }}>
      {bus.report && <div className="report-note">{REPORTS[bus.report.kind]}: reported by the driver</div>}
      <div className="trip-head">
        <div><strong>{isPriority(bus, trip) && <span className="pill fc">★</span>} {iconOf(bus).emoji} <span className={alarm(bus)}>{bus.name}</span></strong> <span className="muted small">{bus.plate}</span><div className={alarm(bus)}>{route?.name ?? trip.title}</div></div>
        <div>{aside}<span className={`pill ${tripTone(bus)}`}>{tripStatus(bus)}</span><StatusPill bus={bus} /></div>
      </div>
      <div className="muted small">{wayOf(trip)}{trip.driverName && ` · Driver: ${trip.driverName}`}{trip.driverPhone && <> · <a href={`tel:${trip.driverPhone.replace(/[^\d+]/g, '')}`}>📞 {trip.driverPhone}</a></>}</div>
      {route?.custom && <div className="small changed">⚠ Changed for this trip{route.note && `: ${route.note}`}</div>}
      <LoadLine trip={trip} />
      {stops.length > 1 && <progress value={done} max={Math.max(1, stops.length - 1)} />}
      <div className="trip-times small">
        <span>Start <strong>{fmtTime(trip.startAt)}</strong></span>
        {next && <span>Next <strong>{next}</strong></span>}
        {ends && <span>{bus.online && trip.arrival ? 'Arrives' : 'Expected'} <strong>{fmtTime(ends)}</strong></span>}
      </div>
      {children}
    </div>
  );
}
