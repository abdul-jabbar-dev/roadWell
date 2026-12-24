// The office calls out to a driver on the road, and hears by itself when it loses one.
import { useEffect, useRef, useState } from 'react';
import { api, fmtTime } from './api.js';
import { useLiveBuses } from './useLiveBuses.jsx';
import { tripStatus, tripTone, linkText } from './TripCard.jsx';
import { digits, sms, whatsapp } from './phone.js';
import Modal from './Modal.jsx';
import { Foot, Group } from './Form.jsx';
import Presence from './Presence.jsx';
import { ring } from './ring.js';
import { useSpeeding } from './useSpeeding.js';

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
  if (!bus) return <Modal title="Message to the driver" onClose={onClose}><p>This trip is over.</p><Foot><button onClick={onClose}>Close</button></Foot></Modal>;
  const { driverName, driverPhone: phone } = bus.trip, words = text.trim();
  return (
    <Modal title={`Message to ${driverName}`} onClose={onClose} focus={false}>
      <div className="tell">
        <p>{bus.name} <span className={`pill ${tripTone(bus)}`}>{tripStatus(bus)}</span> <Presence bus={bus} /></p>
        {bus.link?.kind === 'net' && <p className="note">The phone is not connected. A message arrives when it is back. {phone ? 'To reach the driver now, call or send an SMS.' : ''}</p>}
        <Group label="Press to send at once">
          <div className="ready"><button className="ghost" onClick={() => tell()} disabled={busy}>🔔 Only ring the phone</button>{READY.map((r) => <button key={r} className="ghost" disabled={busy} onClick={() => tell(r)}>{r}</button>)}</div>
        </Group>
        <Group label="Or write it yourself">
          <form className="row" onSubmit={(e) => { e.preventDefault(); if (words) tell(words); }}>
            <input aria-label="Your message" placeholder="Your message" maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
            <button disabled={busy || !words}>Send</button>
          </form>
        </Group>
        {error && <div className="error" role="alert">{error}</div>}
        {phone && <Group label={`Or call ${phone}`}><div className="sends"><a className="as-button main" href={`tel:${digits(phone)}`}>📞 Call</a><a className="as-button" href={sms(phone, words)}>SMS</a><a className="as-button" href={whatsapp(phone, words)} target="_blank" rel="noreferrer">WhatsApp</a></div></Group>}
        {sent.length > 0 && <Group label="Sent on this trip"><ul aria-live="polite">{[...sent].reverse().map((m) => { const [tone, state] = stateOf(m); return <li key={m.id}><div><strong>{m.text ?? (m.kind === 'sos' ? '✅ SOS seen' : '🔔 Rang the phone')}</strong><span className="muted small">{fmtTime(m.at)} · {m.by}</span></div><span className={`pill ${tone}`}>{state}</span></li>; })}</ul></Group>}
      </div>
    </Modal>
  );
}

const SHOWN = 3;
/** Comes up on every page while a driver is lost, and goes away by itself when they are back. */
export function LostDrivers({ onTell, onMap }) {
  const { list, everyone, connected, sos } = useLiveBuses();
  const [closed, setClosed] = useState([]); // `${bus}-${since}`, or `fast-…` for one that drives too fast
  const speeding = useSpeeding(list).map((x) => ({ ...x, key: `fast-${x.bus.busId}-${x.since}` })).filter((x) => !closed.includes(x.key));
  const [poked, setPoked] = useState({}); // the same key -> what came of the poke
  const keyOf = (b) => `${b.busId}-${b.link.since}`;
  const lost = !connected ? [] : list.filter((b) => b.trip && b.link && !b.paused && b.status !== 'broken' && !closed.includes(keyOf(b))).sort((a, b) => b.link.since - a.link.since);
  const away = (b) => b.link.kind === 'net' && !!b.trip.driverPhone; // a poke only gets there later, a call now
  const poke = (b) => { const k = keyOf(b); setPoked((p) => ({ ...p, [k]: '…' })); send(b.trip.id).then(() => setPoked((p) => ({ ...p, [k]: b.link.kind === 'net' ? 'Waits for the phone' : '✓ Poked' })), (e) => setPoked((p) => ({ ...p, [k]: e.message }))); };
  const [failed, setFailed] = useState('');
  // A call rings a few times, also on a screen nobody is looking at.
  const newest = sos.length ? Math.max(...sos.map((c) => c.at)) : 0, heard = useRef(0);
  useEffect(() => {
    if (newest <= heard.current) return undefined;
    heard.current = newest;
    let left = 5;
    ring();
    const again = setInterval(() => { if (left-- > 0) ring(); else clearInterval(again); }, 4000);
    return () => clearInterval(again);
  }, [newest, sos.length]);
  const saw = (c) => { setFailed(''); api(`/admin/buses/${c.busId}/sos`, { method: 'DELETE' }).catch((e) => setFailed(e.message)); };
  return (
    <div className="lost" role="status">
      {sos.map((c) => {
        const bus = everyone.find((b) => b.busId === c.busId);
        return (
          <div key={`sos-${c.busId}`} className="sos-call" role="alert">
            {bus ? <button className="link" onClick={() => onMap(bus)}><strong>{c.busName}</strong></button> : <strong>{c.busName}</strong>}<span className="pill bad">🆘 SOS {fmtTime(c.at)}</span>
            <p>{c.driverName}</p>
            <div className="row">
              {c.driverPhone && <a className="as-button small main" href={`tel:${digits(c.driverPhone)}`}>📞 Call</a>}
              {c.tripId != null && <button className="ghost small" onClick={() => onTell(c.tripId)}>Message</button>}
              <button className="ghost small" onClick={() => saw(c)}>✓ Seen</button>
            </div>
            {failed && <p className="error">{failed}</p>}
          </div>
        );
      })}
      {speeding.slice(0, SHOWN).map((x) => (
        <div key={x.key}>
          <button className="link" onClick={() => onMap(x.bus)}><strong>{x.bus.name}</strong></button><span className="pill bad">⚡ {x.kmh} km/h</span>
          <button className="ghost small" aria-label={`Close the alert for ${x.bus.name}`} onClick={() => setClosed((c) => [...c, x.key])}>✕</button>
          <p>{x.bus.trip.driverName}</p>
          <div className="row"><button className="ghost small" onClick={() => onTell(x.bus.trip.id)}>Message</button></div>
        </div>
      ))}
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
