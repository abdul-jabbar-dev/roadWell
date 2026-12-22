import { useEffect, useRef, useState } from 'react';
import { api, fmtTime, fmtEta } from './api.js';
import BusMap from './BusMap.jsx';
import WaitingList from './WaitingList.jsx';
import RouteBuilder from './RouteBuilder.jsx';
import Table from './Table.jsx';
import { directionLabel, tripStatus, StatusPill } from './TripCard.jsx';
import { iconOf, isFaculty } from './busIcons.js';
import { useLiveBuses } from './useLiveBuses.jsx';

const toInput = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/** 'HH:MM' -> epoch ms on the day nearest to `near` (so 00:10 chosen at 23:50 means tomorrow). */
function fromInput(hhmm, near) {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(near);
  d.setHours(h, m, 0, 0);
  if (d.getTime() - near > 43_200_000) d.setDate(d.getDate() - 1);
  else if (near - d.getTime() > 43_200_000) d.setDate(d.getDate() + 1);
  return d.getTime();
}

/** When the bus is at each stop: the time typed for it, else the usual driving time after the stop before. */
function timesOf(stops, typed) {
  const out = [];
  stops.forEach((s, i) => {
    const usual = i ? out[i - 1] + (s.offset - stops[i - 1].offset) * 1000 : Date.now();
    out.push(typed[s.id] ? fromInput(typed[s.id], usual) : usual);
  });
  return out;
}

export default function Trips({ onNewRoute, focus, newTrip }) {
  const { routes, lines, lineOf, list, connected, version } = useLiveBuses();
  const [drivers, setDrivers] = useState([]);
  const [campus, setCampus] = useState(null);
  const [open, setOpen] = useState(newTrip > 0);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null); // { route, onApply } while one trip's path is being changed
  const [slot, setSlot] = useState(null);
  const [preview, setPreview] = useState(null); // the planned trip, drawn on the map
  useEffect(() => { api('/admin/users').then((u) => setDrivers(u.filter((x) => x.role === 'driver'))).catch((e) => setError(e.message)); }, [version]);
  useEffect(() => { api('/campus').then(setCampus).catch((e) => setError(e.message)); }, []);

  const active = list.filter((b) => b.trip);
  const end = async (b) => {
    if (!confirm(`End the trip of ${b.name}?`)) return;
    setError('');
    try { await api(`/admin/trips/${b.trip.id}/end`, { method: 'POST' }); } catch (e) { setError(e.message); }
  };
  const [look, setLook] = useState(null); // a trip tapped in the table
  useEffect(() => setLook(null), [focus]);
  const closeForm = () => { setOpen(false); setPreview(null); };

  return (
    <div className={`split admin-split${open ? '' : ' over-table'}`}>
      {editing && <aside className="panel builder" ref={setSlot} />}
      {/* Hidden, not removed, while the path is edited: the form keeps what was typed. */}
      <aside className="panel" hidden={!!editing || !open}>
        <div className={`pill ${connected ? 'ok' : 'bad'}`}>{connected ? 'Live' : 'Reconnecting…'}</div>
        {error && <div className="error">{error}</div>}
        {open && <NewTrip routes={routes} buses={list} drivers={drivers} campus={campus} onNewRoute={onNewRoute} onEdit={setEditing} onPreview={setPreview} onClose={closeForm} />}
      </aside>
      <BusMap lines={lines} lineOf={lineOf} buses={list} focus={look ?? focus} preview={preview} labels>
        {editing && slot && (
          <RouteBuilder panel={slot} campus={campus} depots={[]} count={0} route={editing.route}
            onCancel={() => setEditing(null)} onApply={(points) => { editing.onApply(points); setEditing(null); }} />
        )}
      </BusMap>
      {!open && (
        <section className="under">
          <WaitingList />
          <Table rows={active} rowKey={(b) => b.trip.id} search="Search bus, route or driver" empty="No active trips. Create one with “New trip”." sort={{ key: 'start', down: false }}
            onRow={(b) => setLook({ busId: b.busId, routeId: b.routeId })}
            tools={<><button onClick={() => setOpen(true)}>+ New trip</button><span className={`pill ${connected ? 'ok' : 'bad'}`}>{connected ? 'Live' : 'Reconnecting…'}</span></>}
            columns={[
              { key: 'start', label: 'Start', value: (b) => b.trip.startAt, cell: (b) => <strong>{fmtTime(b.trip.startAt)}</strong> },
              { key: 'route', label: 'Route', value: (b) => lineOf(b)?.name, cell: (b) => <><i className="dot" style={{ background: lineOf(b)?.color }} /> {lineOf(b)?.name}{lineOf(b)?.custom && <span className="block small changed">⚠ {lineOf(b).note || 'Changed for this trip'}</span>}</> },
              { key: 'way', label: 'Direction', value: (b) => (b.trip.direction === 'outgoing' ? 'From campus' : 'To campus') },
              { key: 'bus', label: 'Bus', value: (b) => `${b.name} ${b.plate}`, cell: (b) => <>{isFaculty(b) && <span className="pill fc">FC</span>} {iconOf(b).emoji} {b.name} <span className="muted small">{b.plate}</span></> },
              { key: 'driver', label: 'Driver', value: (b) => `${b.trip.driverName} ${b.trip.driverPhone ?? ''}`, cell: (b) => <>{b.trip.driverName}{b.trip.driverPhone && <a className="block small" href={`tel:${b.trip.driverPhone.replace(/[^\d+]/g, '')}`}>📞 {b.trip.driverPhone}</a>}</> },
              { key: 'next', label: 'Next stop', value: (b) => b.etas?.[0]?.name ?? null, cell: (b) => (b.etas?.[0] ? <>{b.etas[0].name} <span className="muted small">{fmtEta(b.etas[0].seconds)}</span></> : '—') },
              { key: 'end', label: 'Arrives', value: (b) => b.trip.arrival ?? b.trip.expectedEnd, cell: (b) => fmtTime(b.trip.arrival ?? b.trip.expectedEnd) },
              { key: 'status', label: 'Status', value: tripStatus, cell: (b) => <span className="pills"><span className={`pill ${b.waiting || b.paused ? 'wait' : b.online ? 'ok' : 'bad'}`}>{tripStatus(b)}</span><StatusPill bus={b} /></span> },
              { key: 'x', label: '', cell: (b) => <button className="danger small" onClick={() => end(b)}>End</button> },
            ]} />
        </section>
      )}
    </div>
  );
}

