import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CircleMarker, Marker, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { api } from './api.js';
import ConfirmModal from './ConfirmModal.jsx';
import PlaceSearch from './PlaceSearch.jsx';
import { RouteBubble } from './BusMap.jsx';
import EditablePath, { justDragged, waypoints } from './EditablePath.jsx';
import { OffRoad, across, besideRoad } from './offRoad.jsx';

import { BranchSelect } from './place.jsx';
const COLORS = ['#3b17d6', '#2563eb', '#16a34a', '#ea580c', '#9333ea', '#0891b2', '#db2777', '#ca8a04', '#dc2626'];
const at = (p) => [p.lat, p.lng];
const pin = (text, kind, color) => L.divIcon({ className: '', html: `<div class="pin ${kind}"${color ? ` style="--route:${color}"` : ''}><span>${text}</span></div>`, iconSize: [28, 28], iconAnchor: [14, 14] });
let nextKey = 0;
const toPoint = ({ id, name, lat, lng, via, back }) => ({ key: id ?? `new-${++nextKey}`, id, name, lat, lng, via: via ?? [], back: back ?? null });
const metres = (a, b) => L.latLng(at(a)).distanceTo(at(b));
const strip = ({ key, ...p }) => p;

/** Show the whole route when editing starts. */
function ShowRoute({ points }) {
  const map = useMap();
  useEffect(() => { // once the map has taken its new size, or the ends would be cut off
    const t = setTimeout(() => { map.invalidateSize({ animate: false }); if (points.length > 1) map.fitBounds(points.map(at), { padding: [60, 60], animate: false }); }, 150);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line
  return null;
}

/** An existing route split into what the editor works with. The base end is added by the server. */
function parts(route, base) {
  const own = route?.stops ?? [];
  const end = own.at(-1);
  const endsAtBase = !!end && !!base && L.latLng(at(end)).distanceTo(at(base)) < 200;
  const rest = endsAtBase ? own.slice(0, -1) : own;
  return { depot: rest[0] ? toPoint(rest[0]) : null, stops: rest.slice(1).map(toPoint) };
}

function ClickPicker({ onPick }) {
  useMapEvents({ click: (e) => { if (!justDragged()) onPick({ lat: e.latlng.lat, lng: e.latlng.lng }); } });
  return null;
}
/**
 * New route, or editing `route`: name -> depot -> stops -> base. Which way to drive it is chosen per trip.
 * Nothing changes on the server until Save.
 * With `onApply` the result goes to the caller instead of the server: a change for one trip only.
 * Lives INSIDE the page's existing map (it renders the map layers) and sends its form to `panel`,
 * so starting a new route never creates a second Leaflet map.
 */
export default function RouteBuilder({ panel, base, depots, count, route, branch: firstBranch, onApply, onDone, onCancel, onDelete }) {
  const [initial] = useState(() => ({ name: route?.name ?? '', color: route?.color ?? COLORS[count % COLORS.length], ...parts(route, base) }));
  const [name, setName] = useState(initial.name);
  const [branch, setBranch] = useState(firstBranch ?? null);
  const [color, setColor] = useState(initial.color);
  const uni = base; // fixed; set by the server
  const [depot, setDepot] = useState(initial.depot);
  const [stops, setStops] = useState(initial.stops);
  const [pick, setPick] = useState(null);
  const [label, setLabel] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // What a click on the map is setting right now.
  const step = !depot ? 'depot' : 'stop';
  const points = [depot, ...stops, uni].filter(Boolean);

  // Preview the path along real roads; straight lines until (or unless) it arrives.
  const [road, setRoad] = useState({ key: '', path: null });
  const through = waypoints(points).map(({ lat, lng, slot }) => ({ lat, lng, through: slot > 0 }));
  const key = through.map((p) => `${p.lat},${p.lng},${p.through}`).join(';');
  useEffect(() => {
    if (through.length < 2) return;
    let stale = false;
    api('/admin/road', { method: 'POST', body: { points: through } })
      .then(({ path }) => { if (!stale) setRoad({ key, path }); })
      .catch(() => {});
    return () => { stale = true; };
  }, [key]);
  const beside = besideRoad(points, road.key === key ? road.path : null);

  // Across a divided road a stop has a second place, for the way back. The road back says where.
  const twoSides = stops.some((s) => s.back), [sides, setSides] = useState(''); // '', 'busy' or 'same'
  async function otherSide() {
    setSides('busy'); setError('');
    try {
      const { path } = await api('/admin/road', { method: 'POST', body: { points: [...points].reverse().map(({ lat, lng }) => ({ lat, lng, own: true })) } });
      if (!path) throw new Error('The road back is not known now. Try again in a minute.');
      const places = besideRoad([...points].reverse(), path).reverse().map(across);
      setStops((list) => list.map((s) => ({ ...s, back: places[points.findIndex((p) => p.key === s.key)] ?? null })));
      setSides(stops.some((s) => places[points.indexOf(s)]) ? '' : 'same');
    } catch (e) { setError(e.message); setSides(''); }
  }

  function confirmPoint(e) {
    e.preventDefault();
    if (!pick) return setError('Click the map to set the location.');
    setError('');
    const place = { name: label.trim(), ...pick };
    if (!place.name) return setError('Type a name.');
    if (step === 'depot') setDepot(toPoint(place));
    else {
      // The leg that now ends at the new stop loses its dragged points.
      if (stops.length) setStops([...stops.slice(0, -1), { ...stops.at(-1), via: [] }, toPoint(place)]);
      else { setDepot({ ...depot, via: [] }); setStops([toPoint(place)]); }
    }
    setPick(null); setLabel('');
  }

  const change = (p, patch) => (p === depot ? setDepot({ ...p, ...patch }) : setStops((list) => list.map((s) => (s === p ? { ...s, ...patch } : s))));
  const setVia = (i, via) => change(points[i], { via });

  // Dragged path points belong to a leg, so a leg whose ends change loses them.
  function move(p, to) {
    if (metres(p, to) > 100) to = { ...to, back: null }; // its other side is somewhere else now
    setSides('');
    const i = stops.indexOf(p);
    if (p === depot) return setDepot({ ...p, ...to, via: [] });
    if (i === 0) setDepot({ ...depot, via: [] });
    setStops(stops.map((s, j) => (j === i ? { ...s, ...to, via: [] } : j === i - 1 ? { ...s, via: [] } : s)));
  }

  function removeStop(stop) {
    const i = stops.indexOf(stop);
    if (i === 0 && depot) setDepot({ ...depot, via: [] });
    setStops(stops.map((s, j) => (j === i - 1 ? { ...s, via: [] } : s)).filter((s) => s !== stop));
  }

  function swap(i, j) {
    const first = Math.min(i, j);
    const list = stops.map((s, k) => (k >= first - 1 && k <= first + 1 ? { ...s, via: [] } : s));
    [list[i], list[j]] = [list[j], list[i]];
    if (first === 0 && depot) setDepot({ ...depot, via: [] });
    setStops(list);
  }

  const dirty = branch !== (firstBranch ?? null) || JSON.stringify({ name, color, depot, stops }) !== JSON.stringify(initial);
  const [leaving, setLeaving] = useState(false);
  const cancel = () => (route && dirty ? setLeaving(true) : onCancel());

  async function save() {
    if (!name.trim()) return setError('Give the route a name.');
    if ([depot, ...stops].some((p) => !p.name.trim())) return setError('Every stop needs a name.');
    if (onApply) return onApply([depot, ...stops].map(strip));
    setError(''); setBusy(true);
    try {
      const body = { name, color, ...(branch !== (route ? firstBranch ?? null : undefined) && { branch_id: branch }), depot: strip(depot), stops: stops.map(strip) };
      const saved = await api(route ? `/admin/routes/${route.id}` : '/admin/routes', { method: route ? 'PUT' : 'POST', body });
      await onDone(route ? route.id : saved.id);
    } catch (e) { setError(e.message); setBusy(false); }
  }

  return (
    <>
      {createPortal(<>
        <h3>{onApply ? 'Change this trip only' : route ? 'Edit route' : 'New route'}</h3>
        {onApply ? <p className="muted small">The saved route “{route.name}” stays as it is.</p> : <>
        <label>Route name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} name="route-name" autoComplete="off" /></label>
        <BranchSelect value={branch} onChange={setBranch} />
        <div className="swatches">
          {COLORS.map((c) => <button type="button" key={c} aria-label={`Colour ${c}`} className={c === color ? 'on' : ''} style={{ background: c }} onClick={() => setColor(c)} />)}
        </div>
        </>}
        {step && (
          <form className="summary" onSubmit={confirmPoint}>
            <strong>{step === 'depot' ? 'Depot' : `Stop ${stops.length + 2}, in travel order`}</strong>
            {step === 'depot' && depots.length > 0 && (
              <select value="" onChange={(e) => { const d = depots.find((x) => x.id === Number(e.target.value)); if (d) { setDepot(toPoint({ name: d.name, lat: d.lat, lng: d.lng })); setPick(null); setLabel(''); } }}>
                <option value="">Use a saved depot…</option>
                {depots.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            )}
            <input placeholder="Name" value={label} maxLength={80} name="place-name" autoComplete="off" onChange={(e) => setLabel(e.target.value)} />
            <span className="muted small">{pick ? `📍 ${pick.lat.toFixed(5)}, ${pick.lng.toFixed(5)}` : 'Search on the map, or click it, to set the location.'}</span>
            <button>{step === 'stop' ? 'Add stop' : 'Set location'}</button>
          </form>
        )}

        {points.length > 0 && (
          <ol className="path">
            {points.map((p) => (p === uni
              ? <li key="uni"><span>{p.name} 🏁</span></li>
              : (
                <li key={p.key}>
                  <div className="path-row">
                    <input aria-label="Stop name" value={p.name} maxLength={80} onChange={(e) => change(p, { name: e.target.value })} />
                    {p !== depot && <button type="button" className="ghost small" aria-label="Move up" disabled={stops.indexOf(p) === 0} onClick={() => swap(stops.indexOf(p), stops.indexOf(p) - 1)}>↑</button>}
                    {p !== depot && <button type="button" className="ghost small" aria-label="Move down" disabled={stops.indexOf(p) === stops.length - 1} onClick={() => swap(stops.indexOf(p), stops.indexOf(p) + 1)}>↓</button>}
                    <button type="button" className="ghost small" aria-label={`Remove ${p.name}`} onClick={() => (p === depot ? setDepot(null) : removeStop(p))}>✕</button>
                  </div>
                  {p === depot && <span className="muted small">Depot</span>}
                  <OffRoad at={beside[points.indexOf(p)]} onMove={(to) => change(p, to)} />
                </li>
              )))}
          </ol>
        )}
        {!!depot && <span className="muted small">Drag a pin to move a stop. Drag the line to use another road.</span>}
        {!onApply && stops.length > 0 && <div className="row wrap">
          <button type="button" className="ghost small" disabled={sides === 'busy'} onClick={() => (twoSides ? setStops(stops.map((s) => ({ ...s, back: null }))) : otherSide())}>{twoSides ? 'Same place both ways' : sides === 'busy' ? 'Looking…' : 'Other side of the road for the way back'}</button>
          <span className="muted small">{twoSides ? 'The pins with ↩ are for the way back. Drag them to correct.' : sides === 'same' ? 'Both ways use the same side here.' : 'For a divided road.'}</span>
        </div>}
        {error && <div className="error">{error}</div>}
        {!depot && <span className="muted small">Set the depot first.</span>}
        <button className="big" disabled={busy || !uni || !depot || (!!route && !dirty)} onClick={save}>{busy ? (route ? 'Saving…' : 'Creating…') : onApply ? 'Use for this trip' : route ? 'Save changes' : 'Create route'}</button>
        <button type="button" className="ghost" onClick={cancel}>Cancel</button>
        {route && !onApply && <button type="button" className="danger" disabled={busy} onClick={onDelete}>Delete route</button>}
        <ConfirmModal open={leaving} title="Leave without saving?" message="Your changes to this route will be lost." confirmText="Leave" cancelText="Keep editing" onCancel={() => setLeaving(false)} onConfirm={onCancel} />
      </>, panel)}

          {route && <ShowRoute points={points} />}
          <ClickPicker onPick={(p) => step && setPick(p)} />
          <PlaceSearch onPick={({ lat, lng, name: found }) => {
            if (!step) return;
            setPick({ lat, lng });
            if (found) setLabel(found.slice(0, 80)); // editable before adding
          }} />
          {road.key === key && road.path && <RouteBubble path={road.path} stops={points.length} />}
          <EditablePath points={points} path={road.key === key ? road.path : null} color={color} onVia={setVia} />
          {points.map((p, i) => (p === uni
            ? (
              <CircleMarker key="uni" center={at(p)} radius={9} pathOptions={{ color: '#fff', weight: 2, fillColor: '#5666b0', fillOpacity: 1 }}>
                <Tooltip permanent direction="top">{p.name}</Tooltip>
              </CircleMarker>
            )
            : (
              <Marker key={p.key} position={at(p)} draggable icon={pin(p === depot ? 'D' : i + 1, p === depot ? 'depot' : 'stop', p === depot ? null : color)}
                eventHandlers={{ dragend: (e) => { const to = e.target.getLatLng(); move(p, { lat: to.lat, lng: to.lng }); } }}>
                <Tooltip permanent direction="top" offset={[0, -14]}>{p.name}</Tooltip>
              </Marker>
            )))}
          {stops.map((s) => s.back && (
            <Marker key={`back-${s.key}`} position={s.back} draggable icon={pin('↩', 'stop back', color)} eventHandlers={{ dragend: (e) => { const to = e.target.getLatLng(); change(s, { back: [to.lat, to.lng] }); } }}>
              <Tooltip direction="top" offset={[0, -14]}>{s.name}, way back</Tooltip>
            </Marker>
          ))}
          {pick && <CircleMarker center={at(pick)} radius={10} pathOptions={{ color: '#ef4444', fillColor: '#ef4444', fillOpacity: 0.4 }} />}
    </>
  );
}
