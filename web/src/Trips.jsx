import { OffRoad, besideRoad } from './offRoad.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CircleMarker, Tooltip, Polyline, useMapEvents } from 'react-leaflet';
import PlaceSearch from './PlaceSearch.jsx';
import { TRIP_TYPE, CATEGORY, capacityOf, suits, kilo, taka } from './load.jsx';
import { api, fmtTime, fmtEta } from './api.js';
import BusMap from './BusMap.jsx';
import { WaitingAt } from './Waiting.jsx';
import RouteBuilder from './RouteBuilder.jsx';
import Table from './Table.jsx';
import ConfirmModal from './ConfirmModal.jsx';
import TellDriver from './TellDriver.jsx';
import Presence from './Presence.jsx';
import { presenceOf } from './presence.js';
import { alarm, directionLabel, tripStatus, tripTone, StatusPill } from './TripCard.jsx';
import { iconOf, isPriority } from './busIcons.js';
import { useLiveBuses } from './useLiveBuses.jsx';
import { usePlace } from './place.jsx';
import { To } from './links.jsx';
import { InstantTrip, InstantList } from './Instant.jsx';
import { useTripList } from './useTripList.js';
import { status } from './Dashboard.jsx';
import { useGet } from './useGet.js';
import { ChangeTrip, MoveTrip, Checks, choice } from './TripChange.jsx';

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

