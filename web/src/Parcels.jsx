// Parcels of an organization or branch: written down, put on a trip, delivered.
import { useCallback, useEffect, useState } from 'react';
import { api, fmtTime } from './api.js';
import { useLiveBuses } from './useLiveBuses.jsx';
import { usePlace, homeBranch, BranchSelect } from './place.jsx';
import { useGet } from './useGet.js';
import { useOrg } from './brand.js';
import Table from './Table.jsx';
import Modal from './Modal.jsx';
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
  const { routes, cargo } = useLiveBuses();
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
      {dialog?.kind === 'delete' && <ConfirmModal open message={`Delete parcel #${dialog.parcel.id}, ${dialog.parcel.item}?`} onCancel={close} onConfirm={async () => { await act(() => api(`/admin/parcels/${dialog.parcel.id}`, { method: 'DELETE' })); close(); }} />}
    </div>
  );
}

function ParcelForm({ parcel: p, place, routes, onClose, onDone }) {
  const { costs, secureParcels } = useOrg();
  const [f, setF] = useState({ secure: p?.secure ?? !!secureParcels, item: p?.item ?? '', weight_kg: p?.weightKg ?? '', sender_name: p?.senderName ?? '', sender_phone: p?.senderPhone ?? '', receiver_name: p?.receiverName ?? '', receiver_phone: p?.receiverPhone ?? '', pickup: p?.pickup ?? '', dropoff: p?.dropoff ?? '', cod_amount: p?.cod ?? 0, route_id: p?.routeId ?? '', direction: p?.direction ?? '' });
  const [branch, setBranch] = useState(() => homeBranch(place));
  const [lines, setLines] = useState(() => (p?.items ?? []).map(newLine));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false); // all but some pictures
  const field = (k, rest) => ({ value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }), ...rest });
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    const body = { ...f, weight_kg: Number(f.weight_kg), cod_amount: Number(f.cod_amount || 0), route_id: Number(f.route_id) || null, direction: f.direction || null, items: linesOut(lines) };
    try {
      const made = await api(p ? `/admin/parcels/${p.id}` : '/admin/parcels', { method: p ? 'PATCH' : 'POST', body: p ? body : { ...body, branch_id: branch } });
      if (lines.some((l) => l.photo)) {
        const left = await sendPhotos(p?.id ?? made.id, lines, p ? (await api('/admin/parcels')).find((x) => x.id === p.id).items : made.items);
        if (left.length) { setError(photosLeft(left)); return setSaved(true); }
      }
      await onDone();
    } catch (e2) { setError(e2.message); setBusy(false); }
  }
  return (
    <Modal title={p ? `Edit parcel #${p.id}` : 'Add a parcel'} onClose={onClose} wide>
      <form className="builder" onSubmit={submit}>
        <div className="pair"><label>What is it?<input {...field('item')} placeholder={lines.length ? 'From the list below' : '3 cartons of thread'} required={!lines.length} maxLength={120} /></label><label>Weight (kg)<input type="number" min="0.1" step="0.1" max="100000" {...field('weight_kg')} required /></label></div>
        {lines.length ? <GoodsEditor lines={lines} setLines={setLines} parcelId={p?.id} /> : <div><button type="button" className="ghost small" onClick={() => setLines([newLine()])}>Write a list of goods (optional)</button><p className="muted small">With pictures if you like. The driver counts it when loading, and again with the receiver.</p></div>}
        <div className="pair"><label>Pick up from<input {...field('pickup')} required maxLength={120} /></label><label>Deliver to<input {...field('dropoff')} required maxLength={120} /></label></div>
        <div className="pair"><label>Sender<input {...field('sender_name')} required maxLength={80} /></label><label>Sender’s phone (optional)<input type="tel" {...field('sender_phone')} /></label></div>
        <div className="pair"><label>Receiver<input {...field('receiver_name')} required maxLength={80} /></label><label>Receiver’s phone<input type="tel" {...field('receiver_phone')} required={!p || !!p.receiverPhone} /></label></div>
        {(costs || p?.cod > 0) && <label>Cash to take from the receiver (৳)<input type="number" min="0" step="1" {...field('cod_amount')} /></label>}
        <label className={`option${f.secure ? ' on' : ''}`}><input type="checkbox" checked={f.secure} onChange={(e) => setF({ ...f, secure: e.target.checked })} /><span><strong>Secure hand-over (OTP)</strong><small>The driver must type the code that you send to the receiver{costs || p?.cod > 0 ? ', and take the full amount' : ''}. Off: the driver just writes the amount.</small></span></label>
        <div className="pair"><label>Goes with the route (optional)<select {...field('route_id')}><option value="">Any trip</option>{routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label><label>Direction<select {...field('direction')} disabled={!f.route_id}><option value="">Either way</option><option value="incoming">To the base</option><option value="outgoing">From the base</option></select></label></div>
        {f.route_id && <p className="muted small">{routes.find((r) => r.id === Number(f.route_id))?.rules?.auto_parcels ? 'It gets on the next trip of this route by itself.' : 'It is offered first for trips of this route. The rules of the route can make it get on by itself.'}</p>}
        {!p && <BranchSelect value={branch} onChange={setBranch} />}
        {error && <div className="error" role="alert">{error}</div>}
        <div className="row end">{saved ? <button type="button" onClick={onDone}>Close</button> : <><button type="button" className="ghost" onClick={onClose}>Cancel</button><button disabled={busy}>{busy ? 'Saving…' : p ? 'Save' : 'Add parcel'}</button></>}</div>
      </form>
    </Modal>
  );
}

