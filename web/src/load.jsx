// What a vehicle carries: the words for it, the seat plan, and choosing a seat.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import Modal from './Modal.jsx';

export const CATEGORY = { passenger: ['plan', 'Passenger'], parcel: ['full', 'Parcel'], mixed: ['done', 'Mixed'] };
export const TRIP_TYPE = {
  passenger: ['Passenger trip', 'Seats and riders'], parcel: ['Parcel delivery', 'A list of parcels, with a weight limit'],
  mixed: ['Mixed', 'Riders and parcels together'], charter: ['Charter or rental', 'The whole vehicle, no seats counted'],
};
export const DRIVER_TYPE = { permanent: 'Permanent', contract: 'Contract', temporary: 'Temporary' };
export const NEEDS = {
  seats: ['Riders book a seat', 'Without this, free seats are only counted'],
  cod: ['Cash on delivery', 'The driver may take money from the receiver'],
};
export const taka = (n) => `৳${Number(n).toLocaleString('en-IN')}`;
export const kilo = (n) => `${Math.round(n * 10) / 10} kg`;
export const capacityOf = (t) => [t.seats && `${t.seats} seats`, t.loadKg && (t.loadKg >= 1000 && t.loadKg % 100 === 0 ? `${t.loadKg / 1000} ton` : `${t.loadKg} kg`)].filter(Boolean).join(' + ');
/** May a vehicle of this type (or of none) make this kind of trip? The server has the same rule. */
export const suits = (type, t) => type === 'charter' || (t ? t.category === 'mixed' || t.category === type : type === 'passenger');

/** One line about a running trip: free seats, and the weight on board. */
export function LoadLine({ trip }) {
  const { seats, load } = trip;
  if (!seats && !load && trip.type !== 'charter') return null;
  return (
    <div className="small load-line">
      {trip.type === 'charter' && !seats && <span>Hired as a whole</span>}
      {seats && <span>Seats free <strong>{seats.free}</strong> of {seats.offered}</span>}
      {load && <span>Parcels <strong>{load.delivered}</strong> of {load.parcels} delivered · {kilo(load.kg)} of {kilo(load.limit)}</span>}
    </div>
  );
}

const WORDS = { front: 'Front', count: (n) => `${n} seats`, seat: 'Seat', free: 'Free', reserved: 'Reserved', boarded: 'Boarded', out: 'Out of service', taken: 'Taken', nobody: 'Passenger' };
/** The seats as they are in the vehicle. `can(seat)`: may it be pressed? `words`: in the language of who looks at it. */
export function SeatPlan({ seats, chosen, onPick, can = () => true, legend = ['boarded', 'reserved', 'free', 'out'], words = WORDS }) {
  const backRow = seats.find((s) => s.seat.endsWith('E'))?.seat.slice(0, -1);
  return (
    <div className="seat-plan">
      <div className="front"><span>{words.front}</span><span>{words.count(seats.length)}</span></div>
      <div className="seats">
        {seats.map((s) => {
          const row = s.seat.slice(0, -1), n = 'ABCDE'.indexOf(s.seat.at(-1)) + 1, name = s.booking && (s.booking.name || words.nobody);
          return (
            <button key={s.seat} type="button" className={`seat ${s.state}${chosen === s.seat ? ' on' : ''}`} style={{ gridRow: Number(row), gridColumn: row !== backRow && n > 2 ? n + 1 : n }}
              aria-pressed={chosen === s.seat} aria-label={`${words.seat} ${s.seat}, ${words[s.state]}${name ? `, ${name}` : ''}`} title={name} disabled={!can(s)} onClick={() => onPick(s)}>{s.seat}</button>
          );
        })}
      </div>
      <div className="legend">{legend.map((k) => <span key={k}><i className={`seat ${k}`} />{words[k]}</span>)}</div>
    </div>
  );
}

/**
 * The seat map of a trip from the server; loaded again when `rev` says that something on board changed, unless we have that one already.
 * `send`: how to ask the server, for a driver without an account.
 * `change(guess, path, method, body)`: shows `guess(map)` at once, then sends it. Changes go one after the other, and each answer is the whole map.
 */
