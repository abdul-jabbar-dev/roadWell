// What is allowed, and how strictly: for the whole organization, and for one route.
import { useState } from 'react';
import { api } from './api.js';
import { useGet } from './useGet.js';
import { usePlace } from './place.jsx';
import Modal from './Modal.jsx';
import { To } from './links.jsx';
import { TRIP_TYPE, capacityOf } from './load.jsx';

const RULE = {
  route: ['The route’s own list', 'A vehicle, driver or kind of trip that the route does not name.'],
  branch: ['Another branch', 'A vehicle or driver of another branch.'],
  vehicle_paper: ['Papers of the vehicle', 'A paper has ended, like fitness, tax token or insurance.'],
  driver_paper: ['Papers of the driver', 'A paper has ended, like the driving licence.'],
  service: ['Service of the vehicle', 'The next service is overdue.'],
  rest: ['Rest between two trips', 'The driver came back less than this long ago.', 'minutes'],
  hours: ['Hours on the road', 'The driver was on trips for this long within 24 hours.', 'hours'],
  parcel_branch: ['Parcels of another branch', 'A parcel goes on a trip of another branch.', null, ['off', 'stop']],
};
const WORD = { off: 'Allow', warn: 'Warn', stop: 'Stop' };

export function OrgRules() {
  const { data: rules, error, setError, reload } = useGet('/admin/rules');
  const save = async (k, r) => { try { await api('/admin/rules', { method: 'PUT', body: { [k]: r } }); await reload(); } catch (e) { setError(e.message); } };
  return (
    <section className="box">
      <h2>Rules for trips</h2>
      <p className="muted">They count for every start of a trip, also by a driver or a schedule. “Warn” lets it go and writes it down under Reports, Changes.</p>
      {error && <div className="error" role="alert">{error}</div>}
      {rules && Object.entries(RULE).map(([k, [title, text, unit, levels = ['off', 'warn', 'stop']]]) => (
        <div className="need" key={k}>
          <div><strong>{title}</strong><span>{text}</span></div>
          {unit && rules[k].level !== 'off' && <label className="inline"><input key={rules[k].value} type="number" min="1" max="1440" aria-label={`${title}, ${unit}`} defaultValue={rules[k].value} onBlur={(e) => { const value = Number(e.target.value); if (value !== rules[k].value) save(k, { value }); }} onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }} /> {unit}</label>}
          <div className="seg" role="group" aria-label={title}>{levels.map((l) => <button key={l} type="button" className={rules[k].level === l ? 'on' : ''} aria-pressed={rules[k].level === l} onClick={() => save(k, { level: l })}>{WORD[l]}</button>)}</div>
        </div>
      ))}
    </section>
  );
}

export function RouteRules({ route }) {
  const { can } = usePlace(), r = route.rules;
  const [edit, setEdit] = useState(false);
  const { data: types } = useGet('/admin/types'), { data: people } = useGet('/admin/users');
  const names = (ids, list) => (ids ? ids.map((id) => list?.find((x) => x.id === id)?.name).filter(Boolean).join(', ') : 'Any');
  return (
    <section className="box">
      <h2>Rules of this route</h2>
      <dl className="facts">
        <div><dt>Kinds of trip</dt><dd>{r.kinds ? r.kinds.map((k) => TRIP_TYPE[k][0]).join(', ') : 'Any'}</dd></div>
        <div><dt>Vehicles</dt><dd>{names(r.types, types)}</dd></div>
        <div><dt>Drivers</dt><dd>{names(r.drivers, people)}</dd></div>
        <div><dt>When a trip starts</dt><dd>{[r.auto_seats && 'Regular riders get a seat', r.auto_parcels && 'Its parcels get on'].filter(Boolean).join('. ') || 'Nothing gets on by itself'}</dd></div>
        <div><dt>Seats</dt><dd>{r.members_only ? 'Only regular riders book' : 'Every rider may book'}</dd></div>
      </dl>
      {can('routes') && <button className="ghost" onClick={() => setEdit(true)}>Change the rules</button>}
      {edit && types && people && <RouteRulesForm route={route} types={types} drivers={people.filter((u) => u.role === 'driver')} onClose={() => setEdit(false)} />}
    </section>
  );
}

