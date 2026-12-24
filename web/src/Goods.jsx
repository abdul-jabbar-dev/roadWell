// The goods in a parcel, for the office: writing the list with pictures, and comparing what was ordered, loaded and received.
import { useEffect, useRef, useState } from 'react';
import { api, picture } from './api.js';
import { useOrg } from './brand.js';
import { shrink } from './media.jsx';
import Modal from './Modal.jsx';
import { Field, Foot, Group, Way } from './Form.jsx';
import { taka } from './load.jsx';
import { whatsapp, sms } from './phone.js';
import { numberIn } from './guestWords.js';
import { DRIVER_WORDS } from './driverWords.js';

const UNITS = { piece: 'pieces', carton: 'cartons', sack: 'sacks', roll: 'rolls', dozen: 'dozen', kg: 'kg' };
const pictureAt = (parcel, id) => `/admin/parcels/${parcel}/pictures/${id}`;

/** A picture that only those who may see the parcel can load. */
function Photo({ path, alt, className }) {
  const [url, setUrl] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let gone = false, mine = null;
    picture(path).then((u) => { mine = u; if (gone) URL.revokeObjectURL(u); else setUrl(u); }).catch((e) => { if (!gone) setError(e.message); });
    return () => { gone = true; if (mine) URL.revokeObjectURL(mine); };
  }, [path]);
  return url ? <img className={className} src={url} alt={alt} /> : <span className="muted small">{error || '…'}</span>;
}

// ---------- writing the list ----------
let last = 0;
/** One line of the form. `photo`: chosen here and not sent yet; `file`: the picture it has already. */
export const newLine = (i) => ({ key: ++last, id: i?.id, name: i?.name ?? '', qty: i ? String(i.qty) : '', unit: i?.unit ?? 'piece', file: i?.photo ?? null, photo: null });
export const linesOut = (lines) => lines.map((l) => ({ ...(l.id && { id: l.id }), name: l.name, qty: Number(l.qty), unit: l.unit }));

export function GoodsEditor({ lines, setLines, parcelId }) {
  const [error, setError] = useState('');
  const latest = useRef(lines);
  useEffect(() => { latest.current = lines; }, [lines]);
  useEffect(() => () => latest.current.forEach((l) => l.photo && URL.revokeObjectURL(l.photo.url)), []);
  const change = (key, what) => setLines((list) => list.map((l) => (l.key === key ? { ...l, ...what } : l)));
  const choose = async (key, e) => {
    const file = e.target.files[0];
    e.target.value = ''; // the same picture can be chosen again
    if (!file) return;
    setError('');
    try { const blob = await shrink(file); change(key, { photo: { blob, url: URL.createObjectURL(blob) } }); } catch (e2) { setError(e2.message); }
  };
  return (
    <Group label="Goods" hint="The driver counts them when loading, and again with the receiver.">
      {lines.map((l, n) => (
        <div className="goods-line" key={l.key}>
          <Field label={`Item ${n + 1}`}><input placeholder="e.g. White thread" value={l.name} maxLength={80} required onChange={(e) => change(l.key, { name: e.target.value })} /></Field>
          <Field label="How many"><input aria-label={`How many of item ${n + 1}`} type="number" min="0.1" max="100000" step="0.1" value={l.qty} required onChange={(e) => change(l.key, { qty: e.target.value })} /></Field>
          <Field label="Unit"><select aria-label={`Unit of item ${n + 1}`} value={l.unit} onChange={(e) => change(l.key, { unit: e.target.value })}>{Object.entries(UNITS).map(([k, name]) => <option key={k} value={k}>{name}</option>)}</select></Field>
          <label className="goods-pic">{l.photo ? <img src={l.photo.url} alt="" /> : l.file ? <Photo path={pictureAt(parcelId, l.file)} alt="" /> : <span>+ Photo</span>}<input type="file" accept="image/*" aria-label={`Picture of item ${n + 1} (optional)`} onChange={(e) => choose(l.key, e)} /></label>
          <button type="button" className="link remove" aria-label={`Remove item ${n + 1}`} onClick={() => setLines((list) => list.filter((x) => x.key !== l.key))}>Remove</button>
        </div>
      ))}
      {error && <div className="error" role="alert">{error}</div>}
      <button type="button" className="ghost add-line" disabled={lines.length >= 50} onClick={() => setLines((list) => [...list, newLine()])}>+ Add another item</button>
    </Group>
  );
}
/** Sends the chosen pictures of a parcel that is saved. `items`: its lines from the server, in the same order. Returns the names of those that did not get through. */
export async function sendPhotos(parcelId, lines, items) {
  const left = [];
  for (const [n, l] of lines.entries()) if (l.photo) await api(`/admin/parcels/${parcelId}/items/${items[n].id}/photo`, { method: 'POST', body: l.photo.blob }).catch(() => left.push(l.name));
  return left;
}
export const photosLeft = (names) => `Saved, but the picture of ${names.join(', ')} did not get through. Open Edit under Parcels and choose it again.`;

