// The kinds of vehicle of an organization. What a type carries decides what its trips ask for.
import { useState } from 'react';
import { api } from './api.js';
import { useOrg } from './brand.js';
import { usePlace } from './place.jsx';
import Table from './Table.jsx';
import Modal from './Modal.jsx';
import ConfirmModal from './ConfirmModal.jsx';
import Icon from './icons.jsx';
import { CATEGORY, NEEDS, capacityOf } from './load.jsx';
import { To } from './links.jsx';

const ABOUT = [
  ['passenger', 'transport', 'Bus, minibus, microbus', ['Seat map, and booking by riders', 'Free seats and people on board', 'Where each rider gets on']],
  ['parcel', 'parcels', 'Pickup, covered van, truck', ['List of parcels with weight', 'Sender and receiver', 'Code (OTP) of the receiver, when you want it', 'Cash on delivery', 'Weight limit']],
  ['mixed', 'transport', 'A bus that also takes parcels', ['Both of the above', 'Seats and weight counted apart']],
];

export default function Types({ types, buses, reload, go }) {
  const { company } = usePlace(), { costs } = useOrg();
  const [edit, setEdit] = useState(null);
  const [del, setDel] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const act = async (fn) => { setBusy(true); setError(''); try { await fn(); await reload(); } catch (e) { setError(e.message); } setBusy(false); };
  return (
    <div className="page wide-page">
      <header className="head"><div><h1>Transport types</h1><p><button className="link" onClick={() => go('transport')}>Vehicles</button><span className="hint"> · The type decides what a trip asks for.</span></p></div>{company && <button onClick={() => setEdit({})}>Add type</button>}</header>
      {error && <div className="error" role="alert">{error}</div>}
      <div className="kinds">
        {ABOUT.map(([k, icon, text, list]) => <section className="box" key={k}><h2><i className={`kind ${k}`}><Icon name={icon} /></i> {k === 'parcel' ? 'Parcel or cargo' : CATEGORY[k][1]}</h2><p className="muted">{text}</p><ul>{list.filter((l) => costs || l !== 'Cash on delivery').map((l) => <li key={l}>{l}</li>)}</ul></section>)}
      </div>
      <p className="muted small">All types have live location, routes, history and a driver.</p>
      {types && !types.length && company && <div className="empty"><strong>No types yet</strong><p className="muted">Start with the usual ones: bus, minibus, microbus, pickup, covered van and a bus with parcels. You can change them.</p><button disabled={busy} onClick={() => act(() => api('/admin/types/usual', { method: 'POST' }))}>Add the usual types</button></div>}
      {types?.length > 0 && (
        <Table rows={types} rowKey={(t) => t.id} phone={{ title: 'name', end: 'category', line: ['capacity', 'vehicles', (t) => t.status !== 'active' && 'Draft'], acts: (t) => <To kind="type" id={t.id} className="button-link">Connections</To> }} columns={[
          { key: 'name', label: 'Type', wide: true, short: (t) => t.name, cell: (t) => <To kind="type" id={t.id}><strong>{t.name}</strong></To> },
          { key: 'category', label: 'Category', cell: (t) => <span className={`pill ${CATEGORY[t.category][0]}`}>{CATEGORY[t.category][1]}</span> },
          { key: 'capacity', label: 'Capacity', value: capacityOf },
          { key: 'vehicles', label: 'Vehicles', wide: true, short: (t) => { const n = buses.filter((b) => b.typeId === t.id).length; return `${n} ${n === 1 ? 'vehicle' : 'vehicles'}`; }, value: (t) => buses.filter((b) => b.typeId === t.id).length },
          { key: 'needs', label: 'Uses', value: (t) => t.needs.filter((n) => costs || n !== 'cod').map((n) => NEEDS[n][0]).join(', ') || 'Counting only' },
          { key: 'status', label: 'Status', cell: (t) => <span className={`pill ${t.status === 'active' ? 'ok' : 'done'}`}>{t.status === 'active' ? 'Active' : 'Draft'}</span> },
          ...(company ? [{ key: 'x', label: '', cell: (t) => <span className="row"><button className="ghost small" onClick={() => setEdit(t)}>Edit</button><button className="ghost small" aria-label={`Delete ${t.name}`} onClick={() => setDel(t)}>✕</button></span> }] : []),
        ]} />
      )}
      {edit && <TypeForm type={edit} onClose={() => setEdit(null)} onDone={async () => { await reload(); setEdit(null); }} />}
      {del && <ConfirmModal open message={`Delete the type ${del.name}?`} onCancel={() => setDel(null)} onConfirm={async () => { await act(() => api(`/admin/types/${del.id}`, { method: 'DELETE' })); setDel(null); }} />}
    </div>
  );
}

function TypeForm({ type, onClose, onDone }) {
  const { costs } = useOrg();
  const [f, setF] = useState({ name: type.name ?? '', category: type.category ?? 'passenger', seats: type.seats ?? '', load: type.loadKg ?? '', needs: type.needs ?? ['seats'], status: type.status ?? 'active' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const people = f.category !== 'parcel', parcels = f.category !== 'passenger';
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    const body = { name: f.name, category: f.category, seats: people ? Number(f.seats) : null, load_kg: parcels ? Number(f.load) : null, needs: f.needs.filter((n) => (n === 'seats' ? people : parcels)), status: f.status };
    try { await api(type.id ? `/admin/types/${type.id}` : '/admin/types', { method: type.id ? 'PATCH' : 'POST', body }); await onDone(); } catch (e2) { setError(e2.message); setBusy(false); }
  }
  return (
    <Modal title={type.id ? `Edit ${type.name}` : 'Add a transport type'} onClose={onClose}>
      <form className="builder" onSubmit={submit}>
        <label>Name<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Microbus" required minLength={2} maxLength={60} /></label>
        <label>Category<select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{Object.entries(CATEGORY).map(([k, [, t]]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <div className="pair">
          {people && <label>Seats<input type="number" min={1} max={200} value={f.seats} onChange={(e) => setF({ ...f, seats: e.target.value })} required /></label>}
          {parcels && <label>Weight limit (kg)<input type="number" min={1} max={100000} value={f.load} onChange={(e) => setF({ ...f, load: e.target.value })} required /></label>}
        </div>
        {Object.entries(NEEDS).filter(([k]) => (k === 'seats' ? people : parcels && (costs || k !== 'cod'))).map(([k, [title, text]]) => (
          <label key={k} className={`option${f.needs.includes(k) ? ' on' : ''}`}><input type="checkbox" checked={f.needs.includes(k)} onChange={(e) => setF({ ...f, needs: e.target.checked ? [...f.needs, k] : f.needs.filter((n) => n !== k) })} /><span><strong>{title}</strong><small>{text}</small></span></label>
        ))}
        <label className="check"><input type="checkbox" checked={f.status === 'draft'} onChange={(e) => setF({ ...f, status: e.target.checked ? 'draft' : 'active' })} />Draft: no vehicle can have it yet</label>
        {type.id && <p className="muted small">A running trip keeps the capacity it started with.</p>}
        {error && <div className="error" role="alert">{error}</div>}
        <div className="row end"><button type="button" className="ghost" onClick={onClose}>Cancel</button><button disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
      </form>
    </Modal>
  );
}
