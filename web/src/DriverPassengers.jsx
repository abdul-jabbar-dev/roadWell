// For the driver of a trip with riders: the next stop, who gets on there, how many are on board, and which seats they have.
import { useEffect, useRef, useState } from 'react';
import { SeatPlan, useSeats } from './load.jsx';
import Modal from './Modal.jsx';
import { numberIn } from './guestWords.js';
import { troubleOf, say } from './driverWords.js';

/** The booked riders of each stop, in the order of the trip. Names of stops that the trip does not have (any more) come last. */
function byStop(bookings, stops) {
  const names = [...new Set([...stops.map((s) => s.name), ...bookings.map((b) => b.stop ?? '')])];
  return names.map((name) => ({ name, people: bookings.filter((b) => (b.stop ?? '') === name) })).filter((g) => g.people.length);
}

// What the page shows until the server has answered. The answer is the whole map, so a guess that was wrong is corrected at once.
/** On board by their own phones, whom the driver has not counted: they take a seat too. */
const byPhone = (m) => Math.max(0, (m.phones ?? 0) - m.walkOn - m.seats.filter((s) => s.state === 'boarded' && !s.booking?.name).length);
const counted = (m, more) => { const x = { ...m, ...more }, n = (state) => x.seats.filter((s) => s.state === state).length, boarded = n('boarded'), reserved = n('reserved'); return { ...x, boarded, reserved, free: Math.max(0, m.offered - boarded - reserved - x.walkOn - byPhone(x)) }; };
const seated = (seat, taken) => (m) => counted(m, { walkOn: taken && !m.free && m.walkOn ? m.walkOn - 1 : m.walkOn, seats: m.seats.map((s) => (s.seat !== seat ? s : taken ? { seat, state: 'boarded', booking: { id: null, seat, name: '', state: 'boarded' } } : { seat, state: 'free' })) });
const marked = (b, state) => (m) => {
  if (state !== 'absent' && m.seats.some((s) => s.seat === b.seat && s.booking && s.booking.id !== b.id)) return m; // the seat has gone to somebody: the server finds another one
  const now = { ...b, state }, absent = (m.absent ?? []).filter((x) => x.id !== b.id);
  return counted(m, { absent: state === 'absent' ? [...absent, now] : absent, seats: m.seats.map((s) => (s.seat !== b.seat ? s : state === 'absent' ? { seat: s.seat, state: 'free' } : { seat: s.seat, state, booking: now })) });
};

