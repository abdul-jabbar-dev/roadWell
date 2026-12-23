// The office calls out to a driver on the road, and hears by itself when it loses one.
import { useEffect, useState } from 'react';
import { api, fmtTime } from './api.js';
import { useLiveBuses } from './useLiveBuses.jsx';
import { tripStatus, tripTone, linkText } from './TripCard.jsx';
import { digits, sms, whatsapp } from './phone.js';
import Modal from './Modal.jsx';

const READY = ['অফিসে ফোন করুন', 'ইন্টারনেট চালু করুন', 'লোকেশন চালু করুন', 'গাড়ি এখন কোথায়?'];
const send = (tripId, text) => api(`/admin/trips/${tripId}/messages`, { method: 'POST', body: text ? { text } : {} });
const stateOf = (m) => (m.seenAt ? ['ok', `Confirmed ${fmtTime(m.seenAt)}`] : m.deliveredAt ? ['plan', 'On the phone'] : ['wait', 'Waits for the phone']);

export default function TellDriver({ tripId, onClose }) {
  const { list, talk } = useLiveBuses();
  const [sent, setSent] = useState([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const bus = list.find((b) => b.trip?.id === tripId), changes = talk[tripId];
  const reload = () => api(`/admin/trips/${tripId}/messages`).then(setSent);
  useEffect(() => { reload().catch((e) => setError(e.message)); }, [tripId, changes]); // eslint-disable-line
  const tell = async (words) => {
    setBusy(true); setError('');
    try { await send(tripId, words); if (words === text.trim()) setText(''); await reload(); } catch (e) { setError(e.message); }
    setBusy(false);
  };
  if (!bus) return <Modal title="Message to the driver" onClose={onClose}><p>This trip is over.</p></Modal>;
  const { driverName, driverPhone: phone } = bus.trip, words = text.trim();
  return (
    <Modal title={`Message to ${driverName}`} onClose={onClose} focus={false}>
      <div className="tell">
        <p>{bus.name} <span className={`pill ${tripTone(bus)}`}>{tripStatus(bus)}</span></p>
        {bus.link?.kind === 'net' && <p className="summary">The phone is not connected. A message arrives when it is back. {phone ? 'To reach the driver now, call or send an SMS.' : ''}</p>}
        <button onClick={() => tell()} disabled={busy}>🔔 Poke: ring the phone</button>
        <div className="ready">{READY.map((r) => <button key={r} className="ghost" disabled={busy} onClick={() => tell(r)}>{r}</button>)}</div>
        <form className="row" onSubmit={(e) => { e.preventDefault(); tell(words); }}>
          <input aria-label="Your message" placeholder="Write a message" maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
          <button disabled={busy || !words}>Send</button>
        </form>
        {error && <div className="error" role="alert">{error}</div>}
        {phone && <div className="row"><a className="as-button" href={`tel:${digits(phone)}`}>📞 Call {phone}</a><a className="as-button" href={sms(phone, words)}>SMS</a><a className="as-button" href={whatsapp(phone, words)} target="_blank" rel="noreferrer">WhatsApp</a></div>}
        {sent.length > 0 && <ul aria-live="polite">{[...sent].reverse().map((m) => { const [tone, state] = stateOf(m); return <li key={m.id}><div><strong>{m.text ?? '🔔 Poke'}</strong><span className="muted small">{fmtTime(m.at)} · {m.by}</span></div><span className={`pill ${tone}`}>{state}</span></li>; })}</ul>}
      </div>
    </Modal>
  );
}

const SHOWN = 3;
/** Comes up on every page while a driver is lost, and goes away by itself when they are back. */
export function LostDrivers({ onTell, onMap }) {
  const { list, connected } = useLiveBuses();
  const [closed, setClosed] = useState([]); // `${bus}-${since}`
  const [poked, setPoked] = useState({}); // the same key -> what came of the poke
  const keyOf = (b) => `${b.busId}-${b.link.since}`;
  const lost = !connected ? [] : list.filter((b) => b.trip && b.link && !b.paused && b.status !== 'broken' && !closed.includes(keyOf(b))).sort((a, b) => b.link.since - a.link.since);
  const away = (b) => b.link.kind === 'net' && !!b.trip.driverPhone; // a poke only gets there later, a call now
  const poke = (b) => { const k = keyOf(b); setPoked((p) => ({ ...p, [k]: '…' })); send(b.trip.id).then(() => setPoked((p) => ({ ...p, [k]: b.link.kind === 'net' ? 'Waits for the phone' : '✓ Poked' })), (e) => setPoked((p) => ({ ...p, [k]: e.message }))); };
  return (
    <div className="lost" role="status">
      {lost.slice(0, SHOWN).map((b) => (
        <div key={keyOf(b)}>
          <button className="link" onClick={() => onMap(b)}><strong>{b.name}</strong></button><span className="pill bad">{linkText(b)}</span>
          <button className="ghost small" aria-label={`Close the alert for ${b.name}`} onClick={() => setClosed((c) => [...c, keyOf(b)])}>✕</button>
          <p>{b.trip.driverName}</p>
          <div className="row">
            {away(b) && <a className="as-button small main" href={`tel:${digits(b.trip.driverPhone)}`}>📞 Call</a>}
            <button className={`small${away(b) ? ' ghost' : ''}`} disabled={!!poked[keyOf(b)]} onClick={() => poke(b)}>{poked[keyOf(b)] ?? '🔔 Poke'}</button>
            <button className="ghost small" onClick={() => onTell(b.trip.id)}>Message</button>
            {!away(b) && b.trip.driverPhone && <a className="as-button small" href={`tel:${digits(b.trip.driverPhone)}`}>📞 Call</a>}
          </div>
        </div>
      ))}
      {lost.length > SHOWN && <p>and {lost.length - SHOWN} more</p>}
    </div>
  );
}