// ---------- telling the receiver ----------
/** To the receiver, who may read only Bangla. With the list they can check the driver's count themselves. */
const receiverText = (org, p) => [
  p.items.length ? `${org.name}: আপনার পার্সেল #${p.id} আসছে: ${p.items.map((i) => `${numberIn('bn', i.loaded ?? i.qty)} ${DRIVER_WORDS.bn.units[i.unit]} ${i.name}`).join(', ')}। গুনে মিলিয়ে নিন।` : `${org.name}: আপনার পার্সেল “${p.item}” (#${p.id}) আসছে।`,
  p.cod > 0 && `টাকা দেবেন ${taka(p.cod)}।`,
  p.code && `নেওয়ার কোড ${p.code}। পার্সেল হাতে পেয়ে, সব মিলিয়ে তবেই ড্রাইভারকে কোড বলবেন।`,
].filter(Boolean).join(' ');
export function TellReceiver({ p }) {
  const org = useOrg(), text = receiverText(org, p);
  return p.receiverPhone ? <><a target="_blank" rel="noreferrer" href={whatsapp(p.receiverPhone, text)}>WhatsApp</a> · <a href={sms(p.receiverPhone, text)}>SMS</a></> : null;
}

// ---------- comparing ----------
/** [colour, words] of the counting of a parcel, or null when it has no list. */
export const countOf = (p) => (!p.items.length ? null
  : p.differs ? ['bad', p.differs === 'seen' ? 'Count differs, seen' : 'Count differs']
    : p.loadedAt == null ? ['plan', p.status === 'delivered' ? 'Not counted' : 'Not counted yet'] : p.status === 'delivered' && p.items.every((i) => i.received != null) ? ['ok', 'All received'] : ['ok', 'Loaded as ordered']);
const gap = (n, of) => (n == null || n === of ? null : <span className="block small low">{Math.round(Math.abs(n - of) * 10) / 10} {n < of ? 'less' : 'more'}</span>);
/** In a line for a list: 'White thread 8 of 10 cartons'. */
export const gapsOf = (p) => p.items.flatMap((i) => [[i.loaded, i.qty, 'loaded'], [i.received, i.loaded ?? i.qty, 'received']].filter(([n, of]) => n != null && n !== of).map(([n, of, step]) => `${i.name}: ${n} of ${of} ${UNITS[i.unit]} ${step}`)).join(', ');

export function GoodsModal({ parcel: p, onSeen, onClose }) {
  const [error, setError] = useState('');
  const seen = async () => { setError(''); try { await api(`/admin/parcels/${p.id}/seen`, { method: 'POST' }); await onSeen(); } catch (e) { setError(e.message); } };
  const said = [['When loading', p.loadNote, p.loadPhoto], ['At the hand-over', p.gotNote, p.gotPhoto]].filter(([, note, photo]) => note || photo);
  return (
    <Modal title={`Goods of #${p.id}`} onClose={onClose} wide>
      <Way from={p.pickup} to={<>{p.dropoff}<small>{p.receiverName}</small></>} />
      <div className="scroll"><table className="goods-table">
        <thead><tr><th>Item</th><th>Ordered</th><th>Loaded</th><th>Received</th></tr></thead>
        <tbody>{p.items.map((i) => (
          <tr key={i.id}><td><span className="goods-name">{i.photo && <Photo path={pictureAt(p.id, i.photo)} alt={i.name} />}{i.name}</span></td><td>{i.qty} {UNITS[i.unit]}</td>
            <td>{i.loaded ?? '—'}{gap(i.loaded, i.qty)}</td><td>{i.received ?? '—'}{gap(i.received, i.loaded ?? i.qty)}</td></tr>
        ))}</tbody>
      </table></div>
      <p className="help">{p.driverName ? `${p.driverName} counts` : 'The driver counts'} when loading, and again together with the receiver.</p>
      {said.map(([when, note, photo]) => <div key={when} className="goods-said"><strong>{when}</strong>{note && <p>{note}</p>}{photo && <Photo className="proof-pic" path={pictureAt(p.id, photo)} alt={when} />}</div>)}
      {p.receiverPhone && p.status !== 'delivered' && <p>Send the list to the receiver: <TellReceiver p={p} /></p>}
      {p.differs === 'open' && onSeen && <Foot error={error}><button className="ghost" onClick={onClose}>Close</button><button onClick={seen}>I have seen the difference</button></Foot>}
    </Modal>
  );
}
