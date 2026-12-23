// Changes to a trip on the road: another vehicle or driver, and riders or parcels that go on with another trip.
import { useEffect, useState } from 'react';
import { api } from './api.js';
import { useLiveBuses } from './useLiveBuses.jsx';
import { useGet } from './useGet.js';
import Modal from './Modal.jsx';
import { kilo } from './load.jsx';

/** The reasons for and against, in the words of the server. */
export function Checks({ checks, fine }) {
  if (!checks.length) return fine ? <p className="check-line ok">✓ {fine}</p> : null;
  return <ul className="checks">{checks.map((c) => <li key={c.text}><span className={`pill ${c.level === 'stop' ? 'bad' : 'wait'}`}>{c.level === 'stop' ? 'Not possible' : 'Warning'}</span> {c.text}</li>)}</ul>;
}
/** One line of a list to choose from: greyed out with the reason when the rules forbid it. The name is not said twice. */
export function choice(x, name) {
  const [who] = name.split(' · '), why = x?.why[0], short = who && why?.startsWith(`${who} `) ? why.slice(who.length + 1) : why;
  return { disabled: x?.level === 'stop', text: `${x?.level === 'warn' ? '⚠ ' : ''}${name}${why ? ` (${short}${x.why.length > 1 ? `, and ${x.why.length - 1} more` : ''})` : ''}` };
}

export function ChangeTrip({ bus: b, drivers, onClose }) {
  const { list } = useLiveBuses();
  const [f, setF] = useState({ bus: '', driver: '', reason: '', notice: true });
  const [fit, setFit] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  useEffect(() => { api('/admin/trips/check', { method: 'POST', body: { route_id: b.routeId, type: b.trip.type } }).then(setFit).catch((e) => setError(e.message)); }, [b.routeId, b.trip.type]);
  const judged = (kind, id) => fit?.[kind].find((x) => x.id === Number(id));
  const chosen = [judged('buses', f.bus), judged('drivers', f.driver)].flatMap((x) => (x?.why ?? []).map((text) => ({ level: x.level, text })));
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await api(`/admin/trips/${b.trip.id}`, { method: 'PATCH', body: { ...(f.bus && { bus_id: Number(f.bus) }), ...(f.driver && { driver_id: Number(f.driver) }), reason: f.reason, notice: !!f.bus && f.notice } });
      onClose();
    } catch (e2) { setError(e2.message); setBusy(false); }
  }
  const option = (kind, x, name) => { const c = choice(judged(kind, x), name); return <option key={x} value={x} disabled={c.disabled}>{c.text}</option>; };
  return (
    <Modal title={`Change the trip of ${b.name}`} onClose={onClose}>
      <form className="builder" onSubmit={submit}>
        <p className="muted">The trip goes on: riders keep their booking, parcels stay on it, and the stops it has passed still count.</p>
        <label>Vehicle<select value={f.bus} onChange={set('bus')} disabled={!fit}><option value="">Keep {b.name}</option>{list.filter((x) => x.busId !== b.busId && judged('buses', x.busId)).map((x) => option('buses', x.busId, `${x.name} · ${x.plate}`))}</select></label>
        <label>Driver<select value={f.driver} onChange={set('driver')} disabled={!fit}><option value="">Keep {b.trip.driverName}</option>{drivers.filter((d) => d.id !== b.driverId && judged('drivers', d.id)).map((d) => option('drivers', d.id, d.name))}</select></label>
        <Checks checks={chosen} />
        <label>Reason (optional)<input value={f.reason} onChange={set('reason')} maxLength={200} placeholder="Engine trouble" /></label>
        {f.bus && b.routeId != null && !['parcel', 'charter'].includes(b.trip.type) && <label className="check"><input type="checkbox" checked={f.notice} onChange={(e) => setF({ ...f, notice: e.target.checked })} />Tell the riders with a notice</label>}
        {error && <div className="error" role="alert">{error}</div>}
        <div className="row end"><button type="button" className="ghost" onClick={onClose}>Cancel</button><button disabled={busy || (!f.bus && !f.driver)}>{busy ? 'Changing…' : 'Change the trip'}</button></div>
      </form>
    </Modal>
  );
}

