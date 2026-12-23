// For the driver of a trip with riders: the next stop, who gets on there, and how many are on board.
import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { useLiveBuses } from './useLiveBuses.jsx';
import { useSeats } from './load.jsx';
import { numberIn } from './guestWords.js';
import { troubleOf, say } from './driverWords.js';

/** The booked riders of each stop, in the order of the trip. Names of stops that the trip does not have (any more) come last. */
export function byStop(bookings, stops) {
  const names = [...new Set([...stops.map((s) => s.name), ...bookings.map((b) => b.stop ?? '')])];
  return names.map((name) => ({ name, people: bookings.filter((b) => (b.stop ?? '') === name) })).filter((g) => g.people.length);
}

export default function DriverPassengers({ bus, stops, t, lang, onSpace }) {
  const { waiting } = useLiveBuses(), { trip } = bus;
  const { map, error, load, setError } = useSeats(trip.seats ? trip.id : null, trip.rev);
  const [busy, setBusy] = useState(false);
  const n = (x) => numberIn(lang, x);
  const ahead = bus.etas ?? [], [next, ...later] = ahead;
  const total = ahead.reduce((sum, e) => sum + (waiting[e.stopId] ?? 0), 0);

  // A short buzz when someone new starts waiting further on.
  const before = useRef(total);
  useEffect(() => { if (total > before.current) navigator.vibrate?.(400); before.current = total; }, [total]);

  const act = async (path, method, body) => {
    setBusy(true); setError('');
    try { await api(`/trips/${trip.id}/${path}`, { method, body }); await load(); } catch (e) { await load(); setError(troubleOf(e)); }
    setBusy(false);
  };
  const mark = (b, state) => act(`seats/${b.id}`, 'PATCH', { state });
  const count = (x) => act('walk-on', 'POST', { count: x });
  const booked = (map?.seats ?? []).filter((s) => s.booking).map((s) => s.booking), open = booked.filter((b) => b.state === 'reserved'), on = booked.filter((b) => b.state === 'boarded');
  const here = next ? open.filter((b) => b.stop === next.name).length : 0;
  const person = (b, buttons) => <li key={b.id}><b className="dr-seat">{b.seat}</b><span><strong>{b.name}</strong>{b.memberId && <small>{b.memberId}</small>}</span>{buttons}</li>;

  return (
    <>
      {next && <section className="dr-card dr-next">
        <span className="dr-label">{next === ahead.at(-1) ? t.last : t.next}</span>
        <h2>{next.name}</h2>
        <p>🙋 <strong>{waiting[next.stopId] ? `${n(waiting[next.stopId])} ${t.waitingHere}` : t.nobody}</strong>{here > 0 && <> · 🎫 <strong>{n(here)} {t.toBoard}</strong></>}</p>
        {later.some((e) => waiting[e.stopId]) && <p className="dr-later">{t.later}: {later.filter((e) => waiting[e.stopId]).slice(0, 3).map((e) => `${e.name} 🙋 ${n(waiting[e.stopId])}`).join(' · ')}</p>}
      </section>}

      {map && <section className="dr-card">
        <div className="dr-count">
          <button className="dr-round" disabled={busy || !map.walkOn} aria-label={t.less} onClick={() => count(map.walkOn - 1)}>−</button>
          <div><span>{t.aboard}</span><strong>{n(map.boarded + map.walkOn)}</strong><span>{t.free} {n(map.free)}</span></div>
          <button className="dr-round" disabled={busy} aria-label={t.more} onClick={() => count(map.walkOn + 1)}>+</button>
        </div>
        <p className="go-hint">{t.counterHint}</p>
      </section>}
      {!trip.seats && <section className="dr-card" role="group" aria-label={t.space}>
        <span className="dr-label">{t.space}</span>
        <div className="go-tells">{[['empty', '⚪'], ['seats', '🟢'], ['full', '🔴']].map(([k, icon]) => <button key={k} className="go-tell" aria-pressed={bus.status === k} onClick={() => onSpace(bus.status === k ? null : k)}><span aria-hidden="true">{icon}</span>{t[k]}</button>)}</div>
      </section>}
      {error && <p className="go-error" role="alert">{say(t, lang, error)}</p>}

      {map?.booking && <section className="dr-card">
        {!open.length && <p className="go-hint">{t.noBookings}</p>}
        {byStop(open, stops).map((g) => (
          <div key={g.name} className={g.name === next?.name ? 'dr-stop now' : 'dr-stop'}>
            <h3>📍 {g.name || t.noStop} <span>{n(g.people.length)}</span></h3>
            <ul className="dr-people">{g.people.map((b) => person(b, <><button className="dr-yes" disabled={busy} onClick={() => mark(b, 'boarded')}>✓ {t.gotOn}</button><button className="dr-no" disabled={busy} onClick={() => mark(b, 'absent')}>{t.absent}</button></>))}</ul>
          </div>
        ))}
        {on.length > 0 && <details><summary>✓ {t.gotOn} ({n(on.length)})</summary><ul className="dr-people">{on.map((b) => person(b, <button className="dr-no" disabled={busy} onClick={() => mark(b, 'reserved')}>{t.undo}</button>))}</ul></details>}
        {map.absent?.length > 0 && <details><summary>✕ {t.absent} ({n(map.absent.length)})</summary><ul className="dr-people">{map.absent.map((b) => person(b, <button className="dr-no" disabled={busy} onClick={() => mark(b, 'boarded')}>{t.came}</button>))}</ul></details>}
      </section>}
    </>
  );
}
