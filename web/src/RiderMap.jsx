import { useMemo, useState } from 'react';
import { fmtEta, fmtDelay } from './api.js';
import BusMap from './BusMap.jsx';
import TripCard from './TripCard.jsx';
import { Pic, useFiles } from './media.jsx';
import { MySeat } from './load.jsx';
import SmartStop from './SmartStop.jsx';
import NearMe from './NearMe.jsx';
import { useHere } from './useHere.js';
import { around, tripTo, waitPoint, walkMinutes } from './near.js';
import { Riding, useMyWaiting } from './Waiting.jsx';
import Cross, { useCross } from './Cross.jsx';
import { useLiveBuses } from './useLiveBuses.jsx';
import { useMyRoute } from './myRoute.js';

export default function RiderMap({ focus, onSchedule, covered }) {
  const photos = useFiles('bus');
  const { routes, lines, lineOf, list: buses, connected, board, waiting } = useLiveBuses();
  const [myRoute, setMyRoute] = useMyRoute();
  const [myStop, setMyStop] = useState(() => Number(localStorage.getItem('routewell.myStop')) || null);

  const where = useHere(), wait = useMyWaiting();
  const [picked, setPicked] = useState(null); // the route tapped in the list

  const pickStop = (id) => {
    setMyStop(id);
    id ? localStorage.setItem('routewell.myStop', id) : localStorage.removeItem('routewell.myStop');
    const route = routes.find((r) => r.stops.some((s) => s.id === id));
    if (route && myRoute) setMyRoute(route.id);
  };
  const pickRoute = (id) => {
    setMyRoute(id);
    if (id && !routes.find((r) => r.id === id)?.stops.some((s) => s.id === myStop)) pickStop(null);
  };

  const choices = myRoute ? routes.filter((r) => r.id === myRoute) : routes;
  const ride = wait.ride; // on a bus nothing is near any more: only a stop that the rider chose counts
  const nearby = useMemo(() => (where.here && !ride ? around(where.here, lines, buses) : []), [where.here, lines, buses, !ride]); // eslint-disable-line
  // What the rider is looking at: what they tapped, else their own route, else the nearest.
  const chosen = nearby.find((r) => r.key === picked) ?? nearby.find((r) => r.routeId === myRoute) ?? nearby[0];
  // Their own stop if they have set one, else the nearest.
  const stops = [...routes.flatMap((r) => r.stops), ...lines.flatMap((l) => l.stops)];
  const own = stops.find((s) => s.id === myStop);
  const stop = own ?? chosen?.stop;
  const walkTo = !ride && chosen && (own ? own : chosen.roadWalk < chosen.walk - 150 ? chosen.point : chosen.stop);
  const cross = useCross(where.picking ? null : where.here, walkTo), near = own || !stop ? nearby : nearby.filter((r) => r !== chosen);
  const toStop = where.here && stop ? around(where.here, [{ id: 0, stops: [stop, stop], path: [[stop.lat, stop.lng], [stop.lat, stop.lng]] }], [])[0]?.walk : null;
  const all = buses.map((b) => ({ ...b, eta: (stop && b.online && b.etas.find((e) => e.stopId === stop.id)) || null }))
    .sort((a, b) => (a.eta?.seconds ?? 1e9) - (b.eta?.seconds ?? 1e9));
  const list = all.filter((b) => !myRoute || b.routeId === myRoute);
  const trips = list.filter((b) => b.trip);
  const idle = list.filter((b) => !b.trip && b.online);
  const notice = board?.notices.find((n) => !n.route_id || !myRoute || n.route_id === myRoute);

  // Waiting is for a trip that runs. On its road but not at the stop: that point can be told too.
  const atStop = stop && tripTo(new Set([stop.id]), lines, buses), beside = where.here && !(toStop <= 100) ? waitPoint(where.here, lines, buses, 80) : null;

  return (
    <div className="split">
      <aside className="panel">
        <div className="panel-head">
          <div className={`pill ${connected ? 'ok' : 'bad'}`}>{connected ? 'Live' : 'Reconnecting…'}</div>
          <button className="ghost small" onClick={onSchedule}>📅 Today’s schedule</button>
        </div>
        {ride && <Riding wait={wait} bus={buses.find((b) => b.busId === ride.busId)} />}
        {!ride && stop && <SmartStop stop={stop} buses={all.filter((b) => !myRoute || !own || b.routeId === myRoute)} trips={board?.trips ?? []} waiting={waiting} wait={wait} trip={atStop} beside={beside}
          walkMin={toStop != null && toStop <= 3000 ? (walkTo === stop && cross?.left?.minutes) || walkMinutes(toStop) : null} onUnset={own ? () => pickStop(null) : null} />}
        {!ride && <NearMe where={where} routes={near} chosen={chosen?.key} onChoose={(r) => { setPicked(r.key); if (myRoute) setMyRoute(r.routeId); if (myStop) pickStop(r.stop.id); }} />}
        {notice && <button className="notice-line" onClick={onSchedule}>📢 <span>{notice.text}</span></button>}
        <div className="pickers">
          <label>My route
            <select value={myRoute || ''} onChange={(e) => pickRoute(Number(e.target.value) || null)}>
              <option value="">All routes</option>
              {routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </label>
          <label>My stop
            <select value={myStop || ''} onChange={(e) => pickStop(Number(e.target.value) || null)}>
              <option value="">Select a stop…</option>
              {choices.map((r) => (
                <optgroup key={r.id} label={r.name}>
                  {r.stops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
        </div>

        <h3>Buses on the way</h3>
        {!trips.length && <p className="muted">{myRoute ? 'No bus on your route right now.' : 'No active trips right now.'}</p>}
        {trips.map((b) => (
          <TripCard key={b.trip.id} bus={b} route={lineOf(b)} aside={b.eta && <div className="eta">{fmtEta(b.eta.seconds)}</div>}><Pic id={photos.of(b.busId)} alt={`Photo of ${b.name}`} className="bus-photo" /><MySeat trip={b.trip} stops={lineOf(b)?.stops ?? []} stopId={stop?.id} aboard={ride?.tripId === b.trip.id} /></TripCard>
        ))}
        {idle.map((b) => (
          <div key={b.busId} className="bus-row">
            <div>
              <strong>{b.name}</strong> <span className="muted">{lineOf(b)?.name}</span>
              <div className="muted small">{b.offRoute ? 'Off route' : `${Math.round((b.speed ?? 0) * 3.6)} km/h`}{b.delaySec != null && ` · ${fmtDelay(b.delaySec)}`}</div>
            </div>
            <div className="eta">{b.eta ? fmtEta(b.eta.seconds) : ''}</div>
          </div>
        ))}
      </aside>

      <BusMap asleep={covered} lines={lines} lineOf={lineOf} buses={all} focus={focus} onlyRoute={myRoute} mainRoute={chosen?.routeId} myStop={myStop} onPickStop={pickStop}
        here={where.here} walkTo={walkTo} foot={cross?.path} top={cross && <Cross cross={cross} bus={walkTo === stop ? list.find((b) => b.eta && b.trip)?.eta.seconds : chosen?.atRoad?.seconds} />} onHere={where.picking ? where.pick : undefined} wait={ride ? undefined : wait} />
    </div>
  );
}