/** The map while a trip without a route is made: a click or a search adds the next place. */
function PlacePicker({ places, onAdd }) {
  useMapEvents({ click: (e) => onAdd({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return (
    <>
      <PlaceSearch onPick={onAdd} />
      {places.length > 1 && <Polyline positions={places} interactive={false} pathOptions={{ color: '#5666b0', weight: 4, dashArray: '8 8' }} />}
      {places.map((p, i) => <CircleMarker key={p.key} center={p} radius={9} interactive={false} pathOptions={{ color: '#fff', weight: 2, fillColor: '#5666b0', fillOpacity: 1 }}><Tooltip permanent direction="top">{i + 1}. {p.name || 'Place'}</Tooltip></CircleMarker>)}
    </>
  );
}

/** The states of trips, as the server counts them. The first four are always there, the others only when there is one. */
const STATES = [['all', 'All'], ['active', 'Active'], ['waiting', 'Waiting'], ['closed', 'Closed'], ['sos', 'SOS'], ['stopped', 'Stopped'], ['paused', 'Paused'], ['lost', 'No signal']];
const startOf = (b) => (new Date(b.trip.startAt).toDateString() === new Date().toDateString() ? '' : `${new Date(b.trip.startAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, `) + fmtTime(b.trip.startAt);
const MOST = 100; // trips that are over, in the list
/** A trip that is over, in the shape of a vehicle on the road, for the same table. */
const asBus = (t) => ({ closed: t, busId: t.busId, name: t.busName, plate: t.plate, etas: [], trip: { id: t.id, startAt: t.startAt, title: t.routeName ?? t.title, direction: t.direction, instant: t.instant, type: t.type, driverName: t.driverName, expectedEnd: t.endedAt } });

export default function Trips({ types, onSeats, onNewRoute, focus, form, prefill, onForm, started }) {
  const { routes, lines, lineOf, list, fleet, connected, version } = useLiveBuses();
  const { inPlace, id: placeId } = usePlace();
  const [drivers, setDrivers] = useState([]);
  const [base, setBase] = useState(null);
  const [open, setOpen] = useState(form);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState(null); // { kind, bus }
  const [editing, setEditing] = useState(null); // { route, onApply } while one trip's path is being changed
  const [slot, setSlot] = useState(null);
  const [preview, setPreview] = useState(null); // the planned trip, drawn on the map
  useEffect(() => { api('/admin/users').then((u) => setDrivers(u.filter((x) => x.role === 'driver' && x.status !== 'pending' && inPlace(x.branchId)))).catch((e) => setError(e.message)); }, [version, inPlace]);
  useEffect(() => { api('/base').then(setBase).catch((e) => setError(e.message)); }, []);

  const [state, setState] = useState('all');
  const trips = useTripList(state === 'all' || state === 'closed' ? MOST : 0, true, setError);
  const active = list.filter((b) => b.trip), counts = trips.counts ?? {};
  const shown = [
    ...active.filter((b) => state === 'all' || trips.of(b)?.state === state).toSorted((a, b) => trips.placeOf(a) - trips.placeOf(b)),
    ...(state === 'all' || state === 'closed' ? trips.closed.filter((t) => !active.some((b) => b.trip.id === t.id)).map(asBus) : []),
  ];
  const countOf = (s) => (s === 'all' ? Object.values(counts).reduce((a, b) => a + b, 0) : counts[s] ?? 0);
  const instant = useGet('/admin/instant', 30_000), links = (instant.data ?? []).filter((r) => inPlace(r.branchId));
  const [ending, setEnding] = useState(null); // the bus whose trip somebody wants to end
  const end = async (b) => {
    setError('');
    try { await api(`/admin/trips/${b.trip.id}/end`, { method: 'POST' }); } catch (e) { setError(e.message); }
  };
  const [look, setLook] = useState(null); // a trip tapped in the table
  useEffect(() => setLook(null), [focus]);
  /** `result`: { error, note } about the trip that has just started. Closing makes this page anew, so the parent keeps it. */
  const closeForm = (result = null) => { setOpen(false); setPreview(null); setPlaces(null); onForm(false, result); };
  const [places, setPlaces] = useState(null); // the stops of a trip without a route, while it is being made
  const addPlace = (p) => setPlaces((list) => (list.length < 20 ? [...list, { key: (list.at(-1)?.key ?? 0) + 1, name: (p.name ?? '').slice(0, 80), lat: p.lat, lng: p.lng }] : list));

  return (
    <div className={`split admin-split${open ? '' : ' over-table'}`}>
      {editing && <aside className="panel builder" ref={setSlot} />}
      {/* Hidden, not removed, while the path is edited: the form keeps what was typed. */}
      <aside className="panel" hidden={!!editing || !open}>
        <div className={`pill ${connected ? 'ok' : 'bad'}`}>{connected ? 'Live' : 'Reconnecting…'}</div>
        {error && <div className="error">{error}</div>}
        {open && <NewTrip prefill={prefill} routes={routes} buses={fleet} drivers={drivers} base={base} onNewRoute={onNewRoute} onEdit={setEditing} onPreview={setPreview} onClose={closeForm} types={types} places={places} setPlaces={setPlaces} />}
      </aside>
      <BusMap lines={lines} lineOf={lineOf} buses={list} focus={look ?? focus} preview={preview} labels>
        {/* One child or none: any child means that an editor has the map. */}
        {editing && slot ? (
          <RouteBuilder panel={slot} base={base} depots={[]} count={0} route={editing.route}
            onCancel={() => setEditing(null)} onApply={(points) => { editing.onApply(points); setEditing(null); }} />
        ) : open && places ? <PlacePicker places={places} onAdd={addPlace} /> : null}
      </BusMap>
      {!open && (
        <section className="under">
          {(error || started?.error) && <div className="error" role="alert">{error || started.error}</div>}
          {started?.note && <div className="summary" role="status">{started.note}</div>}
          <div className="states" role="group" aria-label="Trips by status">
            {STATES.filter(([s], i) => i < 4 || countOf(s) || s === state).map(([s, label]) => <button key={s} className={`ghost small${s === 'sos' ? ' alarm' : ''}`} aria-pressed={state === s} onClick={() => setState(s)} title={s === 'closed' ? 'Of the last 7 days' : undefined}>{label} <b>{trips.counts ? countOf(s) : '…'}</b></button>)}
          </div>
          {(state === 'all' || state === 'closed') && counts.closed > MOST && <p className="muted small">Closed: the newest {MOST} of the last 7 days. Older ones are under Reports.</p>}
          <Table rows={shown} rowKey={(b) => b.trip.id} search="Search bus, route or driver" empty={state === 'all' ? 'No trips. Create one with “New trip”.' : 'No trip in this state now.'} first={(b) => trips.of(b)?.urgent ?? 0}
            onRow={(b) => (b.closed ? (location.hash = `#/${placeId}/item/trip-${b.trip.id}`) : setLook({ busId: b.busId, routeId: b.routeId }))} rowLabel={(b) => (b.closed ? 'Open the trip' : 'Show on map')}
            phone={{ title: 'route', end: 'status', line: ['start', 'bus', 'driver'] }}
            tools={<><button onClick={() => onForm(true)}>+ New trip</button><button className="ghost" onClick={() => setDialog({ kind: 'instant' })}>⚡ Instant trip</button><span className={`pill ${connected ? 'ok hint' : 'bad'}`}>{connected ? 'Live' : 'Reconnecting…'}</span></>}
            columns={[
              { key: 'start', label: 'Start', value: (b) => b.trip.startAt, short: (b) => startOf(b), cell: (b) => <><strong>{startOf(b)}</strong><To kind="trip" id={b.trip.id} className="block small">Trip {b.trip.id}</To></> },
              { key: 'route', label: 'Route', value: (b) => lineOf(b)?.name ?? b.trip.title, wide: true, short: (b) => <><span className={alarm(b)}>{lineOf(b)?.name ?? b.trip.title}</span>{lineOf(b)?.custom && <span className="late"> ⚠ {lineOf(b).note || 'Changed for this trip'}</span>} <WaitingAt tripId={b.trip.id} line={lineOf(b)} /></>, cell: (b) => <><i className="dot" style={{ background: lineOf(b)?.color }} /> <span className={alarm(b)}>{lineOf(b)?.name ?? b.trip.title}</span>{lineOf(b)?.custom && <span className="block small changed">⚠ {lineOf(b).note || 'Changed for this trip'}</span>}<WaitingAt tripId={b.trip.id} line={lineOf(b)} /></> },
              { key: 'way', label: 'Direction', value: (b) => (b.trip.instant ? 'Driver’s own way' : b.trip.title && !b.closed?.routeName ? 'No fixed route' : b.trip.direction === 'outgoing' ? 'From base' : 'To base') },
              { key: 'kind', label: 'Kind', value: (b) => (b.trip.instant ? 'Instant trip' : TRIP_TYPE[b.trip.type][0]), cell: (b) => <>{b.trip.instant ? '⚡ Instant trip' : TRIP_TYPE[b.trip.type][0]}{b.trip.seats && <button className="link block small" onClick={() => onSeats(b.trip.id)}>{b.trip.seats.free} of {b.trip.seats.offered} seats free</button>}{b.trip.load && <span className="block muted small">{b.trip.load.parcels} {b.trip.load.parcels === 1 ? 'parcel' : 'parcels'}, {kilo(b.trip.load.kg)} of {kilo(b.trip.load.limit)}</span>}</> },
              { key: 'bus', label: 'Bus', value: (b) => `${b.name} ${b.plate}`, short: (b) => <span className={alarm(b)}>{b.name}</span>, cell: (b) => <>{isPriority(b) && <span className="pill fc">★</span>} {iconOf(b).emoji} <span className={alarm(b)}>{b.name}</span> <span className="muted small">{b.plate}</span></> },
              { key: 'driver', label: 'Driver', value: (b) => `${b.trip.driverName} ${b.trip.driverPhone ?? ''} ${b.closed ? '' : presenceOf(b).label}`, short: (b) => <>{b.trip.driverName} {!b.closed && <Presence bus={b} />}</>, cell: (b) => <>{b.trip.driverName}{!b.closed && <span className="block small"><Presence bus={b} /></span>}{b.trip.driverPhone && <a className="block small" href={`tel:${b.trip.driverPhone.replace(/[^\d+]/g, '')}`}>📞 {b.trip.driverPhone}</a>}</> },
              { key: 'next', label: 'Next stop', value: (b) => b.etas?.[0]?.name ?? null, cell: (b) => (b.etas?.[0] ? <>{b.etas[0].name} <span className="muted small">{fmtEta(b.etas[0].seconds)}</span></> : '—') },
              { key: 'end', label: 'Arrives', value: (b) => b.trip.arrival ?? b.trip.expectedEnd, cell: (b) => { const at = b.trip.arrival ?? b.trip.expectedEnd; return at ? fmtTime(at) : <span className="muted">Not known</span>; } },
              { key: 'status', label: 'Status', wide: true, value: (b) => (b.closed ? status(b.closed)[1] : tripStatus(b)), cell: (b) => (b.closed ? <span className={`pill ${status(b.closed)[0]}`}>{status(b.closed)[1]}</span> : <span className="pills"><span className={`pill ${tripTone(b)}`}>{tripStatus(b)}</span><StatusPill bus={b} /></span>) },
              { key: 'x', label: '', cell: (b) => !b.closed && <span className="row"><button className="ghost small" onClick={() => setDialog({ kind: 'tell', bus: b })}>Message</button>{!b.trip.instant && <button className="ghost small" onClick={() => setDialog({ kind: 'change', bus: b })}>Change</button>}{(b.trip.seats || b.trip.load) && <button className="ghost small" onClick={() => setDialog({ kind: 'move', bus: b })}>Move</button>}<button className="danger small" onClick={() => setEnding(b)}>End</button></span> },
            ]} />
          {instant.error && <div className="error" role="alert">{instant.error}</div>}
          {links.length > 0 && <InstantList rows={links} reload={instant.reload} onError={setError} />}
        </section>
      )}
      {dialog?.kind === 'instant' && <InstantTrip types={types} onClose={() => { setDialog(null); instant.reload(); }} />}
      {dialog?.kind === 'change' && <ChangeTrip bus={dialog.bus} drivers={drivers} onClose={() => setDialog(null)} />}
      <ConfirmModal open={!!ending} title={`End the trip of ${ending?.name}?`} message="Riders do not see the bus any more, and the driver’s phone stops sending its position." confirmText="End trip" onCancel={() => setEnding(null)} onConfirm={async () => { await end(ending); setEnding(null); }} />
      {dialog?.kind === 'tell' && <TellDriver tripId={dialog.bus.trip.id} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'move' && <MoveTrip tripId={dialog.bus.trip.id} name={dialog.bus.name} onClose={() => setDialog(null)} />}
    </div>
  );
}

const NO_ROUTE = 'none';
/** `prefill`: { route, direction } of a trip that has to be driven by another bus. */
function NewTrip({ prefill, routes, buses, drivers, base, onNewRoute, onEdit, onPreview, onClose, types, places, setPlaces }) {
  const [f, setF] = useState({ type: 'passenger', seats: '', driver: '', direction: prefill?.direction ?? 'incoming', route: prefill?.route ? String(prefill.route) : '', bus: '', auto: {}, audience: 'all', note: '' });
  const [points, setPoints] = useState(null); // changed stops for this trip, depot first
  const [dirty, setDirty] = useState(false), [askLeave, setAskLeave] = useState(false); // something was typed or picked; Cancel asks first
  const [plan, setPlan] = useState(null);
  const [typed, setTyped] = useState({}); // stop id -> 'HH:MM'
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const kindOfBus = (b) => types.find((t) => t.id === b?.typeId);
  const bus = buses.find((b) => b.busId === Number(f.bus)), kind = kindOfBus(bus);
  const people = f.type === 'passenger' || f.type === 'mixed', cargo = f.type === 'parcel' || f.type === 'mixed';
  const chooseType = (type) => { setF({ ...f, type, bus: suits(type, kind) ? f.bus : '' }); if (type === 'passenger' || type === 'charter') setPicked([]); };
  const [parcels, setParcels] = useState([]); // waiting ones
  const [picked, setPicked] = useState([]);
  useEffect(() => { if (cargo) api('/admin/parcels').then((l) => setParcels(l.filter((p) => p.status === 'waiting' && !p.forLink))).catch((e) => setError(e.message)); }, [cargo]);
  const place = usePlace(), { places: saved } = useLiveBuses();
  const loadable = parcels.filter((p) => place.inPlace(p.branchId) || p.branchId == null);
  const kg = loadable.filter((p) => picked.includes(p.id)).reduce((n, p) => n + p.weightKg, 0), over = kind?.loadKg != null ? kg - kind.loadKg : 0;
  const free = f.route === NO_ROUTE;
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
    const pick = (k) => (k === 'route' && f.route === NO_ROUTE ? f.route : null) || usual[k] || (f[k] !== f.auto[k] ? f[k] : '');
    const next = { driver: pick('driver'), route: pick('route'), audience: bus?.audience ?? f.audience };
    const missing = [bus?.defaultDriverId && !usual.driver && `${driver?.name ?? 'The default driver'} is not available now`, bus?.defaultRouteId && !usual.route && 'The default route has no stops'].filter(Boolean);
    setF({ ...f, ...next, bus: e.target.value, seats: '', auto: usual, missing });
    if (next.route !== f.route) { setTyped({}); setPoints(null); }
  }
  const choose = (patch) => { // another route or direction starts the plan again
    setF({ ...f, ...patch });
    if (patch.route !== undefined) setPlaces(patch.route === NO_ROUTE ? places ?? [] : null);
    setTyped({});
    if (patch.route !== undefined) setPoints(null);
  };

  // The server judges every vehicle and driver by the same rules that the start of the trip follows.
  const [fit, setFit] = useState(null);
  // Times go along as soon as one was typed: untouched they mean now, and the usual length of the route.
  const typedAt = plan && Object.keys(typed).length ? timesOf(plan.stops, typed).map((t) => Math.round(t / 60_000) * 60_000) : null;
  const asked = JSON.stringify({ ...(f.route && { route_id: free ? null : Number(f.route) }), direction: f.direction, ...(typedAt && { ...(typed[plan.stops[0].id] && { start_at: typedAt[0] }), expected_end: typedAt.at(-1) }), type: f.type, ...(f.bus && { bus_id: Number(f.bus) }), ...(f.driver && { driver_id: Number(f.driver) }), ...(people && kind && f.seats !== '' && { seats: Number(f.seats) }) });
  useEffect(() => {
    let old = false;
    api('/admin/trips/check', { method: 'POST', body: JSON.parse(asked) }).then((x) => { if (!old) setFit(x); }).catch(() => { if (!old) setFit(null); }); // the start itself still says what is wrong
    return () => { old = true; };
  }, [asked, buses.map((b) => `${b.trip?.id ?? ''}${b.status ?? ''}`).join()]); // eslint-disable-line
  const judged = (list, id) => fit?.[list].find((x) => x.id === id);
  const stopped = fit?.checks.some((c) => c.level === 'stop');

  const usable = routes.filter((r) => r.stops.length > 1);
  const route = usable.find((r) => r.id === Number(f.route));
  const busyDrivers = new Set(buses.filter((b) => b.trip).map((b) => b.driverId));
  const freeBus = (id) => buses.some((b) => b.busId === id && !b.trip);

  // Only where they are matters for the plan, not what they are called.
  const where = free ? (places ?? []).map((p) => `${p.lat},${p.lng}`).join(';') : '';
  const spots = useMemo(() => (where ? where.split(';').map((s) => { const [lat, lng] = s.split(',').map(Number); return { lat, lng }; }) : []), [where]);
  const nameAt = (i) => places?.[i]?.name.trim() ?? '';

  const show = useRef(onPreview);
  show.current = onPreview;
  useEffect(() => {
    setPlan(null);
    if (free && spots.length > 1) {
      let old = false;
      show.current(null);
      api('/admin/plan', { method: 'POST', body: { route_id: null, points: spots.map(({ lat, lng }, i) => ({ name: `Place ${i + 1}`, lat, lng })) } })
        .then((p) => { if (!old) { setPlan(p); setError(''); } }).catch((e) => { if (!old) setError(e.message); });
      return () => { old = true; };
    }
    if (!route) { show.current(null); return; }
    let stale = false;
    api('/admin/plan', { method: 'POST', body: { route_id: route.id, direction: f.direction, ...(points && { points }) } })
      .then((p) => { if (!stale) { setPlan(p); setError(''); show.current({ key: 'preview', id: route.id, name: route.name, color: route.color, stops: p.stops, path: p.path }); } })
      .catch((e) => { if (!stale) setError(e.message); });
    return () => { stale = true; };
  }, [route?.id, f.direction, points, spots]); // eslint-disable-line

  const beside = plan ? besideRoad(plan.stops, plan.path) : [];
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
    route: points ? { ...route, stops: [...points, base] } : route,
    onApply: (p) => { setPoints(p); setTyped({}); },
  });

  async function submit(e) {
    e.preventDefault();
    if (!plan) return;
    if (free && places.some((p) => !p.name.trim())) return setError('Give every place a name.');
    if (over > 0.001) return setError(`The parcels are ${kilo(over)} over the limit of this vehicle.`);
    if (late > 0) return setError(`${free ? nameAt(late) : plan.stops[late].name} is earlier than the stop before it.`);
    setError(''); setBusy(true);
    const fresh = timesOf(plan.stops, typed); // an untouched start means now
    try {
      const { id, filled } = await api('/admin/trips', { method: 'POST', body: {
        type: f.type, ...(people && kind && f.seats !== '' && { seats: Number(f.seats) }),
        driver_id: Number(f.driver), route_id: free ? null : route.id, bus_id: Number(f.bus), direction: f.direction, audience: f.audience, note: plan.custom || free ? f.note : '',
        stops: plan.stops.map(({ id, name, lat, lng, via, own }, i) => ({ id, name: free ? nameAt(i) : name, lat, lng, via, own, at: Math.round(fresh[i]) })),
      } });
      // The trip runs now. A parcel that could not go on it (somebody else took it) stays in the list, and we say so.
      const left = [], on = cargo && filled?.parcels ? (await api('/admin/parcels')).filter((p) => p.tripId === id).map((p) => p.id) : []; // some got on by themselves
      for (const p of cargo ? picked.filter((x) => !on.includes(x)) : []) await api(`/admin/parcels/${p}/load`, { method: 'POST', body: { trip_id: id } }).catch((e2) => left.push(`#${p}: ${e2.message}`));
      const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
      onClose({
        error: left.length ? `The trip has started, but not every parcel is on it. ${left.join('. ')}` : '',
        note: filled ? [filled.seats && `Seats given to ${count(filled.seats, 'regular rider')}.`, filled.parcels && `${count(filled.parcels, 'parcel')} of this route got on.`, filled.left.length && `Not on it: ${filled.left.join('; ')}.`].filter(Boolean).join(' ') : '',
      });
    } catch (e2) { setError(e2.message); setBusy(false); }
  }

  return (
    <>
    <form className="builder" onSubmit={submit} onInput={() => setDirty(true)}>
      <h3>New trip</h3>
      <fieldset className="trip-types"><legend>Trip type</legend>
        {Object.entries(TRIP_TYPE).map(([k, [title, text]]) => <label key={k} className={`option${f.type === k ? ' on' : ''}`}><input type="radio" name="trip-type" value={k} checked={f.type === k} onChange={() => chooseType(k)} /><span><strong>{title}</strong><small>{text}</small></span></label>)}
      </fieldset>
      <label>Vehicle
        <select value={f.bus} onChange={chooseBus} required>
          <option value="">Select a vehicle…</option>
          {buses.map((b) => {
            const t = kindOfBus(b), c = choice(judged('buses', b.busId), '');
            const no = b.trip ? 'on a trip' : b.status === 'broken' ? 'broken' : !suits(f.type, t) ? (t ? CATEGORY[t.category][1].toLowerCase() : 'no transport type') : null; // short words for the usual reasons
            return <option key={b.busId} value={b.busId} disabled={!!no || c.disabled}>{isPriority(b) ? '★ ' : ''}{iconOf(b).emoji} {b.name} · {b.plate}{no ? ` (${no})` : `${t ? `, ${capacityOf(t)}` : ''}${c.text}`}</option>;
          })}
        </select>
      </label>
      {!buses.some((b) => suits(f.type, kindOfBus(b))) && <p className="small changed">No vehicle is made for this. Give one a transport type under Transport.</p>}
      {f.missing?.length > 0 && <p className="small changed">{f.missing.join('. ')}. Please select below.</p>}
      {!free && <div className="choice">
        <button type="button" className={f.direction === 'incoming' ? '' : 'ghost'} onClick={() => choose({ direction: 'incoming' })}>Incoming<span>Depot → Base</span></button>
        <button type="button" className={f.direction === 'outgoing' ? '' : 'ghost'} onClick={() => choose({ direction: 'outgoing' })}>Outgoing<span>Base → Depot</span></button>
      </div>}
      <label>Route
        <select value={f.route} onChange={(e) => choose({ route: e.target.value })} required>
          <option value="">Select a route…</option>
          <option value={NO_ROUTE}>No fixed route (choose places)</option>
          {usable.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      </label>
      {free && <div className="summary places">
        <span className="muted small">{!places.length ? 'Click the map or search where the trip starts.' : places.length === 1 ? 'Now add where it goes.' : 'You can add more places between or after.'}</span>
        {places.map((p, i) => <div className="row" key={p.key}><input aria-label={`Name of place ${i + 1}`} placeholder={i ? 'Deliver to' : 'Start from'} value={p.name} maxLength={80} onChange={(e) => setPlaces(places.map((x) => (x === p ? { ...x, name: e.target.value } : x)))} /><button type="button" className="ghost small" aria-label={`Remove place ${i + 1}`} onClick={() => { setTyped({}); setPlaces(places.filter((x) => x !== p)); }}>✕</button></div>)}
        {base && !places.length && <button type="button" className="ghost" onClick={() => setPlaces([{ key: 1, name: base.name, lat: base.lat, lng: base.lng }])}>Start from {base.name}</button>}
        {saved.length > 0 && places.length < 20 && <select aria-label="Add a saved place" value="" onChange={(e) => { const p = saved.find((x) => x.id === Number(e.target.value)); if (p) setPlaces([...places, { key: (places.at(-1)?.key ?? 0) + 1, name: p.name, lat: p.lat, lng: p.lng }]); }}><option value="">★ Add a saved place…</option>{saved.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
      </div>}
      {!usable.length && !free && <button type="button" className="ghost" onClick={onNewRoute}>Create a route first</button>}
      {(route || spots.length > 1) && !plan && !error && <p className="muted small">Planning the route…</p>}
      {plan && last && <button type="button" className="ghost" onClick={copyLast}>↻ Use last trip’s times ({fmtTime(last.stops[0].at)})</button>}
      {plan && (
        <div className="summary">
          {!free && <strong>{directionLabel[f.direction]}</strong>}
          <ol className="times">
            {plan.stops.map((s, i) => (
              <li key={s.id}>
                <span>{free ? nameAt(i) || `Place ${i + 1}` : s.name}{s.id < 0 && !free && <em> new</em>}</span>
                <input type="time" aria-label={`Time at ${free ? `place ${i + 1}` : s.name}`} value={toInput(times[i])} className={late === i ? 'wrong' : ''}
                  onChange={(e) => { const { [s.id]: _, ...rest } = typed; setTyped(e.target.value ? { ...rest, [s.id]: e.target.value } : rest); }} />
                <OffRoad at={beside[i]} onMove={free && places[i] ? (to) => setPlaces(places.map((x, j) => (j === i ? { ...x, ...to } : x))) : null} />
              </li>
            ))}
          </ol>
          <span className="muted small">About {(plan.meters / 1000).toFixed(1)} km. Change a time and the stops after it move too.{!typed[plan.stops[0].id] && ' The trip starts now.'}</span>
          {!free && <div className="row wrap">
            <button type="button" className="ghost" onClick={editPath}>✎ Change path or stops for this trip</button>
            {points && <button type="button" className="ghost" onClick={() => { setPoints(null); setTyped({}); }}>Use the normal route</button>}
          </div>}
          {plan.custom && <label>Reason, shown to everyone (optional)<input value={f.note} maxLength={200} placeholder="Road block at Ashulia" onChange={set('note')} /></label>}
        </div>
      )}
      <label>Driver
        <select value={f.driver} onChange={set('driver')} required>
          <option value="">Select a driver…</option>
          {drivers.map((d) => { const c = choice(judged('drivers', d.id), `${d.name}${d.phone ? ` · ${d.phone}` : ''}`); return <option key={d.id} value={d.id} disabled={busyDrivers.has(d.id) || c.disabled}>{busyDrivers.has(d.id) ? `${d.name} (on a trip)` : c.text}</option>; })}
        </select>
      </label>
      {people && kind && <label>Seats offered (it has {kind.seats})<input type="number" min={0} max={kind.seats} placeholder="All that work" value={f.seats} onChange={set('seats')} /></label>}
      {people && bus && !kind && <p className="muted small">This vehicle has no transport type, so its seats are not counted.</p>}
      {cargo && (
        <fieldset><legend>Parcels to take</legend><div className="summary">
          {!loadable.length && <span className="muted small">No parcel is waiting. You can add them later under Parcels.</span>}
          <div className="pick-list">{loadable.map((p) => <label className="check" key={p.id}><input type="checkbox" checked={picked.includes(p.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, p.id] : picked.filter((x) => x !== p.id))} /><span>#{p.id} {p.item}<small className="block muted">{p.dropoff} · {kilo(p.weightKg)}{p.cod > 0 && ` · ${taka(p.cod)}`}</small></span></label>)}</div>
          {kind && <span>{kilo(kg)} of {kilo(kind.loadKg)} <span className={`pill ${over > 0.001 ? 'bad' : 'ok'}`}>{over > 0.001 ? `${kilo(over)} too heavy` : 'Within limit'}</span></span>}
        </div></fieldset>
      )}
      {!drivers.length && <p className="muted small">No drivers yet. Add one under People.</p>}
      {error && <div className="error">{error}</div>}
      {(f.bus || f.driver) && fit && <Checks checks={fit.checks} fine={f.bus && f.driver && f.route ? 'Nothing stands against this trip' : null} />}
      <button className="big" disabled={busy || !plan || stopped}>{busy ? 'Creating…' : plan && times[0] - Date.now() > 300_000 ? `Create trip for ${fmtTime(times[0])}` : '▶ Start trip now'}</button>
      <button type="button" className="ghost" onClick={() => (dirty ? setAskLeave(true) : onClose())}>Cancel</button>
    </form>
    <ConfirmModal open={askLeave} title="Leave without saving?" message="What you chose for this trip will be lost." confirmText="Leave" cancelText="Keep writing" onCancel={() => setAskLeave(false)} onConfirm={() => onClose()} />
    </>
  );
}
