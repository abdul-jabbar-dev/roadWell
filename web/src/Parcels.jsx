// Parcels of an organization or branch: written down, put on a trip, delivered.
import { useCallback, useEffect, useState } from 'react';
import { api, fmtTime } from './api.js';
import { useLiveSteady } from './useLiveBuses.jsx';
import { usePlace, homeBranch, BranchSelect } from './place.jsx';
import { useGet } from './useGet.js';
import { useOrg } from './brand.js';
import Table from './Table.jsx';
import Modal from './Modal.jsx';
import { Choice, Field, Foot, Form, Group, More, Option, Part, PHONE, Way } from './Form.jsx';
import ConfirmModal from './ConfirmModal.jsx';
import { kilo, taka } from './load.jsx';
import { ProofModal } from './proof.jsx';
import { To } from './links.jsx';
import { digits } from './phone.js';
import { GoodsEditor, GoodsModal, TellReceiver, countOf, newLine, linesOut, sendPhotos, photosLeft } from './Goods.jsx';

const STATUS = { waiting: ['plan', 'Waiting'], on_trip: ['wait', 'On a trip'], failed: ['bad', 'Not delivered'], delivered: ['ok', 'Delivered'] };
const statusOf = (p) => (p.status === 'on_trip' && p.tripOver ? ['bad', 'Trip over, not handed over'] : STATUS[p.status]);
const day = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