const many = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;
export function MoveTrip({ tripId, name, onClose }) {
  const { list } = useLiveBuses();
  const { data: trip, error: failed } = useGet(`/admin/links/trip/${tripId}`);
  const [to, setTo] = useState('');
  const [off, setOff] = useState([]); // keys of those who stay
  const [done, setDone] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const of = (title) => trip?.groups.find((g) => g.title === title)?.items ?? [];
  const arrived = trip?.facts.some(([k, v]) => k === 'Ended' && v.endsWith('arrived'));
  const riders = arrived ? [] : of('Riders'), parcels = of('Parcels').filter((p) => !p.more.endsWith('delivered') || p.more.endsWith('not delivered'));
  const others = list.filter((b) => b.trip && b.trip.id !== tripId && (b.trip.seats || b.trip.load));
  const going = (l, key) => l.filter((x) => !off.includes(key(x))), seatKey = (x) => `s${x.booking}`, boxKey = (x) => `p${x.id}`;
  const people = going(riders, seatKey), boxes = going(parcels, boxKey);
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try { setDone(await api(`/admin/trips/${tripId}/move`, { method: 'POST', body: { to: Number(to), seats: people.map((x) => x.booking), parcels: boxes.map((x) => x.id) } })); } catch (e2) { setError(e2.message); }
    setBusy(false);
  }
  const box = (x, key) => <label className="check" key={key}><input type="checkbox" checked={!off.includes(key)} onChange={(e) => setOff(e.target.checked ? off.filter((k) => k !== key) : [...off, key])} /><span>{x.name}<small className="block muted">{x.more}</small></span></label>;
  return (
    <Modal title={`Move riders and parcels${name ? ` of ${name}` : ''}`} onClose={onClose}>
      {done ? (
        <div className="builder">
          <p role="status">{[done.seats && many(done.seats, 'rider'), done.parcels && many(done.parcels, 'parcel')].filter(Boolean).join(' and ') || 'Nothing was'} moved.</p>
          {done.left.length > 0 && <div className="summary"><strong>Not moved</strong><ul className="plain">{done.left.map((t) => <li key={t}>{t}</li>)}</ul></div>}
          <div className="row end"><button onClick={onClose}>Done</button></div>
        </div>
      ) : (
        <form className="builder" onSubmit={submit}>
          {trip && !riders.length && !parcels.length && <p className="muted">Nobody has a booking on this trip, and no parcel is on it.</p>}
          {(riders.length > 0 || parcels.length > 0) && <fieldset><legend>Who and what</legend><div className="pick-list">{riders.map((x) => box(x, seatKey(x)))}{parcels.map((x) => box(x, boxKey(x)))}</div></fieldset>}
          <fieldset><legend>To this trip</legend>
            {!others.length && <p className="muted">No other trip with seats or parcels is running. Start one first.</p>}
            {others.map((b) => <label key={b.trip.id} className={`option${to === String(b.trip.id) ? ' on' : ''}`}><input type="radio" name="to" value={b.trip.id} checked={to === String(b.trip.id)} onChange={(e) => setTo(e.target.value)} /><span><strong>{b.name}</strong><small>{[b.trip.driverName, b.trip.seats && `${b.trip.seats.free} seats free`, b.trip.load && `${kilo(b.trip.load.limit - b.trip.load.kg)} free`].filter(Boolean).join(' · ')}</small></span></label>)}
          </fieldset>
          {(error || failed) && <div className="error" role="alert">{error || failed}</div>}
          <div className="row end"><button type="button" className="ghost" onClick={onClose}>Cancel</button><button disabled={busy || !to || !(people.length + boxes.length)}>{busy ? 'Moving…' : `Move ${people.length + boxes.length}`}</button></div>
        </form>
      )}
    </Modal>
  );
}