function NewTrip({ routes, buses, drivers, campus, onNewRoute, onEdit, onPreview, onClose }) {
  const [f, setF] = useState({ driver: '', direction: 'incoming', route: '', bus: '', auto: {}, audience: 'all', note: '' });
  const [points, setPoints] = useState(null); // changed stops for this trip, depot first
  const [plan, setPlan] = useState(null);
  const [typed, setTyped] = useState({}); // stop id -> 'HH:MM'
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  // The bus's usual driver and route are filled in. One that is not available is left blank, to be chosen by hand.
  function chooseBus(e) {
    const bus = buses.find((b) => b.busId === Number(e.target.value));
    const driver = drivers.find((d) => d.id === bus?.defaultDriverId);
    const usual = {
      driver: driver && !busyDrivers.has(driver.id) ? String(driver.id) : '',
      route: usable.some((r) => r.id === bus?.defaultRouteId) ? String(bus.defaultRouteId) : '',
      audience: bus?.audience ?? 'all',
    };
    // Keep what the admin picked by hand, unless this bus has a default of its own.
    const pick = (k) => usual[k] || (f[k] !== f.auto[k] ? f[k] : '');
    const next = { driver: pick('driver'), route: pick('route'), audience: bus?.audience ?? f.audience };
    const missing = [bus?.defaultDriverId && !usual.driver && `${driver?.name ?? 'The default driver'} is not available now`, bus?.defaultRouteId && !usual.route && 'The default route has no stops'].filter(Boolean);
    setF({ ...f, ...next, bus: e.target.value, auto: usual, missing });
    if (next.route !== f.route) { setTyped({}); setPoints(null); }
  }
  const choose = (patch) => { // another route or direction starts the plan again
    setF({ ...f, ...patch });
    setTyped({});
    if (patch.route !== undefined) setPoints(null);
  };

  const usable = routes.filter((r) => r.stops.length > 1);
  const route = usable.find((r) => r.id === Number(f.route));
  const busyDrivers = new Set(buses.filter((b) => b.trip).map((b) => b.driverId));
  const freeBus = (id) => buses.some((b) => b.busId === id && !b.trip);

  const show = useRef(onPreview);
  show.current = onPreview;
  useEffect(() => {
    setPlan(null);
    if (!route) { show.current(null); return; }
    let stale = false;
    api('/admin/plan', { method: 'POST', body: { route_id: route.id, direction: f.direction, ...(points && { points }) } })
      .then((p) => { if (!stale) { setPlan(p); setError(''); show.current({ key: 'preview', id: route.id, name: route.name, color: route.color, stops: p.stops, path: p.path }); } })
      .catch((e) => { if (!stale) setError(e.message); });
    return () => { stale = true; };
  }, [route?.id, f.direction, points]); // eslint-disable-line

  const times = plan ? timesOf(plan.stops, typed) : [];
  const late = times.findIndex((t, i) => i && t < times[i - 1]);
  const last = plan?.last;

  function copyLast() {
    const at = new Map(last.stops.map((s) => [s.id, toInput(s.at)]));
    setTyped(Object.fromEntries(plan.stops.filter((s) => s.id > 0 && at.has(s.id)).map((s) => [s.id, at.get(s.id)])));
    setF({
      ...f,
      audience: last.audience ?? 'all',
      driver: f.driver || (drivers.some((d) => d.id === last.driver_id) && !busyDrivers.has(last.driver_id) ? String(last.driver_id) : ''),
      bus: f.bus || (freeBus(last.bus_id) ? String(last.bus_id) : ''),
    });
  }

  const editPath = () => onEdit({
    route: points ? { ...route, stops: [...points, campus] } : route,
    onApply: (p) => { setPoints(p); setTyped({}); },
  });

  async function submit(e) {
    e.preventDefault();
    if (!plan) return;
    if (late > 0) return setError(`${plan.stops[late].name} is earlier than the stop before it.`);
    setError(''); setBusy(true);
    const fresh = timesOf(plan.stops, typed); // an untouched start means now
    try {
      await api('/admin/trips', { method: 'POST', body: {
        driver_id: Number(f.driver), route_id: route.id, bus_id: Number(f.bus), direction: f.direction, audience: f.audience, note: plan.custom ? f.note : '',
        stops: plan.stops.map(({ id, name, lat, lng, via }, i) => ({ id, name, lat, lng, via, at: Math.round(fresh[i]) })),
      } });
      onClose();
    } catch (e2) { setError(e2.message); setBusy(false); }
  }

  return (
    <form className="builder" onSubmit={submit}>
      <h3>New trip</h3>
      <label>Bus
        <select value={f.bus} onChange={chooseBus} required>
          <option value="">Select a bus…</option>
          {buses.map((b) => <option key={b.busId} value={b.busId} disabled={!!b.trip || b.status === 'broken'}>{isFaculty(b) ? 'FC · ' : ''}{iconOf(b).emoji} {b.name} · {b.plate}{b.trip ? ' (on a trip)' : b.status === 'broken' ? ' (broken)' : ''}</option>)}
        </select>
      </label>
      {f.missing?.length > 0 && <p className="small changed">{f.missing.join('. ')}. Please select below.</p>}
      <div className="choice">
        <button type="button" className={f.direction === 'incoming' ? '' : 'ghost'} onClick={() => choose({ direction: 'incoming' })}>Incoming<span>Depot → University</span></button>
        <button type="button" className={f.direction === 'outgoing' ? '' : 'ghost'} onClick={() => choose({ direction: 'outgoing' })}>Outgoing<span>University → Depot</span></button>
      </div>
      <label>Route
        <select value={f.route} onChange={(e) => choose({ route: e.target.value })} required>
          <option value="">Select a route…</option>
          {usable.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      </label>
      {!usable.length && <button type="button" className="ghost" onClick={onNewRoute}>Create a route first</button>}
      {route && !plan && !error && <p className="muted small">Planning the route…</p>}
      {plan && last && <button type="button" className="ghost" onClick={copyLast}>↻ Use last trip’s times ({fmtTime(last.stops[0].at)})</button>}
      {plan && (
        <div className="summary">
          <strong>{directionLabel[f.direction]}</strong>
          <ol className="times">
            {plan.stops.map((s, i) => (
              <li key={s.id}>
                <span>{s.name}{s.id < 0 && <em> new</em>}</span>
                <input type="time" aria-label={`Time at ${s.name}`} value={toInput(times[i])} className={late === i ? 'wrong' : ''}
                  onChange={(e) => { const { [s.id]: _, ...rest } = typed; setTyped(e.target.value ? { ...rest, [s.id]: e.target.value } : rest); }} />
              </li>
            ))}
          </ol>
          <span className="muted small">About {(plan.meters / 1000).toFixed(1)} km. Change a time and the stops after it move too.{!typed[plan.stops[0].id] && ' The trip starts now.'}</span>
          <div className="row wrap">
            <button type="button" className="ghost" onClick={editPath}>✎ Change path or stops for this trip</button>
            {points && <button type="button" className="ghost" onClick={() => { setPoints(null); setTyped({}); }}>Use the normal route</button>}
          </div>
          {plan.custom && <label>Reason, shown to everyone (optional)<input value={f.note} maxLength={200} placeholder="Road block at Ashulia" onChange={set('note')} /></label>}
        </div>
      )}
      <label>Driver
        <select value={f.driver} onChange={set('driver')} required>
          <option value="">Select a driver…</option>
          {drivers.map((d) => <option key={d.id} value={d.id} disabled={busyDrivers.has(d.id)}>{d.name}{d.phone ? ` · ${d.phone}` : ''}{busyDrivers.has(d.id) ? ' (on a trip)' : ''}</option>)}
        </select>
      </label>
      {!drivers.length && <p className="muted small">No drivers yet. Register one under Users.</p>}
      {error && <div className="error">{error}</div>}
      <button className="big" disabled={busy || !plan}>{busy ? 'Creating…' : plan && times[0] - Date.now() > 300_000 ? `Create trip for ${fmtTime(times[0])}` : '▶ Start trip now'}</button>
      <button type="button" className="ghost" onClick={onClose}>Cancel</button>
    </form>
  );
}