export default function Parcels() {
  const { routes, cargo } = useLiveSteady();
  const place = usePlace();
  const [all, setAll] = useState(null);
  const [error, setError] = useState('');
  const [show, setShow] = useState('open');
  const [dialog, setDialog] = useState(null); // { kind, parcel }
  const load = useCallback(() => api('/admin/parcels').then((p) => { setAll(p); setError(''); }).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load, cargo]);
  const act = async (fn) => { setError(''); try { await fn(); await load(); } catch (e) { setError(e.message); } };
  const mine = (all ?? []).filter((p) => place.inPlace(p.branchId));
  const rows = mine.filter((p) => (show === 'open' ? p.status !== 'delivered' : p.status === show));
  const open = (kind, parcel) => setDialog({ kind, parcel });
  const close = () => setDialog(null);
  const done = async () => { await load(); close(); };
  const cash = mine.filter((p) => p.cashTaken && new Date(p.doneAt).toDateString() === new Date().toDateString()).reduce((n, p) => n + p.cashTaken, 0);

  return (
    <div className="page wide-page">
      <header className="head"><div><h1>Parcels</h1><p className={cash ? undefined : 'hint'}>{cash ? `${taka(cash)} taken on delivery today` : 'Write a parcel down, put it on a trip, and see when it is delivered.'}</p></div><button onClick={() => open('form')}>Add a parcel</button></header>
      {error && <div className="error" role="alert">{error}</div>}
      {!all && !error && <p className="muted">Loading…</p>}
      {all && <Table rows={rows} rowKey={(p) => p.id} search="Search item, name, phone or place" empty={show === 'delivered' ? 'Nothing delivered in the last 30 days.' : 'No parcels here.'} sort={{ key: 'id', down: true }}
        phone={{ title: 'item', end: 'status', line: ['way', (p) => p.items.length > 0 && countOf(p)[0] === 'bad' && <span className="low">{countOf(p)[1]}</span>, (p) => p.locked && p.status !== 'delivered' && <span className="low">Too many wrong codes</span>] }}
        tools={<select value={show} onChange={(e) => setShow(e.target.value)} aria-label="Show"><option value="open">Not delivered yet</option><option value="waiting">Waiting for a trip</option><option value="delivered">Delivered</option></select>}
        columns={[
          { key: 'id', label: 'No.', cell: (p) => <><To kind="parcel" id={p.id}><strong>#{p.id}</strong></To> <span className="block muted small">{day(p.createdAt)}</span></> },
          { key: 'item', label: 'Item', value: (p) => p.item, short: (p) => `#${p.id} ${p.item}`, cell: (p) => <>{p.item}<span className="block muted small">{kilo(p.weightKg)}{p.cod > 0 && ` · take ${taka(p.cod)}`}</span>{p.items.length > 0 && <button className="link small goods-link" aria-label={`Goods of parcel ${p.id}: ${countOf(p)[1]}`} onClick={() => open('goods', p)}><span className={`pill ${countOf(p)[0]}`}>{countOf(p)[1]}</span></button>}</> },
          { key: 'way', label: 'From and to', short: (p) => `${p.pickup} → ${p.dropoff}`, value: (p) => `${p.pickup} ${p.dropoff} ${p.routeName ?? ''}`, cell: (p) => <>{p.pickup} → {p.dropoff}<span className="block muted small">from {p.senderName}</span>{p.routeId && <span className="block small">Route <To kind="route" id={p.routeId}>{p.routeName}</To></span>}</> },
          { key: 'receiver', label: 'Receiver', value: (p) => `${p.receiverName} ${p.receiverPhone}`, cell: (p) => <>{p.receiverName}{p.receiverPhone && <a className="block small" href={`tel:${digits(p.receiverPhone)}`}>{p.receiverPhone}</a>}</> },
          { key: 'code', label: 'Code (OTP)', cell: (p) => (p.status === 'delivered' || !p.secure ? '—' : <><strong title="The driver asks the receiver for it.">{p.code}</strong>{p.receiverPhone && <span className="block small">Send: <TellReceiver p={p} /></span>}</>) },
          { key: 'trip', label: 'Trip', value: (p) => p.busName, cell: (p) => (p.busName ? <><To kind="trip" id={p.tripId}>{p.busName}</To><span className="block muted small">{p.driverName}</span></> : p.forLink ? <span className="muted small">Gets on when the driver opens the instant link</span> : '—') },
          { key: 'status', label: 'Status', short: (p) => <span className={`pill ${statusOf(p)[0]}`}>{statusOf(p)[1]}</span>, value: (p) => statusOf(p)[1], cell: (p) => <><span className={`pill ${statusOf(p)[0]}`}>{statusOf(p)[1]}</span>{p.locked && p.status !== 'delivered' && <span className="block small changed">Too many wrong codes</span>}{p.note && <span className="block small">{p.note}</span>}{p.status === 'delivered' && <span className="block muted small">{p.receivedBy}, {day(p.doneAt)} {fmtTime(p.doneAt)}{p.cashTaken != null && ` · ${taka(p.cashTaken)} taken`}</span>}{p.status === 'delivered' && p.cashTaken < p.cod && <span className="block small changed">{taka(p.cod - p.cashTaken)} less than asked</span>}{(p.photo || p.sign) && <button className="link small" onClick={() => open('proof', p)}>{p.photo && p.sign ? 'Photo and signature' : p.photo ? 'Photo' : 'Signature'}</button>}</> },
          { key: 'x', label: '', cell: (p) => (p.status === 'waiting'
            ? <span className="row wrap"><button className="small" onClick={() => open('load', p)}>Put on a trip</button><button className="ghost small" onClick={() => open('form', p)}>Edit</button><button className="ghost small" aria-label={`Delete parcel ${p.id}`} onClick={() => open('delete', p)}>✕</button></span>
            : p.status !== 'delivered' && <span className="row wrap"><button className="ghost small" onClick={() => open('deliver', p)}>Mark delivered</button><button className="ghost small" onClick={() => act(() => api(`/admin/parcels/${p.id}/unload`, { method: 'POST' }))}>Take off the trip</button></span>) },
        ]} />}
      {dialog?.kind === 'form' && <ParcelForm parcel={dialog.parcel} place={place} routes={routes} onClose={close} onDone={done} />}
      {dialog?.kind === 'goods' && <GoodsModal parcel={(all ?? []).find((p) => p.id === dialog.parcel.id) ?? dialog.parcel} onSeen={done} onClose={close} />}
      {dialog?.kind === 'load' && <LoadForm parcel={dialog.parcel} onClose={close} onDone={done} />}
      {dialog?.kind === 'deliver' && <HandOver parcel={dialog.parcel} onClose={close} onDone={done} />}
      {dialog?.kind === 'proof' && <ProofModal parcel={dialog.parcel} onClose={close} />}
      {dialog?.kind === 'delete' && <ConfirmModal open title={`Delete parcel #${dialog.parcel.id}?`} message={`${dialog.parcel.item}, for ${dialog.parcel.receiverName}. It cannot be brought back.`} confirmText="Delete parcel" onCancel={close} onConfirm={async () => { await act(() => api(`/admin/parcels/${dialog.parcel.id}`, { method: 'DELETE' })); close(); }} />}
    </div>
  );
}