function LoadForm({ parcel: p, onClose, onDone }) {
  const { data: trips, error: failed } = useGet(`/admin/parcels/${p.id}/trips`);
  const [trip, setTrip] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try { await api(`/admin/parcels/${p.id}/load`, { method: 'POST', body: { trip_id: Number(trip) } }); await onDone(); } catch (e2) { setError(e2.message); setBusy(false); }
  }
  return (
    <Modal title={`Put #${p.id} on a trip`} onClose={onClose}>
      <form className="builder" onSubmit={submit}>
        <p className="muted">{p.item}, {kilo(p.weightKg)}, to {p.dropoff}</p>
        {trips && !trips.length && <p>No parcel trip is running. Start one with “Start a trip”; you can choose waiting parcels there.</p>}
        <fieldset><legend>Trip</legend>
          {trips?.map((t) => (
            <label key={t.tripId} className={`option${trip === String(t.tripId) ? ' on' : ''}${t.ok ? '' : ' off'}`}><input type="radio" name="trip" value={t.tripId} checked={trip === String(t.tripId)} disabled={!t.ok} onChange={(e) => setTrip(e.target.value)} />
              <span><strong>{t.bus}</strong><small>{t.line ?? 'On its route'} · {kilo(t.kg)} of {kilo(t.limit)}</small>{t.why ? <small className="low">{t.why}</small> : (t.sameRoute || t.passes) && <small className="good">{t.sameRoute ? 'Its own route' : `Passes ${t.passes}`}</small>}</span></label>
          ))}
        </fieldset>
        {(error || failed) && <div className="error" role="alert">{error || failed}</div>}
        <div className="row end"><button type="button" className="ghost" onClick={onClose}>Cancel</button><button disabled={busy || !trip}>{busy ? 'Saving…' : 'Put on this trip'}</button></div>
      </form>
    </Modal>
  );
}

/** The office finishes one by hand, without the code. The driver does it in DriverParcels.jsx. */
function HandOver({ parcel: p, onClose, onDone }) {
  const [name, setName] = useState(p.receiverName);
  const [cash, setCash] = useState(String(p.cod));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try { await api(`/admin/parcels/${p.id}/deliver`, { method: 'POST', body: { received_by: name, ...(p.cod > 0 && { cash: Number(cash) }) } }); await onDone(); } catch (e2) { setError(e2.message); setBusy(false); }
  }
  return (
    <Modal title={`Deliver #${p.id}`} onClose={onClose}>
      <form className="builder" onSubmit={submit}>
        <p className="muted">{p.item}, {kilo(p.weightKg)}, for {p.receiverName}</p>
        <label>Who received it?<input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} /></label>
        {p.cod > 0 && <label>Cash taken (৳), asked {taka(p.cod)}<input type="number" min="0" step="1" value={cash} onChange={(e) => setCash(e.target.value)} required /></label>}
        {error && <div className="error" role="alert">{error}</div>}
        <div className="row end"><button type="button" className="ghost" onClick={onClose}>Cancel</button><button disabled={busy}>{busy ? 'Saving…' : 'Delivered'}</button></div>
      </form>
    </Modal>
  );
}
