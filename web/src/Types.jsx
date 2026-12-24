// The kinds of vehicle of an organization. What a type carries decides what its trips ask for.
import { useState } from 'react';
import { api } from './api.js';
import { useOrg } from './brand.js';
import { usePlace } from './place.jsx';
import Table from './Table.jsx';
import Modal from './Modal.jsx';
import { Check, Choice, Field, Form, Group, Option, Part } from './Form.jsx';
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
      {del && <ConfirmModal open title={`Delete the type ${del.name}?`} message="It cannot be brought back." confirmText="Delete type" onCancel={() => setDel(null)} onConfirm={async () => { await act(() => api(`/admin/types/${del.id}`, { method: 'DELETE' })); setDel(null); }} />}
    </div>
  );
}

function TypeForm({ type, onClose, onDone }) {
  const { costs } = useOrg();
  const [f, setF] = useState({ name: type.name ?? '', category: type.category ?? 'passenger', seats: type.seats ?? '', load: type.loadKg ?? '', needs: type.needs ?? ['seats'], status: type.status ?? 'active' });
  const people = f.category !== 'parcel', parcels = f.category !== 'passenger';
  const needs = Object.entries(NEEDS).filter(([k]) => (k === 'seats' ? people : parcels && (costs || k !== 'cod')));
  async function save() {
    const body = { name: f.name, category: f.category, seats: people ? Number(f.seats) : null, load_kg: parcels ? Number(f.load) : null, needs: f.needs.filter((n) => (n === 'seats' ? people : parcels)), status: f.status };
    await api(type.id ? `/admin/types/${type.id}` : '/admin/types', { method: type.id ? 'PATCH' : 'POST', body });
    await onDone();
  }
  return (
    <Modal title={type.id ? `Edit ${type.name}` : 'Add a transport type'} lead={type.id ? 'A running trip keeps the capacity it started with.' : 'A kind of vehicle, like microbus or covered van.'} onClose={onClose}>
      <Form onSave={save} submit={type.id ? 'Save changes' : 'Add type'}>
        <Field label="Name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Microbus" required minLength={2} maxLength={60} /></Field>
        <Choice label="What does it carry?" value={f.category} onChange={(category) => setF({ ...f, category })} options={[['passenger', 'Passengers'], ['parcel', 'Parcels'], ['mixed', 'Both']]} />
        <div className="pair">
          {people && <Field label="Seats for passengers"><input type="number" min={1} max={200} value={f.seats} onChange={(e) => setF({ ...f, seats: e.target.value })} required /></Field>}
          {parcels && <Field label="Most it may load" after="kg"><input type="number" min={1} max={100000} value={f.load} onChange={(e) => setF({ ...f, load: e.target.value })} required /></Field>}
        </div>
        {needs.length > 0 && <Group label="On its trips">{needs.map(([k, [title, text]]) => (
          <Option key={k} title={title} checked={f.needs.includes(k)} onChange={(e) => setF({ ...f, needs: e.target.checked ? [...f.needs, k] : f.needs.filter((n) => n !== k) })}>{text}</Option>
        ))}</Group>}
        <Part><Check checked={f.status === 'draft'} onChange={(e) => setF({ ...f, status: e.target.checked ? 'draft' : 'active' })}>Not ready yet: keep it as a draft that no vehicle can have</Check></Part>
      </Form>
    </Modal>
  );
}