export function useSeats(tripId, rev, tell = (e) => e.message, send = (path, options) => api(`/trips/${tripId}/${path}`, options)) {
  const [map, setMap] = useState(null);
  const [error, setError] = useState('');
  const sure = useRef(null), newest = useRef(rev), open = useRef(0), queue = useRef(Promise.resolve()), words = useRef(tell), ask = useRef();
  ask.current = send;
  const take = useCallback((m) => { sure.current = m; if (!open.current) setMap(m); }, []);
  const load = useCallback(() => (tripId ? ask.current('seats').then((m) => { take(m); setError(''); }) : Promise.resolve()).catch((e) => setError(words.current(e))), [tripId, take]);
  useEffect(() => {
    newest.current = rev;
    if (!open.current && (rev == null || sure.current?.rev !== rev)) load();
  }, [load, rev]);
  const change = useCallback((guess, path, method, body) => {
    open.current++;
    setError('');
    setMap((m) => (m && guess ? guess(m) : m));
    queue.current = queue.current.then(async () => {
      let failed = null;
      try { sure.current = await ask.current(path, { method, body }); } catch (e) { failed = e; }
      open.current--;
      if (!open.current) setMap(sure.current);
      if (failed || (!open.current && newest.current > sure.current.rev)) await load(); // somebody else changed something meanwhile
      if (failed) setError(words.current(failed));
    });
    return queue.current;
  }, [tripId, load]);
  return { map, error, load, setError, change };
}

/** For a rider: their seat on this trip, or a button to book one. Not asked again for every booking of others: `trip` already has the count. */
export function MySeat({ trip, stops, stopId }) {
  const { map, error, load, setError } = useSeats(trip.seats?.booking ? trip.id : null, 0);
  const [open, setOpen] = useState(false);
  const [seat, setSeat] = useState(null);
  const [stop, setStop] = useState('');
  const [busy, setBusy] = useState(false);
  if (!trip.seats?.booking || !map) return null;
  const mine = map.mine;
  const start = () => { setSeat(null); setStop(stops.some((s) => s.id === stopId) ? String(stopId) : ''); setError(''); setOpen(true); load(); };
  const act = async (options) => {
    setBusy(true);
    try { await api(`/trips/${trip.id}/seat`, options); await load(); setOpen(false); } catch (e) { await load(); setError(e.message); }
    setBusy(false);
  };
  return (
    <div className="my-seat">
      {mine ? <span>Your seat <strong>{mine.seat}</strong>{mine.state === 'boarded' && ' · on board'}</span> : <button type="button" disabled={!trip.seats.free} onClick={start}>{trip.seats.free ? 'Book a seat' : 'No seat free'}</button>}
      {mine?.state === 'reserved' && <button type="button" className="ghost small" disabled={busy} onClick={() => { if (confirm(`Give back seat ${mine.seat}?`)) act({ method: 'DELETE' }); }}>Cancel booking</button>}
      {!open && error && <span className="small changed">{error}</span>}
      {open && (
        <Modal title="Choose a seat" onClose={() => setOpen(false)}>
          <form className="builder" onSubmit={(e) => { e.preventDefault(); act({ method: 'POST', body: { ...(seat && { seat }), ...(stop && { stop_id: Number(stop) }) } }); }}>
            <SeatPlan seats={map.seats.map((s) => (['boarded', 'reserved'].includes(s.state) ? { ...s, state: 'taken' } : s))} chosen={seat} onPick={(s) => setSeat(seat === s.seat ? null : s.seat)} can={(s) => s.state === 'free'} legend={['taken', 'free', 'out']} />
            <label>Where do you get on?<select value={stop} onChange={(e) => setStop(e.target.value)}><option value="">Not chosen</option>{stops.slice(0, -1).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            {error && <div className="error" role="alert">{error}</div>}
            <div className="row end"><button type="button" className="ghost" onClick={() => setOpen(false)}>Close</button><button disabled={busy}>{busy ? 'Booking…' : seat ? `Book seat ${seat}` : 'Book any free seat'}</button></div>
          </form>
        </Modal>
      )}
    </div>
  );
}
