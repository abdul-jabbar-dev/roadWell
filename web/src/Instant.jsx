// Instant trips, seen from the office: make a link, send it to a driver from outside, and see what became of it.
import { useState } from 'react';
import { api, fmtTime } from './api.js';
import { useOrg } from './brand.js';
import { linkOf } from './guestLink.js';
import { digits, whatsapp, sms } from './phone.js';
import { useLiveBuses } from './useLiveBuses.jsx';
import { usePlace, homeBranch, BranchSelect } from './place.jsx';
import { capacityOf } from './load.jsx';
import { To } from './links.jsx';
import PointPicker from './PointPicker.jsx';
import Modal from './Modal.jsx';
import { Check, Field, Foot, Form, More, Option, Part, PHONE, Way } from './Form.jsx';
import Table from './Table.jsx';
import ConfirmModal from './ConfirmModal.jsx';
import { GoodsEditor, TellReceiver, newLine, linesOut, sendPhotos, photosLeft } from './Goods.jsx';

const STATE = { waiting: ['plan', 'Not started'], running: ['ok', 'On the way'], ended: ['done', 'Finished'], cancelled: ['done', 'Cancelled'], expired: ['wait', 'Link too old'] };
const when = (ms) => `${new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${fmtTime(ms)}`;

/** The link is shown once. The server keeps only a fingerprint of it. */
function Link({ made, org, onClose }) {
  const [copied, setCopied] = useState('');
  const url = linkOf(made.token), text = `${org.name}: এই লিংক খুলে সবুজ “শুরু” বোতাম চাপুন।${made.to ? ` যেতে হবে: ${made.to}।` : ''} ${url}`; // to the driver, who may read only Bangla
  const local = ['localhost', '127.0.0.1'].includes(new URL(url).hostname), unsafe = !local && !url.startsWith('https:');
  const copy = async () => { try { await navigator.clipboard.writeText(url); setCopied('Copied'); } catch { setCopied('Copying is not allowed here. Mark the link and copy it.'); } };
  return (
    <>
      <p>Send it to the driver. They need no account and no app: they open it and press one green button. The page and the message are in Bangla.</p>
      <div className="sends">
        <a className="as-button main" target="_blank" rel="noreferrer" href={whatsapp(made.phone, text)}>Send by WhatsApp</a>
        <a className="as-button" href={sms(made.phone, text)}>Send by SMS</a>
        <button className="ghost" onClick={copy}>{copied === 'Copied' ? '✓ Copied' : 'Copy the link'}</button>
      </div>
      <input className="link-box" aria-label="Link for the driver" readOnly value={url} onFocus={(e) => e.target.select()} />
      {copied && copied !== 'Copied' && <p className="help" role="status">{copied}</p>}
      {local && <p className="note">You opened Routewell on this computer only, so this link works on no other phone. Open it at its public https address to send links.</p>}
      {unsafe && <p className="note">This address has no https. Phones give their location only to https pages, so the driver cannot start.</p>}
      <p className="note">Whoever has this link can start the trip, so send it only to the driver. It works once, until {when(made.expiresAt)}, and it is not shown again. You can always make a new one.</p>
      {made.parcel && <p>Parcel #{made.parcel.id} goes with it. It gets on when the driver starts, and you find it under Parcels.{made.parcel.receiverPhone && <> Tell the receiver what is coming: <TellReceiver p={made.parcel} /></>}</p>}
      {made.photosLeft?.length > 0 && <div className="error" role="alert">{photosLeft(made.photosLeft)}</div>}
      <Foot><button onClick={onClose}>Done</button></Foot>
    </>
  );
}

const ON_MAP = 'map';
export function InstantTrip({ types, onClose }) {
  const org = useOrg(), { places } = useLiveBuses(), place = usePlace();
  const usable = types.filter((t) => t.status === 'active');
  const [f, setF] = useState({ type: usable.length === 1 ? String(usable[0].id) : '', vehicle: '', plate: '', driver: '', phone: '', to: '', name: '', note: '', riders: false });
  const kind = usable.find((t) => String(t.id) === f.type);
  const [lines, setLines] = useState([]); // what it carries; none: no order
  const [o, setO] = useState({ weight: '', receiver: '', phone: '', pickup: '', dropoff: '', cash: '', secure: !!org.secureParcels });
  const order = kind?.loadKg && lines.length ? o : null, field = (k, rest) => ({ value: o[k], onChange: (e) => setO({ ...o, [k]: e.target.value }), ...rest });
  const [at, setAt] = useState(null);
  const [branch, setBranch] = useState(() => homeBranch(place));
  const [made, setMade] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const { base } = org, takesCash = !!org.costs && !!kind?.needs?.includes('cod');
  async function save() {
    const spot = f.to === 'base' ? base : places.find((p) => String(p.id) === f.to), to = f.to === ON_MAP ? at && { name: f.name.trim(), ...at } : spot && { name: spot.name, lat: spot.lat, lng: spot.lng };
    if (f.to === ON_MAP && !to) throw new Error('Tap the map to say where the trip goes.');
    const x = await api('/admin/instant', { method: 'POST', body: { type_id: Number(f.type), vehicle: f.vehicle, plate: f.plate, driver_name: f.driver, driver_phone: f.phone, to: to || null, note: f.note, riders: f.riders, branch_id: branch,
      ...(order && { order: { items: linesOut(lines), weight_kg: Number(o.weight), receiver_name: o.receiver, receiver_phone: o.phone, pickup: o.pickup, dropoff: o.dropoff, cod_amount: takesCash ? Number(o.cash || 0) : 0, secure: o.secure } }) } });
    setMade({ ...x, to: to?.name, phone: f.phone, photosLeft: order ? await sendPhotos(x.parcel.id, lines, x.parcel.items) : [] });
  }
  if (made) return <Modal key="made" title="The link is ready" onClose={onClose}><Link made={made} org={org} onClose={onClose} /></Modal>;
  if (!usable.length) return <Modal title="Instant trip" onClose={onClose}><p>There is no transport type yet. Add one first, under Transport, Transport types.</p><Foot><button onClick={onClose}>Close</button></Foot></Modal>;
  return (
    <Modal title="Instant trip" lead="For a hired vehicle with a driver from outside. You get a link; the driver opens it, and you see them on the map." onClose={onClose} wide>
      <Form onSave={save} submit="Make the link" saving="Making…">
        <Field label="What kind of vehicle?" hint={kind?.seats ? `The driver counts who gets on and off, on ${kind.seats} seats.` : undefined}><select value={f.type} onChange={set('type')} required><option value="">Choose…</option>{usable.map((t) => <option key={t.id} value={t.id}>{t.name}{capacityOf(t) && `, ${capacityOf(t)}`}</option>)}</select></Field>
        <Field label="Where does it go?" hint={f.to ? undefined : 'Without a place there is no arrival time, and the trip ends when the driver presses End.'}><select value={f.to} onChange={set('to')}>
          <option value="">The driver knows</option>
          <option value="base">{base.name}</option>
          {places.length > 0 && <optgroup label="Saved places">{places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>}
          <option value={ON_MAP}>Another place, on the map…</option>
        </select></Field>
        {f.to === ON_MAP && <><PointPicker at={at} center={[base.lat, base.lng]} zoom={12} height={260} onPick={({ lat, lng, name }) => { setAt({ lat, lng }); if (name) setF({ ...f, name: name.slice(0, 80) }); }} />
          <Field label="Name of this place"><input value={f.name} onChange={set('name')} required maxLength={80} /></Field></>}
        {kind?.loadKg && !order && <Part title="What does it carry?">
          <p className="help">Optional. The driver sees the list, counts it when loading, and again with the receiver. You can also add parcels later.</p>
          <button type="button" className="ghost add-line" onClick={() => setLines([newLine()])}>+ List the goods</button>
        </Part>}
        {order && <>
          <Part title="What does it carry?">
            <GoodsEditor lines={lines} setLines={setLines} />
            <Field label="Weight of everything" after="kg" hint="About is enough."><input type="number" min="0.1" step="0.1" max={kind.loadKg} {...field('weight')} required /></Field>
          </Part>
          <Way from={<Part title="From"><Field label="Pick-up place" optional hint={o.pickup ? undefined : `Empty: ${base.name}`}><input {...field('pickup')} maxLength={120} /></Field></Part>}
            to={(
              <Part title="To">
                <Field label="Delivery place" optional={!!f.to} hint={f.to && !o.dropoff ? 'Empty: where the trip goes' : undefined}><input {...field('dropoff')} maxLength={120} required={!f.to} placeholder="e.g. Shop 12, Mirpur 10" /></Field>
                <Field label="Receiver’s name"><input {...field('receiver')} required maxLength={80} /></Field>
                <Field label="Receiver’s phone" optional><input {...PHONE} {...field('phone')} /></Field>
              </Part>
            )} />
          <Part title="At the door">
            {takesCash && <Field label="Cash to collect" optional before="৳"><input type="number" min="0" step="1" {...field('cash')} /></Field>}
            <Option title="Only with a code" checked={o.secure} onChange={(e) => setO({ ...o, secure: e.target.checked })}>You send the receiver a code (OTP). The driver can hand the goods over only with it.</Option>
          </Part>
        </>}
        <More title="Driver, vehicle and note" now={[f.driver, f.phone, f.plate].filter(Boolean).join(', ') || 'Optional: the driver is asked for a phone number'}>
          <Field label="Driver’s name" optional><input value={f.driver} onChange={set('driver')} maxLength={80} /></Field>
          <Field label="Driver’s phone" optional hint="With it, WhatsApp and SMS open on the right person."><input {...PHONE} value={f.phone} onChange={set('phone')} /></Field>
          <div className="pair"><Field label="Vehicle" optional><input value={f.vehicle} onChange={set('vehicle')} maxLength={60} placeholder="e.g. White microbus" /></Field><Field label="Number plate" optional><input value={f.plate} onChange={set('plate')} maxLength={30} /></Field></div>
          <Field label="Note for the driver" optional><input value={f.note} onChange={set('note')} maxLength={200} placeholder="e.g. Call the gate when you arrive" /></Field>
        </More>
        <Part><Check checked={f.riders} onChange={(e) => setF({ ...f, riders: e.target.checked })}>Our riders see it on their map too</Check><BranchSelect value={branch} onChange={setBranch} /></Part>
      </Form>
    </Modal>
  );
}

const OPEN = 'routewell.instantOpen';
const wasOpen = () => { try { return localStorage.getItem(OPEN) !== '0'; } catch { return true; } };
const keepOpen = (on) => { try { localStorage.setItem(OPEN, on ? '1' : '0'); } catch { /* it stays for this visit */ } };

/** The links of the last seven days. `rows`: from /admin/instant. */
export function InstantList({ rows, reload, onError }) {
  const org = useOrg();
  const [made, setMade] = useState(null);
  const [ask, setAsk] = useState(null); // { kind: 'link' | 'cancel', row }
  const [open, setOpen] = useState(wasOpen);
  const again = async (r) => { try { setMade({ ...(await api(`/admin/instant/${r.id}/link`, { method: 'POST' })), to: r.to, phone: r.driverPhone }); await reload(); } catch (e) { onError(e.message); } };
  const cancel = async (r) => { try { await api(`/admin/instant/${r.id}`, { method: 'DELETE' }); await reload(); } catch (e) { onError(e.message); } };
  return (
    <>
      <h3 className="table-title"><button className="fold" aria-expanded={open} onClick={() => { setOpen(!open); keepOpen(!open); }}>Instant trips, last 7 days<b className="count">{rows.length}</b></button></h3>
      {open && <Table rows={rows} rowKey={(r) => r.id} phone={{ title: 'vehicle', end: 'state', line: ['driver', 'to'] }} columns={[
        { key: 'createdAt', label: 'Made', cell: (r) => <>{when(r.createdAt)}{r.tripId && <To kind="trip" id={r.tripId} className="block small">Trip {r.tripId}</To>}</> },
        { key: 'vehicle', label: 'Vehicle', short: (r) => r.vehicle || r.type || 'Vehicle', value: (r) => [r.vehicle || r.type, r.plate].filter(Boolean).join(' '), cell: (r) => <><strong>{r.vehicle || r.type || 'Vehicle'}</strong><span className="block muted small">{r.plate || 'Plate not known yet'}</span></> },
        { key: 'driver', label: 'Driver', short: (r) => r.driverName, value: (r) => `${r.driverName} ${r.driverPhone}`, cell: (r) => <>{r.driverName || <span className="muted">Not known yet</span>}{r.driverPhone && <a className="block small" href={`tel:${digits(r.driverPhone)}`}>📞 {r.driverPhone}</a>}</> },
        { key: 'to', label: 'Where to', short: (r) => r.to, cell: (r) => <>{r.to ?? <span className="muted">The driver knows</span>}{r.carries.map((p) => <To key={p.id} kind="parcel" id={p.id} className="block small">#{p.id} {p.item}</To>)}</> },
        { key: 'state', label: 'Status', short: (r) => <span className={`pill ${STATE[r.state][0]}`}>{STATE[r.state][1]}</span>, value: (r) => STATE[r.state][1], cell: (r) => <><span className={`pill ${STATE[r.state][0]}`}>{STATE[r.state][1]}</span>{r.state === 'waiting' && <span className="block muted small">Link until {when(r.expiresAt)}</span>}</> },
        { key: 'x', label: '', cell: (r) => <span className="row">{['waiting', 'running', 'expired'].includes(r.state) && <button className="ghost small" onClick={() => (r.state === 'expired' ? again(r) : setAsk({ kind: 'link', row: r }))}>New link</button>}{['waiting', 'running'].includes(r.state) && <button className="ghost small" onClick={() => setAsk({ kind: 'cancel', row: r })}>Cancel</button>}</span> },
      ]} />}
      {made && <Modal title="The new link" onClose={() => setMade(null)}><Link made={made} org={org} onClose={() => setMade(null)} /></Modal>}
      <ConfirmModal open={!!ask} title={ask?.kind === 'cancel' ? 'Cancel this trip?' : 'Make a new link?'} danger={ask?.kind === 'cancel'} confirmText={ask?.kind === 'cancel' ? 'Cancel the trip' : 'Make a new link'} onCancel={() => setAsk(null)} onConfirm={async () => { const { kind, row } = ask; setAsk(null); await (kind === 'cancel' ? cancel(row) : again(row)); }}
        message={ask?.kind === 'cancel' ? (ask.row.state === 'running' ? 'The trip ends now, and the link stops working.' : `The link stops working at once.${ask.row.carries.length ? ' What it was to carry stays under Parcels, for another trip.' : ''}`) : ask?.row.state === 'running' ? 'The old link stops working at once. Until the driver opens the new one, their position does not arrive.' : 'The old link stops working at once.'} />
    </>
  );
}
