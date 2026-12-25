// Riders who said "I am waiting here": at which stop, or where on the road between two stops.
// The office and the drivers see how many beside that place, and who when they ask. A rider sees only their own place.
import { useEffect, useState } from 'react';
import { Marker, Popup, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { api, fmtEta, fmtTime } from './api.js';
import { timeAt } from './line.js';
import Modal from './Modal.jsx';
import { useLiveSteady } from './useLiveBuses.jsx';
import { waitPoint } from './near.js';

const icons = new Map();
const mark = (text, own) => icons.get(text + own) ?? icons.set(text + own, L.divIcon({ className: '', html: `<div class="wait-mark${own ? ' own' : ''}"><b>🙋 ${text}</b><i></i></div>`, iconSize: [0, 0] })).get(text + own);
export const waitingText = (n) => `${n} ${n === 1 ? 'person is' : 'people are'} waiting`;
const ago = (since) => { const m = Math.floor((Date.now() - since) / 60_000); return m < 1 ? 'just now' : `for ${m} min`; };

/** Those of several trips at one stop are shown as one. */
function together(spots) {
  const at = new Map();
  for (const s of spots) {
    const key = s.stopId == null ? `at ${s.id}` : `stop ${s.stopId}`, had = at.get(key);
    at.set(key, had ? { ...had, n: had.n + s.n, ids: [...had.ids, s.id] } : { ...s, key, ids: [s.id] });
  }
  return [...at.values()];
}

/** Who stands there. Asked for only while somebody looks. */
function People({ ids, n }) {
  const [list, setList] = useState(null), key = ids.join();
  useEffect(() => {
    let old = false;
    Promise.all(key.split(',').map((id) => api(`/waiting/people?spot=${id}`))).then((all) => { if (!old) setList(all.flat()); }).catch(() => { if (!old) setList([]); });
    return () => { old = true; };
  }, [key, n]);
  if (!list) return <p className="muted small">Loading…</p>;
  if (!list.length) return <p className="muted small">Nobody is waiting any more.</p>;
  return (
    <ul className="wait-people">{list.map((p, i) => (
      <li key={i}><span><strong>{p.priority && '★ '}{p.name}</strong><small>{[p.memberId, ago(p.since)].filter(Boolean).join(', ')}</small></span>{p.phone && <a href={`tel:${p.phone.replace(/[^\d+]/g, '')}`} aria-label={`Call ${p.name}`}>📞 {p.phone}</a>}</li>
    ))}</ul>
  );
}

/** On the map, beside the stop or on the point of the road. `lines`: those that are drawn. `trip`: of the driver who looks. */
export function WaitMarks({ lines, trip }) {
  const { spots } = useLiveSteady();
  const shown = spots.filter((s) => (trip != null ? s.tripId === trip || lines.some((l) => l.tripId === trip && l.stops.some((x) => x.id === s.stopId)) : lines.some((l) => l.tripId === s.tripId)));
  return together(shown).map((s) => {
    const line = lines.find((l) => l.tripId === s.tripId), stop = line?.stops.find((x) => x.id === s.stopId);
    return (
      <Marker key={`${s.key}-${s.n}`} position={[s.lat, s.lng]} zIndexOffset={2500} icon={mark(s.n, false)} title={waitingText(s.n)}>
        <Popup minWidth={250}><strong>{waitingText(s.n)}</strong><div className="muted small">{stop?.name ?? 'On the road, between two stops'}{line?.name && `, ${line.name}`}</div><People ids={s.ids} n={s.n} /></Popup>
      </Marker>
    );
  });
}

/** Beside the route of a trip in a list. A press shows where they stand and who they are. */
export function WaitingAt({ tripId, line }) {
  const { spots } = useLiveSteady(), [open, setOpen] = useState(false);
  const places = spots.filter((s) => s.tripId === tripId), n = places.reduce((sum, s) => sum + s.n, 0);
  if (!n && !open) return null;
  return (
    <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <button type="button" className="wait-chip" aria-label={waitingText(n)} onClick={() => setOpen(true)}>🙋 {n} waiting</button>
      {open && <Modal title={waitingText(n)} lead={line?.name} onClose={() => setOpen(false)}>
        {places.map((s) => <section key={s.id} className="wait-place"><h4>{line?.stops.find((x) => x.id === s.stopId)?.name ?? 'On the road, between two stops'}</h4><People ids={[s.id]} n={s.n} /></section>)}
        {!places.length && <p className="muted">Nobody is waiting any more.</p>}
      </Modal>}
    </span>
  );
}

/** The rider's own place: { mine: { stopId, tripId, spot }, busy, error, go(place or null) }, and `ride` { busId, tripId, busName } while the server knows them on a bus. */
export function useMyWaiting() {
  const { waiting, connected, ridden } = useLiveSteady(), [mine, setMine] = useState(null), [ride, setRide] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const waits = mine?.stopId != null || !!mine?.spot;
  // Asked at the start, and again when something changed while I wait: a bus has been there, or the trip is over.
  useEffect(() => { if (connected && (!mine || waits)) api('/waiting').then(setMine).catch(() => {}); }, [waiting, connected]); // eslint-disable-line
  useEffect(() => { if (connected) api('/here').then((h) => setRide(h.state === 'onboard' ? { busId: h.busId, tripId: h.tripId, busName: h.busName } : null)).catch(() => {}); }, [ridden, connected]);
  /** `why`: 'off', got off; 'wrong', this is not my bus. */
  async function leave(why) {
    setError(''); setBusy(true);
    try { await api('/here/missed', { method: 'POST', body: { why } }); setRide(null); } catch (e) { setError(e.message); }
    setBusy(false);
  }
  async function go(place) {
    setError(''); setBusy(true);
    const body = !place ? { stopId: null } : place.stopId != null ? { stopId: place.stopId, tripId: place.tripId } : { spot: { lat: place.lat, lng: place.lng }, tripId: place.tripId };
    try { const { tripId } = await api('/waiting', { method: 'POST', body }); setMine({ stopId: place?.stopId ?? null, tripId: tripId ?? null, spot: place && place.stopId == null ? body.spot : null }); } catch (e) { setError(e.message); }
    setBusy(false);
  }
  return { mine, waits, busy, error, go, ride, leave };
}
/** On a bus there is nothing to wait for: only this. */
export function Riding({ wait, bus }) {
  const next = bus?.online ? bus.etas?.[0] : null, last = bus?.etas?.at(-1);
  return (
    <section className="smart" aria-label="My bus">
      <div className="smart-head"><strong>🚌 You are on the bus</strong></div>
      <div>{wait.ride.busName ?? bus?.name}{next && <div className="muted small">Next: {next.name}{next.seconds != null && `, ${fmtEta(next.seconds)}`}</div>}{last && last !== next && <div className="muted small">At the end: {fmtTime(timeAt(bus, last))}</div>}</div>
      <div className="smart-row"><button className="ghost" disabled={wait.busy} onClick={() => wait.leave('off')}>I got off</button><button className="ghost small" disabled={wait.busy} onClick={() => wait.leave('wrong')}>Wrong bus</button></div>
      {wait.error && <div className="error">{wait.error}</div>}
    </section>
  );
}

/** On the rider's map: a press on the way of a running trip marks where to wait; near a stop it is that stop. */
export function MyWaiting({ lines, buses, wait }) {
  const [at, setAt] = useState(null), { mine } = wait;
  const map = useMapEvents({ click: (e) => {
    const reach = Math.min(300, Math.max(40, (25 * 156_543 * Math.cos((e.latlng.lat * Math.PI) / 180)) / 2 ** map.getZoom()));
    setAt(waitPoint({ lat: e.latlng.lat, lng: e.latlng.lng }, lines, buses, reach));
  } });
  const stop = mine?.stopId != null && lines.flatMap((l) => l.stops).find((s) => s.id === mine.stopId), own = mine?.spot ?? stop;
  return (
    <>
      {own && <Marker key={`${own.lat},${own.lng}`} position={[own.lat, own.lng]} zIndexOffset={1600} icon={mark('You', true)}><Popup><strong>You are waiting here</strong><div className="muted small">The driver sees this place.</div><button className="small" disabled={wait.busy} onClick={() => wait.go(null)}>I do not wait any more</button></Popup></Marker>}
      {at && <Popup key={`${at.lat},${at.lng}`} position={[at.lat, at.lng]} eventHandlers={{ remove: () => setAt(null) }}>
        <strong>{at.name ?? 'On the road, between two stops'}</strong><div className="muted small">{at.line}</div>
        <button className="small" disabled={wait.busy} onClick={() => { wait.go(at); setAt(null); }}>🙋 I am waiting here</button>
      </Popup>}
    </>
  );
}
