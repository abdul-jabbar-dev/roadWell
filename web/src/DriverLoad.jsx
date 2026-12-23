// For the driver: people on board, and the parcels to hand over.
import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { useLiveBuses } from './useLiveBuses.jsx';
import { useSeats, kilo, taka } from './load.jsx';
import { HandOver } from './Parcels.jsx';

export function OnBoard({ trip }) {
  const { map, error, load, setError } = useSeats(trip.seats ? trip.id : null, trip.rev);
  const [busy, setBusy] = useState(false);
  if (!map) return null;
  const act = async (path, method, body) => {
    setBusy(true); setError('');
    try { await api(`/trips/${trip.id}/${path}`, { method, body }); await load(); } catch (e) { setError(e.message); }
    setBusy(false);
  };
  const count = (n) => act('walk-on', 'POST', { count: n });
  const booked = map.seats.filter((s) => s.booking?.state === 'reserved').map((s) => s.booking);
  return (
    <section className="summary on-board">
      <div className="counter"><span><strong>{map.boarded + map.walkOn}</strong> on board, {map.free} free<small>{map.walkOn} without a booking</small></span>
        <button className="ghost" disabled={busy || !map.walkOn} aria-label="One less on board" onClick={() => count(map.walkOn - 1)}>−</button><button disabled={busy} aria-label="One more on board" onClick={() => count(map.walkOn + 1)}>+</button></div>
      {booked.map((b) => <div className="need" key={b.id}><div><strong>{b.seat} {b.name}</strong><span>{[b.memberId, b.stop].filter(Boolean).join(' · ') || 'Booked'}</span></div>
        <button disabled={busy} onClick={() => act(`seats/${b.id}`, 'PATCH', { state: 'boarded' })}>On board</button><button className="ghost" disabled={busy} onClick={() => act(`seats/${b.id}`, 'PATCH', { state: 'absent' })}>Absent</button></div>)}
      {error && <div className="error" role="alert">{error}</div>}
    </section>
  );
}

/** Also after the trip: it ends by itself on arrival, and the parcels are handed over then. */
export function MyParcels({ tripId }) {
  const { cargo } = useLiveBuses();
  const [list, setList] = useState([]);
  const [error, setError] = useState('');
  const [giving, setGiving] = useState(null);
  const load = useCallback(() => api('/driver/parcels').then((p) => { setList(p); setError(''); }).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load, cargo, tripId]);
  const failed = async (p) => {
    const reason = prompt('Why could it not be delivered?')?.trim();
    if (!reason) return;
    try { await api(`/driver/parcels/${p.id}/failed`, { method: 'POST', body: { reason: reason.slice(0, 200) } }); await load(); } catch (e) { setError(e.message); }
  };
  if (!list.length) return error ? <div className="error">{error}</div> : null;
  const left = list.filter((p) => p.status !== 'delivered');
  return (
    <section className="summary my-parcels">
      <strong>{left.length ? `${left.length} of ${list.length} parcels to deliver` : 'All parcels are delivered'}</strong>
      {left.map((p) => (
        <div className="need" key={p.id}>
          <div><strong>#{p.id} {p.item}</strong><span>{p.dropoff} · {p.receiverName} · {kilo(p.weightKg)}{p.cod > 0 && ` · take ${taka(p.cod)}`}</span>
            <a href={`tel:${p.receiverPhone.replace(/[^\d+]/g, '')}`}>📞 {p.receiverPhone}</a>
            {p.locked && <span className="changed">Too many wrong codes. Call the office.</span>}{p.status === 'failed' && <span className="changed">Not delivered: {p.note}</span>}</div>
          <button disabled={p.locked} onClick={() => setGiving(p)}>Deliver</button>{p.status !== 'failed' && <button className="ghost" onClick={() => failed(p)}>Problem</button>}
        </div>
      ))}
      {error && <div className="error" role="alert">{error}</div>}
      {giving && <HandOver parcel={giving} onClose={() => { setGiving(null); load(); }} onDone={async () => { await load(); setGiving(null); }} />}
    </section>
  );
}
