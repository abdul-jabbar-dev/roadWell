// Changes to a trip on the road: another vehicle or driver, and riders or parcels that go on with another trip.
import { useEffect, useState } from 'react';
import { api } from './api.js';
import { useLiveBuses } from './useLiveBuses.jsx';
import { useGet } from './useGet.js';
import Modal from './Modal.jsx';
import { Check, Field, Foot, Form, Group, Option } from './Form.jsx';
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
  const [failed, setFailed] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const until = b.trip.arrival ?? b.trip.expectedEnd;
  useEffect(() => { api('/admin/trips/check', { method: 'POST', body: { route_id: b.routeId, direction: b.trip.direction, running: true, ...(until && { expected_end: Math.round(until) }), type: b.trip.type } }).then(setFit).catch((e) => setFailed(e.message)); }, [b.routeId, b.trip.type]); // eslint-disable-line
  const judged = (kind, id) => fit?.[kind].find((x) => x.id === Number(id));
  const chosen = [judged('buses', f.bus), judged('drivers', f.driver)].flatMap((x) => (x?.why ?? []).map((text) => ({ level: x.level, text })));
  async function save() {
    if (!f.bus && !f.driver) throw new Error('Choose another vehicle or another driver first.');
    await api(`/admin/trips/${b.trip.id}`, { method: 'PATCH', body: { ...(f.bus && { bus_id: Number(f.bus) }), ...(f.driver && { driver_id: Number(f.driver) }), reason: f.reason, notice: !!f.bus && f.notice } });
    onClose();
  }
  const option = (kind, x, name) => { const c = choice(judged(kind, x), name); return <option key={x} value={x} disabled={c.disabled}>{c.text}</option>; };
  return (
    <Modal title={`Change the trip of ${b.name}`} lead="The trip goes on: riders keep their seat, parcels stay on it, and passed stops still count." onClose={onClose}>
      <Form onSave={save} submit="Change the trip" saving="Changing…">
        <Field label="Vehicle"><select value={f.bus} onChange={set('bus')} disabled={!fit}><option value="">Keep {b.name}</option>{list.filter((x) => x.busId !== b.busId && judged('buses', x.busId)).map((x) => option('buses', x.busId, `${x.name} · ${x.plate}`))}</select></Field>
        <Field label="Driver"><select value={f.driver} onChange={set('driver')} disabled={!fit}><option value="">Keep {b.trip.driverName}</option>{drivers.filter((d) => d.id !== b.driverId && judged('drivers', d.id)).map((d) => option('drivers', d.id, d.name))}</select></Field>
        <Checks checks={chosen} />
        <Field label="Why?" optional><input value={f.reason} onChange={set('reason')} maxLength={200} placeholder="e.g. Engine trouble" /></Field>
        {f.bus && b.routeId != null && !['parcel', 'charter'].includes(b.trip.type) && <Check checked={f.notice} onChange={(e) => setF({ ...f, notice: e.target.checked })}>Tell the riders with a notice</Check>}
        {failed && <div className="error" role="alert">{failed}</div>}
      </Form>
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
  const of = (title) => trip?.groups.find((g) => g.title === title)?.items ?? [];
  const arrived = trip?.facts.some(([k, v]) => k === 'Ended' && v.endsWith('arrived'));
  const riders = arrived ? [] : of('Riders'), parcels = of('Parcels').filter((p) => !p.more.endsWith('delivered') || p.more.endsWith('not delivered'));
  const others = list.filter((b) => b.trip && b.trip.id !== tripId && (b.trip.seats || b.trip.load)), chosen = others.find((b) => String(b.trip.id) === to);
  const going = (l, key) => l.filter((x) => !off.includes(key(x))), seatKey = (x) => `s${x.booking}`, boxKey = (x) => `p${x.id}`;
  const people = going(riders, seatKey), boxes = going(parcels, boxKey), sum = [people.length && many(people.length, 'rider'), boxes.length && many(boxes.length, 'parcel')].filter(Boolean).join(' and ');
  async function save() {
    if (!sum) throw new Error('Choose at least one rider or parcel.');
    setDone(await api(`/admin/trips/${tripId}/move`, { method: 'POST', body: { to: Number(to), seats: people.map((x) => x.booking), parcels: boxes.map((x) => x.id) } }));
  }
  const box = (x, key) => <Check key={key} checked={!off.includes(key)} onChange={(e) => setOff(e.target.checked ? off.filter((k) => k !== key) : [...off, key])}>{x.name}<small className="block muted">{x.more}</small></Check>;
  const title = `Move riders and parcels${name ? ` of ${name}` : ''}`, close = <Foot error={failed}><button onClick={onClose}>Close</button></Foot>;
  if (done) {
    return (
      <Modal key="moved" title="Moved" onClose={onClose}>
        <p role="status">✓ {[done.seats && many(done.seats, 'rider'), done.parcels && many(done.parcels, 'parcel')].filter(Boolean).join(' and ') || 'Nothing was'} moved{chosen ? ` to ${chosen.name}` : ''}.</p>
        {done.left.length > 0 && <div className="summary"><strong>Not moved</strong><ul className="plain">{done.left.map((t) => <li key={t}>{t}</li>)}</ul></div>}
        {close}
      </Modal>
    );
  }
  if (!trip || !(riders.length + parcels.length) || !others.length) {
    return <Modal title={title} onClose={onClose}><p>{!trip ? (failed ? '' : 'Loading…') : !(riders.length + parcels.length) ? 'Nobody has a booking on this trip, and no parcel is on it.' : 'No other trip with seats or parcels is running. Start one first.'}</p>{close}</Modal>;
  }
  return (
    <Modal title={title} onClose={onClose}>
      <Form onSave={save} submit={sum ? `Move ${sum}` : 'Move'} saving="Moving…">
        <Group label="To which trip?">
          {others.map((b) => <Option key={b.trip.id} type="radio" name="to" title={b.name} value={b.trip.id} checked={to === String(b.trip.id)} required onChange={(e) => setTo(e.target.value)}>{[b.trip.driverName, b.trip.seats && `${b.trip.seats.free} seats free`, b.trip.load && `${kilo(b.trip.load.limit - b.trip.load.kg)} free`].filter(Boolean).join(' · ')}</Option>)}
        </Group>
        <Group label="Who and what goes along?"><div className="pick-list">{riders.map((x) => box(x, seatKey(x)))}{parcels.map((x) => box(x, boxKey(x)))}</div></Group>
      </Form>
    </Modal>
  );
}
