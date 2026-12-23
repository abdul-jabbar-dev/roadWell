import { useEffect, useState } from 'react';
import { api, fmtDelay, fmtTime } from './api.js';
import Table from './Table.jsx';
import { TRIP_TYPE, DRIVER_TYPE } from './load.jsx';
import { csv, download } from './csv.js';
import { usePlace } from './place.jsx';
import DayPicker, { dayOf, dayTitle } from './DayPicker.jsx';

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
  pause: 'Paused', end: 'Driver ended the trip', status: 'Bus status', net_lost: 'Internet lost', net_back: 'Internet back',
  gps_lost: 'GPS lost', gps_back: 'GPS back', restarted: 'App or phone restarted',
};
const kmh = (ms) => (ms == null ? '—' : `${Math.round(ms * 3.6)} km/h`);
const Activity = ({ trip }) => (trip.topSpeed == null && !trip.events?.length ? null : (
  <>
    <p className="muted small">Top speed {kmh(trip.topSpeed)}.</p>
    {trip.events.length > 0 && (
      <table className="inner">
        <thead><tr><th>Time</th><th>Activity</th></tr></thead>
        <tbody>{trip.events.map((e) => <tr key={`${e.ts}-${e.type}`}><td>{fmtTime(e.ts)}</td><td>{WHAT[e.type] ?? e.type}{e.type === 'status' ? `: ${e.value ?? 'cleared'}` : ''}</td></tr>)}</tbody>
      </table>
    )}
  </>
));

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

  const end = (t) => t.ended ?? t.last_seen;
  const bus = { key: 'bus', label: 'Bus', value: (t) => `${t.bus_name} ${t.plate}`, cell: (t) => <><strong>{t.bus_name}</strong> <span className="muted small">{t.plate}</span></> };
  const columns = [
    { key: 'started', label: 'Started', cell: (t) => <strong>{fmtTime(t.started)}</strong> },
    { key: 'end', label: 'Ended', value: end, cell: (t) => (t.ended ? fmtTime(t.ended) : <>{fmtTime(t.last_seen)} <span className="muted small">last seen</span></>) },
    { key: 'took', label: 'Time taken', value: (t) => end(t) - t.started, cell: (t) => minutes(end(t) - t.started) },
    { key: 'route_name', label: 'Route' },
    bus,
    { key: 'type', label: 'Kind', value: (t) => TRIP_TYPE[t.trip_type]?.[0] ?? '—' },
    ...(isAdmin ? [{ key: 'driver_name', label: 'Driver' }] : []),
    { key: 'stops', label: 'Stops passed', value: (t) => t.stops.length },
    { key: 'topSpeed', label: 'Top speed', value: (t) => t.topSpeed ?? -1, cell: (t) => kmh(t.topSpeed) },
    { key: 'delay', label: 'Timetable', value: (t) => t.stops.at(-1)?.delay_sec, cell: (t) => <Delay sec={t.stops.at(-1)?.delay_sec} /> },
  ];
  const save = () => download(`trips-${date}.csv`, csv([
    ['Started', 'Ended', 'Minutes', 'Kind', 'Route', 'Bus', 'Plate', 'Driver', 'Driver type', 'Stops passed', 'Top speed km/h', 'Late at the last stop (min)'],
    ...trips.map((t) => [fmtTime(t.started), t.ended ? fmtTime(t.ended) : '', Math.round((end(t) - t.started) / 60_000), TRIP_TYPE[t.trip_type]?.[0], t.route_name, t.bus_name, t.plate, t.driver_name, DRIVER_TYPE[t.driver_type], t.stops.length, t.topSpeed == null ? '' : Math.round(t.topSpeed * 3.6), t.stops.at(-1)?.delay_sec == null ? '' : Math.round(t.stops.at(-1).delay_sec / 60)]),
  ]));
  // One row for every time a bus passed the chosen stop.
  const atStop = (trips ?? []).flatMap((t) => t.stops.filter((s) => s.stop_name === stop).map((s) => ({ ...t, at: s.ts, delay: s.delay_sec, id: `${t.bus_id}-${s.ts}` })));

  return (
    <div className="page wide-page">
      <header className="head"><div><h1>{isAdmin ? 'Trip history' : 'My history'}</h1><p>{isAdmin ? 'Every trip of a day, with its stops and delays' : 'Your trips of a day'}</p></div></header>
      <DayPicker day={date} onChange={setDate} max={dayOf(Date.now())} />
      <h3 className="day-title">{dayTitle(date)}</h3>
      {error && <div className="error">{error}</div>}
      {!trips && !error && <p className="muted">Loading…</p>}
      {trips && (
        <Table key={stop ? 'stop' : 'trips'} rows={stop ? atStop : trips} rowKey={(t) => t.id ?? `${t.bus_id}-${t.started}`} search="Search route, bus or driver" empty="No trips on this date."
          sort={{ key: stop ? 'at' : 'started', down: !stop }}
          columns={stop ? [{ key: 'at', label: `Time at ${stop}`, cell: (t) => <strong>{fmtTime(t.at)}</strong> }, { key: 'route_name', label: 'Route' }, bus, { key: 'driver_name', label: 'Driver' }, { key: 'delay', label: 'Timetable', cell: (t) => <Delay sec={t.delay} /> }] : columns}
          detail={stop ? undefined : (t) => <><StopTable stops={t.stops} /><Activity trip={t} /></>}
          tools={(<>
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