function Pick({ legend, all, options, value, onChange }) {
  const flip = (id, on) => onChange(on ? [...value, id] : value.filter((x) => x !== id));
  return (
    <fieldset><legend>{legend}</legend>
      <label className="check"><input type="checkbox" checked={!value} onChange={(e) => onChange(e.target.checked ? null : [])} />{all}</label>
      {value && <div className="pick-list">{options.map(([id, name]) => <label className="check" key={id}><input type="checkbox" checked={value.includes(id)} onChange={(e) => flip(id, e.target.checked)} />{name}</label>)}</div>}
    </fieldset>
  );
}
function RouteRulesForm({ route, types, drivers, onClose }) {
  const [r, setR] = useState(route.rules);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setR({ ...r, [k]: v });
  const empty = ['kinds', 'types', 'drivers'].some((k) => r[k] && !r[k].length);
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try { await api(`/admin/routes/${route.id}/rules`, { method: 'PUT', body: r }); onClose(); } catch (e2) { setError(e2.message); setBusy(false); }
  }
  const check = (k, text, more) => <label className="check"><input type="checkbox" checked={r[k]} onChange={(e) => set(k)(e.target.checked)} /><span>{text}<small className="block muted">{more}</small></span></label>;
  return (
    <Modal title={`Rules of ${route.name}`} onClose={onClose}>
      <form className="builder" onSubmit={submit}>
        <Pick legend="Kinds of trip" all="Any kind" options={Object.entries(TRIP_TYPE).map(([k, [t]]) => [k, t])} value={r.kinds} onChange={set('kinds')} />
        <Pick legend="Vehicles" all="Any type" options={types.map((t) => [t.id, `${t.name}, ${capacityOf(t)}`])} value={r.types} onChange={set('types')} />
        <Pick legend="Drivers" all="Any driver" options={drivers.map((d) => [d.id, d.name])} value={r.drivers} onChange={set('drivers')} />
        <fieldset><legend>When a trip starts</legend>
          {check('auto_seats', 'Regular riders get a seat', 'Only on vehicles where riders book a seat. They can give it back.')}
          {check('auto_parcels', 'Parcels for this route get on', 'As far as the weight limit allows.')}
        </fieldset>
        <fieldset><legend>Booking</legend>{check('members_only', 'Only regular riders book a seat', 'Others see the bus, but cannot book.')}</fieldset>
        {empty && <p className="small changed">Choose at least one, or allow any.</p>}
        {error && <div className="error" role="alert">{error}</div>}
        <div className="row end"><button type="button" className="ghost" onClick={onClose}>Cancel</button><button disabled={busy || empty}>{busy ? 'Saving…' : 'Save rules'}</button></div>
      </form>
    </Modal>
  );
}

const WAY = [['', 'Both ways'], ['incoming', 'To the base'], ['outgoing', 'From the base']];
export function Regulars({ route }) {
  const { can, inPlace } = usePlace();
  const { data: riders, error, setError, reload } = useGet(`/admin/routes/${route.id}/riders`);
  const { data: people } = useGet('/admin/users');
  const save = async (id, body) => { setError(''); try { await api(`/admin/routes/${route.id}/riders/${id}`, body ? { method: 'PUT', body } : { method: 'DELETE' }); await reload(); } catch (e) { setError(e.message); } };
  const free = (people ?? []).filter((u) => u.role === 'rider' && u.status !== 'pending' && inPlace(u.branchId) && !riders?.some((r) => r.id === u.id));
  const edit = can('trips');
  return (
    <section className="box">
      <h2>Regular riders{riders?.length > 0 && ` (${riders.length})`}</h2>
      {error && <div className="error" role="alert">{error}</div>}
      {riders && !riders.length && <p className="muted">Nobody yet. {route.rules.auto_seats ? 'They get a seat on every trip of this route.' : 'With the rule “Regular riders get a seat” they need not book each time.'}</p>}
      {riders?.map((r) => (
        <div className="need rider-line" key={r.id}>
          <div><To kind="person" id={r.id}><strong>{r.name}</strong></To><span>{r.memberId}</span></div>
          <select aria-label={`Stop of ${r.name}`} disabled={!edit} value={r.stopId ?? ''} onChange={(e) => save(r.id, { stop_id: Number(e.target.value) || null, direction: r.direction })}><option value="">No stop chosen</option>{route.stops.slice(0, -1).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <select aria-label={`Direction of ${r.name}`} disabled={!edit} value={r.direction ?? ''} onChange={(e) => save(r.id, { stop_id: r.stopId, direction: e.target.value || null })}>{WAY.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
          {edit && <button className="ghost small" aria-label={`Remove ${r.name}`} onClick={() => save(r.id)}>✕</button>}
        </div>
      ))}
      {edit && free.length > 0 && <label>Add a rider<select value="" onChange={(e) => save(Number(e.target.value), {})}><option value="">Choose…</option>{free.map((u) => <option key={u.id} value={u.id}>{u.name}{u.memberId ? ` · ${u.memberId}` : ''}</option>)}</select></label>}
    </section>
  );
}