/** `ahead`: the stops still to come. `waiting`: riders at each stop. `send`: for a driver without an account, see useSeats. */
export default function DriverPassengers({ bus, ahead = bus.etas ?? [], stops, waiting, t, lang, onSpace, send }) {
  const { trip } = bus;
  const { map, error, change } = useSeats(trip.seats ? trip.id : null, trip.rev, troubleOf, send);
  const [asked, setAsked] = useState(null); // the seat of a booking that was tapped
  const n = (x) => numberIn(lang, x);
  const [next, ...later] = ahead;
  const total = ahead.reduce((sum, e) => sum + (waiting[e.stopId] ?? 0), 0);

  // A short buzz when someone new starts waiting further on.
  const before = useRef(total);
  useEffect(() => { if (total > before.current) navigator.vibrate?.(400); before.current = total; }, [total]);

  const sit = (seat, taken) => change(seated(seat, taken), `seats/${seat}`, 'PUT', { taken });
  const mark = (b, state) => { setAsked(null); change(marked(b, state), `seats/${b.id}`, 'PATCH', { state }); };
  const stand = (count) => change((m) => counted(m, { walkOn: count }), 'walk-on', 'POST', { count });
  const nameless = map?.seats.filter((s) => s.booking && !s.booking.name) ?? [], empty = map?.free ? map.seats.find((s) => s.state === 'free') : null;
  const more = () => (empty ? sit(empty.seat, true) : stand(map.walkOn + 1)), less = () => (map.walkOn ? stand(map.walkOn - 1) : sit(nameless.at(-1).seat, false));
  const tap = (s) => (s.booking?.name ? setAsked(s.booking) : sit(s.seat, s.state === 'free'));
  const words = { front: t.front, count: (x) => `${n(x)} ${t.seatsIn}`, seat: t.seat, free: t.seatFree, reserved: t.seatBooked, boarded: t.gotOn, out: t.seatOut, nobody: t.people };
  const booked = (map?.seats ?? []).filter((s) => s.booking?.name).map((s) => s.booking), open = booked.filter((b) => b.state === 'reserved'), on = booked.filter((b) => b.state === 'boarded');
  const here = next && map?.booking ? open.filter((b) => b.stop === next.name) : [], others = open.filter((b) => !here.includes(b));
  const person = (b, buttons) => <li key={b.id}><b className="dr-seat">{b.seat}</b><span><strong>{b.name}</strong>{b.memberId && <small>{b.memberId}</small>}</span>{buttons}</li>;

  const waits = (people) => <ul className="dr-people">{people.map((b) => person(b, <><button className="dr-yes" onClick={() => mark(b, 'boarded')}>✓ {t.gotOn}</button><button className="dr-no" onClick={() => mark(b, 'absent')}>{t.absent}</button></>))}</ul>;

  return (
    <>
      {next && <section className="dr-card dr-next">
        <span className="dr-label">{next === ahead.at(-1) ? t.last : t.next}</span>
        <h2>{next.name}</h2>
        <p>🙋 <strong>{waiting[next.stopId] ? `${n(waiting[next.stopId])} ${t.waitingHere}` : t.nobody}</strong>{here.length > 0 && <> · 🎫 <strong>{n(here.length)} {t.toBoard}</strong></>}</p>
        {here.length > 0 && waits(here)}
        {later.some((e) => waiting[e.stopId]) && <p className="dr-later">{t.later}: {later.filter((e) => waiting[e.stopId]).slice(0, 3).map((e) => `${e.name} 🙋 ${n(waiting[e.stopId])}`).join(' · ')}</p>}
      </section>}

      {map && <section className="dr-card">
        <div className="dr-count">
          <button className="dr-round" disabled={!map.walkOn && !nameless.length} aria-label={t.less} onClick={less}>−</button>
          <div><span>{t.aboard}</span><strong>{n(map.boarded + map.walkOn)}</strong><span>{t.free} {n(map.free)}{map.walkOn > 0 && ` · ${t.standing} ${n(map.walkOn)}`}</span>{byPhone(map) > 0 && <span>{t.byPhone(n(byPhone(map)))}</span>}</div>
          <button className="dr-round" aria-label={t.more} onClick={more}>+</button>
        </div>
        {error && <p className="go-error" role="alert">{say(t, lang, error)}</p>}
        <p className="go-hint">{t.counterHint}</p>
        <SeatPlan seats={map.seats} onPick={tap} can={(s) => s.state !== 'out' && (s.state !== 'free' || map.free > 0 || map.walkOn > 0)} words={words} legend={['free', 'boarded', ...(map.reserved ? ['reserved'] : []), ...(map.seats.some((s) => s.state === 'out') ? ['out'] : [])]} />
      </section>}
      {!trip.seats && <section className="dr-card" role="group" aria-label={t.space}>
        <span className="dr-label">{t.space}</span>
        <div className="go-tells">{[['empty', '⚪'], ['seats', '🟢'], ['full', '🔴']].map(([k, icon]) => <button key={k} className="go-tell" aria-pressed={bus.status === k} onClick={() => onSpace(bus.status === k ? null : k)}><span aria-hidden="true">{icon}</span>{t[k]}</button>)}</div>
      </section>}
      {!map && error && <p className="go-error" role="alert">{say(t, lang, error)}</p>}
      {asked && <Modal title={`${t.seat} ${asked.seat}`} focus={false} onClose={() => setAsked(null)}><div className="dr-steps"><h2>👤 {asked.name}</h2>{(asked.memberId || asked.stop) && <p>{[asked.memberId, asked.stop && `📍 ${asked.stop}`].filter(Boolean).join(' · ')}</p>}
        {asked.state === 'reserved' ? <><button className="go-button" onClick={() => mark(asked, 'boarded')}>✓ {t.gotOn}</button><button className="dr-no" onClick={() => mark(asked, 'absent')}>{t.absent}</button></> : <button className="dr-no" onClick={() => mark(asked, 'reserved')}>{t.undo}</button>}</div></Modal>}

      {map && (map.booking || booked.length > 0 || map.absent?.length > 0) && <section className="dr-card">
        {map.booking && !open.length && <p className="go-hint">{t.noBookings}</p>}
        {byStop(others, stops).map((g) => (
          <div key={g.name} className="dr-stop">
            <h3>📍 {g.name || t.noStop} <span>{n(g.people.length)}</span></h3>
            {waits(g.people)}
          </div>
        ))}
        {on.length > 0 && <details><summary>✓ {t.gotOn} ({n(on.length)})</summary><ul className="dr-people">{on.map((b) => person(b, <button className="dr-no" onClick={() => mark(b, 'reserved')}>{t.undo}</button>))}</ul></details>}
        {map.absent?.length > 0 && <details><summary>✕ {t.absent} ({n(map.absent.length)})</summary><ul className="dr-people">{map.absent.map((b) => person(b, <button className="dr-no" onClick={() => mark(b, 'boarded')}>{t.came}</button>))}</ul></details>}
      </section>}
    </>
  );
}
