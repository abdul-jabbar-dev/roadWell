// Saved places: a branch, a depot, a factory. A shortcut to choose from; changing one moves no route or trip.
import { useState } from 'react';
import { Marker, Tooltip } from 'react-leaflet';
import L from 'leaflet';
import { api } from './api.js';
import { useOrg } from './brand.js';
import { useLiveSteady } from './useLiveBuses.jsx';
import { usePlace, homeBranch, BranchSelect } from './place.jsx';
import MapView, { Reach } from './OneMap.jsx';
import { PLACE_KIND, placeIcon } from './placeKinds.js';
import PointPicker from './PointPicker.jsx';
import Table from './Table.jsx';
import Modal from './Modal.jsx';
import { Choice, Field, Form, Group } from './Form.jsx';
import ConfirmModal from './ConfirmModal.jsx';

export default function Places() {
  const { places } = useLiveSteady(), { base } = useOrg(), place = usePlace();
  const [form, setForm] = useState(null); // {} for a new one
  const [del, setDel] = useState(null);
  const [error, setError] = useState('');
  const [map, setMap] = useState(null);
  const branchName = (id) => place.branches.find((b) => b.id === id)?.name ?? 'Whole organization';
  return (
    <div className="admin"><div className="split admin-split over-table">
      <section className="under">
        {error && <div className="error" role="alert">{error}</div>}
        <Table rows={places} rowKey={(p) => p.id} search="Search a place" empty="No saved places yet. Add the branches, depots and factories that you use often."
          onRow={(p) => map?.setView([p.lat, p.lng], 16)} rowLabel="Show on map" phone={{ title: 'name', end: 'kind', line: [(p) => p.note, 'branch'] }} tools={<button onClick={() => setForm({})}>+ Add a place</button>}
          columns={[
            { key: 'name', label: 'Name', wide: true, short: (p) => p.name, cell: (p) => <><strong>{p.name}</strong>{p.note && <span className="block muted small">{p.note}</span>}</> },
            { key: 'kind', label: 'Kind', value: (p) => PLACE_KIND[p.kind] },
            ...(place.branches.length ? [{ key: 'branch', label: 'Branch', value: (p) => branchName(p.branchId) }] : []),
            { key: 'x', label: '', cell: (p) => p.mine && <span className="row"><button className="ghost small" onClick={() => setForm(p)}>Edit</button><button className="ghost small" aria-label={`Delete ${p.name}`} onClick={() => setDel(p)}>✕</button></span> },
          ]} />
        <p className="muted small">Choose them when you draw a route, start a trip or send an instant trip. A route or trip keeps its own copy, so nothing moves when you change a place here.</p>
      </section>
      <MapView center={[base.lat, base.lng]} zoom={12} onMap={setMap}>
        <Reach points={places.map((p) => [p.lat, p.lng])} />
        {places.map((p) => <Marker key={`${p.id}-${p.kind}`} position={[p.lat, p.lng]} icon={L.divIcon(placeIcon(p.kind))} eventHandlers={{ click: () => p.mine && setForm(p) }}><Tooltip permanent direction="top" offset={[0, -14]}>{p.name}</Tooltip></Marker>)}
      </MapView>
      {form && <PlaceForm place={form.id ? form : null} onClose={() => setForm(null)} />}
      <ConfirmModal open={!!del} title={`Delete ${del?.name}?`} message="Routes and trips that used this place stay as they are." confirmText="Delete place" onCancel={() => setDel(null)} onConfirm={async () => { try { await api(`/admin/places/${del.id}`, { method: 'DELETE' }); setError(''); } catch (e) { setError(e.message); } setDel(null); }} />
    </div></div>
  );
}

function PlaceForm({ place: p, onClose }) {
  const { base } = useOrg(), where = usePlace();
  const [f, setF] = useState({ name: p?.name ?? '', kind: p?.kind ?? 'depot', note: p?.note ?? '' });
  const [at, setAt] = useState(p ? { lat: p.lat, lng: p.lng } : null);
  const [branch, setBranch] = useState(() => (p ? p.branchId : homeBranch(where)));
  async function save() {
    if (!at) throw new Error('Tap the map, or search, to say where it is.');
    await api(p ? `/admin/places/${p.id}` : '/admin/places', { method: p ? 'PATCH' : 'POST', body: { ...f, ...at, branch_id: branch } });
    onClose();
  }
  return (
    <Modal title={p ? `Edit ${p.name}` : 'Add a place'} lead={p ? undefined : 'Saved once, and then chosen for routes and trips.'} onClose={onClose} wide>
      <Form onSave={save} submit={p ? 'Save changes' : 'Add place'}>
        <Group label="Where is it?" hint={at ? '✓ The point is on the map. Tap another place to move it.' : 'Search for it, or tap the map.'}>
          <PointPicker at={at} center={[base.lat, base.lng]} zoom={12} height={260} saved={false} onPick={({ lat, lng, name }) => { setAt({ lat, lng }); if (name && !f.name) setF({ ...f, name: name.slice(0, 80) }); }} />
        </Group>
        <Field label="Name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Savar factory, gate 2" required maxLength={80} /></Field>
        <Choice label="What kind of place?" value={f.kind} onChange={(kind) => setF({ ...f, kind })} options={Object.entries(PLACE_KIND)} />
        <Field label="Note for drivers" optional><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={200} placeholder="e.g. Trucks use the back gate" /></Field>
        <BranchSelect value={branch} onChange={setBranch} />
      </Form>
    </Modal>
  );
}