/** What a parcel is, from whom to whom, and what happens at the door. Only what every parcel needs is in sight. */
function ParcelForm({ parcel: p, place, routes, onClose, onDone }) {
  const { base, costs, secureParcels } = useOrg(), { places } = useLiveSteady();
  const [f, setF] = useState({ secure: p?.secure ?? !!secureParcels, item: p?.item ?? '', weight_kg: p?.weightKg ?? '', sender_name: p?.senderName ?? '', sender_phone: p?.senderPhone ?? '', receiver_name: p?.receiverName ?? '', receiver_phone: p?.receiverPhone ?? '', pickup: p?.pickup ?? '', dropoff: p?.dropoff ?? '', cod_amount: p?.cod || '', route_id: p?.routeId ?? '', direction: p?.direction ?? '' });
  const [branch, setBranch] = useState(() => homeBranch(place));
  const [lines, setLines] = useState(() => (p?.items ?? []).map(newLine));
  const [left, setLeft] = useState([]); // it is saved, but the pictures of these goods are not
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value }), box = (k) => ({ value: f[k], onChange: set(k) });
  const cash = costs || p?.cod > 0, route = routes.find((r) => r.id === Number(f.route_id));
  async function save() {
    const body = { ...f, weight_kg: Number(f.weight_kg), cod_amount: Number(f.cod_amount || 0), route_id: Number(f.route_id) || null, direction: (f.route_id && f.direction) || null, items: linesOut(lines) };
    const made = await api(p ? `/admin/parcels/${p.id}` : '/admin/parcels', { method: p ? 'PATCH' : 'POST', body: p ? body : { ...body, branch_id: branch } });
    if (lines.some((l) => l.photo)) {
      const lost = await sendPhotos(p?.id ?? made.id, lines, p ? (await api('/admin/parcels')).find((x) => x.id === p.id).items : made.items);
      if (lost.length) return setLeft(lost);
    }
    await onDone();
  }
  if (left.length) return <Modal key="saved" title="Saved, without some pictures" onClose={onDone}><p>{photosLeft(left)}</p><Foot><button onClick={onDone}>Close</button></Foot></Modal>;
  return (
    <Modal title={p ? `Edit parcel #${p.id}` : 'Add a parcel'} onClose={onClose} wide>
      <Form onSave={save} submit={p ? 'Save changes' : 'Add parcel'} saving={p ? 'Saving…' : 'Adding…'}>
        <Part title="The parcel">
          {lines.length > 0 && <GoodsEditor lines={lines} setLines={setLines} parcelId={p?.id} />}
          {lines.length > 0 ? <Field label="Name of the whole parcel" optional hint="Left empty, it is made from the goods."><input {...box('item')} maxLength={120} /></Field>
            : <div className="field"><Field label="What is inside"><input {...box('item')} placeholder="e.g. 3 cartons of thread" required maxLength={120} /></Field>
              <button type="button" className="link" onClick={() => { setLines([{ ...newLine(), name: f.item }]); setF({ ...f, item: '' }); }}>List the goods one by one instead</button></div>}
          <Field label={lines.length ? 'Weight of everything' : 'Weight'} after="kg"><input type="number" min="0.1" step="0.1" max="100000" {...box('weight_kg')} required /></Field>
        </Part>
        <Way from={(
          <Part title="From">
            <Field label="Pick-up place"><input {...box('pickup')} list="parcel-places" placeholder={`e.g. ${base?.name ?? 'Our depot'}`} required maxLength={120} /></Field>
            <Field label="Sender’s name"><input {...box('sender_name')} required maxLength={80} /></Field>
            <Field label="Sender’s phone" optional><input {...PHONE} {...box('sender_phone')} /></Field>
          </Part>
        )} to={(
          <Part title="To">
            <Field label="Delivery place"><input {...box('dropoff')} list="parcel-places" placeholder="e.g. Shop 12, Mirpur 10" required maxLength={120} /></Field>
            <Field label="Receiver’s name"><input {...box('receiver_name')} required maxLength={80} /></Field>
            <Field label="Receiver’s phone" hint="The driver calls this number."><input {...PHONE} {...box('receiver_phone')} required={!p || !!p.receiverPhone} /></Field>
          </Part>
        )} />
        <datalist id="parcel-places">{[base, ...(places ?? [])].filter((x) => x?.name).map((x, i) => <option key={x.id ?? `base${i}`} value={x.name} />)}</datalist>
        <Part title="At the door">
          {cash && <Field label="Cash to collect" optional before="৳" hint="Leave it empty when it is paid already."><input type="number" min="0" step="1" {...box('cod_amount')} /></Field>}
          <Option title="Only with a code" checked={f.secure} onChange={(e) => setF({ ...f, secure: e.target.checked })}>You send the receiver a code (OTP). The driver can hand the parcel over only with it{cash ? ', and must collect the full amount' : ''}.</Option>
        </Part>
        <More title="Route and branch" now={route ? `Goes with ${route.name}` : 'Goes with any trip'}>
          <Field label="Goes with the route" hint={route && (route.rules?.auto_parcels ? 'It gets on the next trip of this route by itself.' : 'It is offered first for trips of this route.')}><select {...box('route_id')}><option value="">Any trip</option>{routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
          {route && <Choice label="Direction" value={f.direction} onChange={(direction) => setF({ ...f, direction })} options={[['', 'Either way'], ['incoming', 'To the base'], ['outgoing', 'From the base']]} />}
          {!p && <BranchSelect value={branch} onChange={setBranch} />}
        </More>
      </Form>
    </Modal>
  );
}

