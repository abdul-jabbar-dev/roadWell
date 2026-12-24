import { lazy, Suspense, useEffect, useState } from 'react';
import { api, fmtDelay, fmtTime } from './api.js';
import Table from './Table.jsx';
import { TRIP_TYPE, DRIVER_TYPE, taka, kilo } from './load.jsx';
import { To } from './links.jsx';
import { csv, download } from './csv.js';
import { usePlace } from './place.jsx';
import DayPicker, { dayOf, dayTitle } from './DayPicker.jsx';

const TripPath = lazy(() => import('./TripPath.jsx')); // the map library is big: only when somebody opens a trip's way

const unique = (list) => [...new Set(list.filter(Boolean))].sort();
const minutes = (ms) => { const m = Math.round(ms / 60_000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
const tone = (sec) => (sec == null ? 'done' : sec > 120 ? 'wait' : 'ok');
const Delay = ({ sec }) => (sec == null ? '—' : <span className={`pill ${tone(sec)}`}>{fmtDelay(sec)}</span>);

const StopTable = ({ stops }) => (!stops.length ? <p className="muted">No stop passed.</p> : (
  <table className="inner">
    <thead><tr><th>#</th><th>Stop</th><th>Time</th><th>Timetable</th></tr></thead>
    <tbody>{stops.map((s) => <tr key={`${s.seq}-${s.ts}`}><td>{s.seq}</td><td>{s.stop_name}</td><td>{fmtTime(s.ts)}</td><td><Delay sec={s.delay_sec} /></td></tr>)}</tbody>
  </table>
));

const WHAT = {
  pause: 'Paused', skip: 'Skipped a stop', end: 'Driver ended the trip', status: 'Bus status', net_lost: 'Internet lost', net_back: 'Internet back', speeding: 'Too fast',
  gps_lost: 'GPS lost', gps_back: 'GPS back', restarted: 'App or phone restarted',
};
const kmh = (ms) => (ms == null ? '—' : `${Math.round(ms * 3.6)} km/h`);
const Activity = ({ trip }) => (trip.topSpeed == null && !trip.events?.length ? null : (
  <>
    <p className="muted small">Top speed {kmh(trip.topSpeed)}.</p>
    {trip.events.length > 0 && (
      <table className="inner">
        <thead><tr><th>Time</th><th>Activity</th></tr></thead>
        <tbody>{trip.events.map((e) => <tr key={`${e.ts}-${e.type}`}><td>{fmtTime(e.ts)}</td><td>{WHAT[e.type] ?? e.type}{e.type === 'status' ? `: ${e.value ?? 'cleared'}` : e.type === 'speeding' ? `: ${e.value} km/h` : ''}</td></tr>)}</tbody>
      </table>
    )}
  </>
));

const sum = (list, value) => list.reduce((n, x) => n + (value(x) ?? 0), 0);
const PAID = { fuel: 'fuel', toll: 'toll', case: 'traffic case', maintenance: 'repair', allowance: 'allowance', other: 'other' };
/** What the trip carried, in words. */
const Carried = ({ trip: { riders: r, parcels: p, spent: s, trip_id: id, went_on: on }, isAdmin }) => (
  <>
    {on && <p className="muted small">Another vehicle or driver went on with this trip. What it carried is in the row of the last one.</p>}
    {r && <p>Passengers: <strong>{r.carried}</strong> carried{r.gotOff > 0 && `, ${r.gotOff} got off on the way`}{r.absent > 0 && `, ${r.absent} did not come`}{r.seats != null && `. ${r.seats} seats offered`}.</p>}
    {p && <p>Parcels: <strong>{p.delivered}</strong> of {p.total} delivered{p.failed > 0 && `, ${p.failed} not delivered`}{p.open > 0 && `, ${p.open} still to hand over`}. {kilo(p.kg)}{p.cash > 0 && `, ${taka(p.cash)} taken in cash`}.{p.differ > 0 && <> <span className="changed">The count of {p.differ === 1 ? 'one parcel' : `${p.differ} parcels`} differs</span></>}</p>}
    {s && <p>Paid on the way: <strong>{taka(s.total)}</strong> ({Object.entries(PAID).filter(([k]) => s[k]).map(([k, name]) => `${name} ${taka(s[k])}`).join(', ')}).</p>}
    {isAdmin && id && <p><To kind="trip" id={id}>{s ? 'Open the trip and its bill' : 'Open the trip: who and what was on it'}</To></p>}
  </>
);

/** The map is made only when somebody asks for it. */
function Way({ trip, own }) {
  const [open, setOpen] = useState(false);
  if (!trip.trip_id || (own && trip.went_on)) return null;
  return open ? <Suspense fallback={<p className="muted">Loading the map…</p>}><TripPath id={trip.trip_id} live={!trip.ended} own={own} /></Suspense> : <p><button className="ghost" onClick={() => setOpen(true)}>🗺️ Where it was and when</button></p>;
}

export default function History({ isAdmin }) {
  const [date, setDate] = useState(() => dayOf(Date.now()));
  const { inPlace } = usePlace();
  const [all, setTrips] = useState(null);
  const [kind, setKind] = useState('');
  const trips = all?.filter((t) => !isAdmin || (inPlace(t.branch_id) && (!kind || t.driver_type === kind)));
  const [error, setError] = useState('');
  const [stop, setStop] = useState('');

  useEffect(() => {
    let current = true; // ignore a slow answer for a date no longer selected
    setTrips(null);
    const load = () => api(`/history?date=${date}`)
      .then((d) => { if (current) { setTrips(d); setError(''); } })
      .catch((e) => current && setError(e.message));
    load();
    const timer = date === dayOf(Date.now()) ? setInterval(load, 15_000) : null;
    return () => { current = false; clearInterval(timer); };
  }, [date]);

  const people = trips?.filter((t) => t.riders) ?? [], cargo = trips?.filter((t) => t.parcels) ?? [], paid = trips?.filter((t) => t.spent) ?? [];
  const end = (t) => t.ended ?? t.last_seen;
  const bus = { key: 'bus', label: 'Bus', value: (t) => `${t.bus_name} ${t.plate}`, short: (t) => t.bus_name, cell: (t) => <><strong>{t.bus_name}</strong> <span className="muted small">{t.plate}</span></> };
  const delayOf = (t) => t.stops.at(-1)?.delay_sec;
  // `wide`: Carried, StopTable and Activity say it below the row of a phone
  const columns = [
    { key: 'started', label: 'Started', cell: (t) => <strong>{fmtTime(t.started)}</strong> },
    { key: 'end', label: 'Ended', value: end, cell: (t) => (t.ended ? fmtTime(t.ended) : t.no_gps ? <span className="muted small">not ended</span> : <>{fmtTime(t.last_seen)} <span className="muted small">last seen</span></>) },
    { key: 'took', label: 'Time taken', value: (t) => end(t) - t.started, cell: (t) => <>{!(t.no_gps && !t.ended) && minutes(end(t) - t.started)}{t.no_gps && <span className="block small low">No GPS came</span>}</> },
    { key: 'route_name', label: 'Route' },
    bus,
    { key: 'type', label: 'Kind', value: (t) => TRIP_TYPE[t.trip_type]?.[0] ?? '—' },
    ...(isAdmin ? [{ key: 'driver_name', label: 'Driver' }] : []),
    { key: 'riders', label: 'Passengers', wide: true, value: (t) => t.riders?.carried ?? -1, cell: (t) => (t.riders ? <strong>{t.riders.carried}</strong> : '—') },
    { key: 'parcels', label: 'Parcels', wide: true, value: (t) => t.parcels?.delivered ?? -1, cell: (t) => (t.parcels ? <><strong>{t.parcels.delivered}</strong> of {t.parcels.total}{t.parcels.cash > 0 && <span className="block muted small">{taka(t.parcels.cash)}</span>}{t.parcels.differ > 0 && <span className="block small low">Count differs</span>}</> : '—') },
    ...(paid.length ? [{ key: 'spent', label: 'Paid', wide: true, value: (t) => t.spent?.total ?? -1, cell: (t) => (t.spent ? taka(t.spent.total) : '—') }] : []),
    { key: 'stops', label: 'Stops passed', wide: true, value: (t) => t.stops.length },
    { key: 'topSpeed', label: 'Top speed', wide: true, value: (t) => t.topSpeed ?? -1, cell: (t) => kmh(t.topSpeed) },
    { key: 'delay', label: 'Timetable', value: delayOf, cell: (t) => (delayOf(t) == null ? '—' : <Delay sec={delayOf(t)} />) },
  ];
  const save = () => download(`trips-${date}.csv`, csv([
    ['Started', 'Ended', 'Minutes', 'Kind', 'Route', 'Bus', 'Plate', 'Driver', 'Driver type', 'Passengers', 'Got off on the way', 'Did not come', 'Seats offered', 'Parcels', 'Delivered', 'Not delivered', 'Kilos', 'Cash taken (BDT)', 'Parcels with another count', ...Object.values(PAID).map((name) => `Paid: ${name} (BDT)`), 'Stops passed', 'Top speed km/h', 'Late at the last stop (min)'],
    ...trips.map((t) => [fmtTime(t.started), t.ended ? fmtTime(t.ended) : '', Math.round((end(t) - t.started) / 60_000), TRIP_TYPE[t.trip_type]?.[0], t.route_name, t.bus_name, t.plate, t.driver_name, DRIVER_TYPE[t.driver_type], t.riders?.carried ?? '', t.riders?.gotOff ?? '', t.riders?.absent ?? '', t.riders?.seats ?? '', t.parcels?.total ?? '', t.parcels?.delivered ?? '', t.parcels ? t.parcels.failed + t.parcels.open : '', t.parcels?.kg ?? '', t.parcels?.cash ?? '', t.parcels?.differ ?? '', ...Object.keys(PAID).map((k) => t.spent?.[k] ?? ''), t.stops.length, t.topSpeed == null ? '' : Math.round(t.topSpeed * 3.6), t.stops.at(-1)?.delay_sec == null ? '' : Math.round(t.stops.at(-1).delay_sec / 60)]),
  ]));
  // One row for every time a bus passed the chosen stop.
  const atStop = (trips ?? []).flatMap((t) => t.stops.filter((s) => s.stop_name === stop).map((s) => ({ ...t, at: s.ts, delay: s.delay_sec, id: `${t.bus_id}-${s.ts}` })));

  return (
    <div className="page wide-page">
      <header className="head"><div><h1>{isAdmin ? 'Trip history' : 'My history'}</h1><p className="hint">{isAdmin ? 'Every trip of a day, with its stops and delays' : 'Your trips of a day'}</p></div></header>
      <DayPicker day={date} onChange={setDate} max={dayOf(Date.now())} />
      <h3 className="day-title">{dayTitle(date)}</h3>
      {error && <div className="error">{error}</div>}
      {!trips && !error && <p className="muted">Loading…</p>}
      {trips?.length > 0 && !stop && (people.length > 0 || cargo.length > 0 || paid.length > 0) && <div className="figures">
        <div><span>Trips</span><strong>{trips.filter((t) => !t.went_on).length}</strong></div>
        {people.length > 0 && <div><span>Passengers</span><strong>{sum(people, (t) => t.riders.carried)}</strong><small>on {people.length} {people.length === 1 ? 'trip' : 'trips'}</small></div>}
        {cargo.length > 0 && <div><span>Parcels delivered</span><strong>{sum(cargo, (t) => t.parcels.delivered)} of {sum(cargo, (t) => t.parcels.total)}</strong><small>{kilo(sum(cargo, (t) => t.parcels.kg))}</small></div>}
        {cargo.length > 0 && <div><span>Cash taken</span><strong>{taka(sum(cargo, (t) => t.parcels.cash))}</strong><small>for parcels</small></div>}
        {paid.length > 0 && <div><span>Paid on the way</span><strong>{taka(sum(paid, (t) => t.spent.total))}</strong><small>{sum(paid, (t) => t.spent.case) > 0 ? `${taka(sum(paid, (t) => t.spent.case))} for traffic cases` : 'fuel, tolls and more'}</small></div>}
      </div>}
      {trips && (
        <Table key={stop ? 'stop' : 'trips'} rows={stop ? atStop : trips} rowKey={(t) => t.id ?? `${t.bus_id}-${t.started}`} search="Search route, bus or driver" empty="No trips on this date."
          sort={{ key: stop ? 'at' : 'started', down: !stop }}
          phone={stop ? { title: 'at', end: 'delay', line: ['bus', 'driver_name'] } : {
            title: 'route_name', end: 'started',
            line: ['bus', isAdmin && 'driver_name', (t) => t.no_gps && <span className="low">No GPS</span>, (t) => t.spent && `${taka(t.spent.total)} paid`, (t) => t.parcels?.differ > 0 && <span className="low">Count differs</span>, (t) => delayOf(t) > 120 && <span className="late">{fmtDelay(delayOf(t))}</span>],
          }}
          columns={stop ? [{ key: 'at', label: `Time at ${stop}`, cell: (t) => <strong>{fmtTime(t.at)}</strong> }, { key: 'route_name', label: 'Route' }, bus, { key: 'driver_name', label: 'Driver' }, { key: 'delay', label: 'Timetable', cell: (t) => (t.delay == null ? '—' : <Delay sec={t.delay} />) }] : columns}
          detail={stop ? undefined : (t) => <><Way trip={t} own={!isAdmin} /><Carried trip={t} isAdmin={isAdmin} /><StopTable stops={t.stops} /><Activity trip={t} /></>}
          filtered={!!(stop || kind)} filters={(<>
            <select value={stop} onChange={(e) => setStop(e.target.value)} aria-label="Stop">
              <option value="">All stops</option>
              {unique(trips.flatMap((t) => t.stops.map((s) => s.stop_name))).map((o) => <option key={o}>{o}</option>)}
            </select>
            {isAdmin && <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Type of driver"><option value="">All drivers</option>{Object.entries(DRIVER_TYPE).map(([k, t]) => <option key={k} value={k}>{t} drivers</option>)}</select>}
            {isAdmin && !stop && trips.length > 0 && <button className="ghost" onClick={save}>Export CSV</button>}
          </>)} />
      )}
    </div>
  );
}
