// Who sits where on a running trip, for the office.
import { useState } from 'react';
import { api, fmtTime } from './api.js';
import { useLiveBuses } from './useLiveBuses.jsx';
import { usePlace } from './place.jsx';
import { SeatPlan, useSeats } from './load.jsx';

export default function SeatMap({ tripId, go }) {
  const { list, lineOf, waiting } = useLiveBuses();
  const place = usePlace();
  const bus = list.find((b) => b.trip?.id === tripId);
  const { map, error, load, setError } = useSeats(tripId, bus?.trip.rev);
  const [chosen, setChosen] = useState(null);
  const [moving, setMoving] = useState(null); // the booking that gets the next seat that is pressed
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const seat = map?.seats.find((s) => s.seat === chosen), who = seat?.booking;
  const next = bus?.etas?.[0], atNext = next ? waiting[next.stopId] ?? 0 : 0;

  const act = async (path, method, body) => {
    setBusy(true); setError('');
    try { await api(path, { method, body }); await load(); } catch (e) { await load(); setError(e.message); }
    setBusy(false);
  };
  const change = (b, body) => act(`/trips/${tripId}/seats/${b.id}`, 'PATCH', body);
  const pick = async (s) => {
    if (moving && s.seat !== moving.seat) { await change(moving, { seat: s.seat }); setMoving(null); }
    setChosen(s.seat); setName('');
  };
  const service = (off) => act(`/admin/buses/${bus.busId}/seats-out`, 'PUT', { seats: map.seats.filter((s) => (s.seat === chosen ? off : s.state === 'out' && !s.spare)).map((s) => s.seat) });
  const aboard = map && map.boarded + Math.max(map.walkOn, map.phones);

  return (
    <div className="page wide-page">
      <header className="head"><div><h1>Seat map</h1><p>{bus ? `${bus.name} · ${lineOf(bus)?.name ?? bus.trip.title ?? 'No fixed route'} · ${bus.trip.driverName}` : 'This trip is over or belongs to another branch.'}</p></div><button className="ghost" onClick={() => go('trips')}>All trips</button></header>
      {error && <div className="error" role="alert">{error}</div>}
      {map && (
        <div className="seat-page">
          <section className="box"><SeatPlan seats={map.seats} chosen={moving?.seat ?? chosen} onPick={pick} can={(s) => !busy && (!moving || s.state === 'free' || s.seat === moving.seat)} /></section>
          <div className="seat-side">
            <section className="box">
              <span className="muted">On board</span>
              <p className="big-count"><strong>{aboard}</strong> of {map.offered} offered</p>
              <progress value={Math.min(aboard, map.offered)} max={Math.max(1, map.offered)} />
              <p className="muted small">Booked and not here yet {map.reserved} · Without a booking {Math.max(map.walkOn, map.phones)} · Free {map.free}{!map.booking && ' · Riders do not book on this type'}</p>
            </section>
            <section className="box">
              {moving ? <><h2>Move {moving.name || 'the passenger'}</h2><p className="muted">Press a free seat.</p><button className="ghost" onClick={() => setMoving(null)}>Do not move</button></>
                : !seat ? <p className="muted">Press a seat to see who has it.</p>
                  : <>
                    <h2>Seat {seat.seat}</h2>
                    {who && <>
                      <strong>{who.name || 'Passenger without a booking'}</strong>
                      <p className="muted small">{[who.memberId, who.stop && `gets on at ${who.stop}`, who.state === 'boarded' ? `boarded ${fmtTime(who.boardedAt)}` : `booked ${fmtTime(who.at)}`].filter(Boolean).join(' · ')}</p>
                      {map.active && <div className="row wrap">
                        {who.state === 'reserved' && <button disabled={busy} onClick={() => change(who, { state: 'boarded' })}>On board</button>}
                        <button className="ghost" disabled={busy} onClick={() => setMoving(who)}>Move seat</button>
                        {who.name ? <button className="danger" disabled={busy} onClick={() => change(who, { state: 'absent' })}>Mark absent</button>
                          : <button className="ghost" disabled={busy} onClick={() => act(`/trips/${tripId}/seats/${seat.seat}`, 'PUT', { taken: false })}>Got off</button>}
                      </div>}
                    </>}
                    {seat.state === 'free' && map.active && (
                      <form className="row wrap" onSubmit={(e) => { e.preventDefault(); act(`/trips/${tripId}/seats`, 'POST', { seat: seat.seat, name }); }}>
                        <input aria-label="Name of the guest" placeholder="Name of a guest" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} /><button disabled={busy}>Give this seat</button>
                      </form>
                    )}
                    {seat.state === 'out' && <p className="muted">{seat.spare ? `This trip offers ${map.offered} seats, and this is not one of them.` : 'Out of service on every trip of this vehicle.'}</p>}
                    {place.can('buses') && bus && ['free', 'out'].includes(seat.state) && !seat.spare && <button className="ghost" disabled={busy} onClick={() => service(seat.state === 'free')}>{seat.state === 'free' ? 'Take out of service' : 'Works again'}</button>}
                  </>}
            </section>
            {next && <section className="box"><h2>Next stop: {next.name}</h2><p className="muted">{atNext ? `${atNext} waiting there, ${map.free} seats free. ${atNext <= map.free ? 'All can get on.' : `${atNext - map.free} will not find a seat.`}` : 'Nobody has said that they wait there.'}</p></section>}
            {map.absent?.length > 0 && <section className="box"><h2>Absent</h2>{map.absent.map((b) => <div className="need" key={b.id}><div><strong>{b.name}</strong><span>had seat {b.seat}</span></div>{map.active && <button className="ghost" disabled={busy} onClick={() => change(b, { state: 'boarded' })}>Came after all</button>}</div>)}</section>}
          </div>
        </div>
      )}
    </div>
  );
}