const About = ({ p }) => <><p className="about"><strong>{p.item}</strong> {kilo(p.weightKg)}</p><Way from={p.pickup} to={<>{p.dropoff}<small>{p.receiverName}</small></>} /></>;

function LoadForm({ parcel: p, onClose, onDone }) {
  const { data: trips, error: failed } = useGet(`/admin/parcels/${p.id}/trips`);
  const [trip, setTrip] = useState('');
  const chosen = trips?.find((t) => String(t.tripId) === trip);
  const save = async () => { await api(`/admin/parcels/${p.id}/load`, { method: 'POST', body: { trip_id: Number(trip) } }); await onDone(); };
  if (!trips?.length) {
    return (
      <Modal title={`Put #${p.id} on a trip`} onClose={onClose}>
        <About p={p} />
        {trips ? <p>No trip that carries parcels is running now. Start one, and this parcel is offered there.</p> : !failed && <p className="muted">Looking for trips…</p>}
        <Foot error={failed}><button onClick={onClose}>Close</button></Foot>
      </Modal>
    );
  }
  return (
    <Modal title={`Put #${p.id} on a trip`} onClose={onClose}>
      <Form onSave={save} submit={chosen ? `Put on ${chosen.bus}` : 'Put on the trip'}>
        <About p={p} />
        <Group label="Which trip?">
          {[...trips].sort((a, b) => b.ok - a.ok).map((t) => (
            <Option key={t.tripId} type="radio" name="trip" title={t.bus} value={t.tripId} checked={trip === String(t.tripId)} disabled={!t.ok} required onChange={(e) => setTrip(e.target.value)}>
              {t.line ?? 'On its route'}<br />{kilo(t.kg)} of {kilo(t.limit)} loaded{t.why ? <span className="low">{t.why}</span> : (t.sameRoute || t.passes) && <span className="good">✓ {t.sameRoute ? 'Its own route' : `Passes ${t.passes}`}</span>}
            </Option>
          ))}
        </Group>
      </Form>
    </Modal>
  );
}

/** The office finishes one by hand, without the code. The driver does it in DriverParcels.jsx. */
function HandOver({ parcel: p, onClose, onDone }) {
  const [name, setName] = useState(p.receiverName);
  const [cash, setCash] = useState(String(p.cod));
  const less = p.cod - Number(cash);
  const save = async () => { await api(`/admin/parcels/${p.id}/deliver`, { method: 'POST', body: { received_by: name, ...(p.cod > 0 && { cash: Number(cash) }) } }); await onDone(); };
  return (
    <Modal title={`Mark #${p.id} as delivered`} lead="For when the driver could not do it on the phone." onClose={onClose}>
      <Form onSave={save} submit="Mark delivered">
        <About p={p} />
        <Field label="Who took it?"><input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} /></Field>
        {p.cod > 0 && <Field label="Cash collected" before="৳" hint={cash !== '' && less > 0 ? <span className="low">{taka(less)} less than the {taka(p.cod)} that was asked</span> : `${taka(p.cod)} was asked`}><input type="number" min="0" step="1" value={cash} onChange={(e) => setCash(e.target.value)} required /></Field>}
      </Form>
    </Modal>
  );
}
