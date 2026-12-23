// For the driver of a trip with parcels: one card for each, and handing it over one step at a time.
import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { useLiveBuses } from './useLiveBuses.jsx';
import { useProof } from './proof.jsx';
import Modal from './Modal.jsx';
import { numberIn, takaIn, plainDigits } from './guestWords.js';
import { troubleOf, say } from './driverWords.js';

// The office reads the reason in English; the driver sees a picture and their own words.
const REASONS = [['nobodyHome', '🚪', 'Nobody home'], ['noAnswer', '📵', 'Phone not answered'], ['noAddress', '📍', 'Address not found'], ['refused', '✋', 'Receiver refused']];
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The parcels of this driver. `left`: still to hand over, also after the trip, because it ends by itself on arrival.
 * Those that go to a stop of the trip come in its order.
 */
export function useMyParcels(tripId, stops) {
  const { cargo, connected } = useLiveBuses();
  const [all, setAll] = useState([]);
  const load = useCallback(() => api('/driver/parcels').then(setAll).catch(() => {}), []); // the next message or reconnect asks again
  useEffect(() => { load(); }, [load, cargo, tripId, connected]);
  const place = (p) => { const i = stops.findIndex((s) => same(s.name, p.dropoff)); return i < 0 ? stops.length : i; };
  const left = all.filter((p) => p.status === 'on_trip').sort((a, b) => place(a) - place(b) || a.id - b.id), failed = all.filter((p) => p.status === 'failed');
  const trips = new Set([...left, ...failed].map((p) => p.tripId)); // the count goes on after the trip, until its last parcel is gone
  return { left, failed, done: all.filter((p) => p.status === 'delivered' && (p.now || trips.has(p.tripId))).length, cash: all.reduce((sum, p) => sum + (p.status === 'delivered' ? p.cashTaken ?? 0 : 0), 0), load };
}

export default function DriverParcels({ mine, stops, next, t, lang }) {
  const { left, failed, done, cash, load } = mine;
  const [open, setOpen] = useState(null); // the card that is open; at first the one on top
  const [giving, setGiving] = useState(null);
  const shown = left.some((p) => p.id === open) || failed.some((p) => p.id === open) ? open : left[0]?.id;
  const total = left.length + failed.length + done, n = (x) => numberIn(lang, x);
  const card = (p) => <Card key={p.id} p={p} open={p.id === shown} onOpen={() => setOpen(p.id)} onGive={() => setGiving(p)} stop={stops.find((s) => same(s.name, p.dropoff))} near={!!next && same(next.name, p.dropoff)} load={load} t={t} lang={lang} />;
  return (
    <>
      {cash > 0 && <section className="dr-card dr-cash"><span>💵 {t.cash}<small>{t.cashMore}</small></span><strong>{takaIn(lang, cash)}</strong></section>}
      {total > 0 && <div className="dr-progress"><strong>{n(done)} / {n(total)}</strong> {t.delivered}<progress value={done} max={total} /></div>}
      {!total && <section className="dr-card dr-empty"><strong>{t.noParcels}</strong><span>{t.noParcelsMore}</span></section>}
      {total > 0 && !left.length && !failed.length && <section className="dr-card dr-empty good"><strong>✓ {t.allDone}</strong></section>}
      {left.map(card)}
      {failed.length > 0 && <h3 className="dr-head">✕ {t.failedOnes}</h3>}
      {failed.map(card)}
      {giving && <GiveSteps key={giving.id} p={giving} t={t} lang={lang} onClose={() => { setGiving(null); load(); }} onDone={async () => { navigator.vibrate?.(150); await load(); setGiving(null); }} />}
    </>
  );
}

function Card({ p, open, onOpen, onGive, stop, near, load, t, lang }) {
  const [asking, setAsking] = useState(false);
  const [other, setOther] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fail = async (reason) => {
    setBusy(true); setError('');
    try { await api(`/driver/parcels/${p.id}/failed`, { method: 'POST', body: { reason } }); setAsking(false); setOther(null); await load(); } catch (e) { setError(troubleOf(e)); }
    setBusy(false);
  };
  // A stop of the trip has a point on the map; any other address is searched for as it is written.
  const way = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(stop ? `${stop.lat},${stop.lng}` : p.dropoff)}`;
  const known = REASONS.find((r) => r[2] === p.note);
  const asks = [p.cod > 0 && `💵 ${takaIn(lang, p.cod)} ${t.take}`, p.needsCode && '🔑', p.needsPhoto && '📷', p.needsSign && '✍️'].filter(Boolean);
  if (!open) return <button className="dr-card dr-row" onClick={onOpen}><b>#{p.id}</b><span><strong>{p.dropoff}</strong><small>{p.item}</small></span>{p.cod > 0 && <em>{takaIn(lang, p.cod)}</em>}<i aria-hidden="true">›</i></button>;
  return (
    <section className="dr-card dr-parcel" aria-label={`#${p.id} ${p.item}`}>
      <div className="dr-label"><b>#{p.id}</b> {p.item} · {numberIn(lang, p.weightKg)} {t.kg}{near && <mark>{t.nearNext}</mark>}</div>
      <h2>📍 {p.dropoff}</h2>
      <p>👤 {p.receiverName}</p>
      {asks.length > 0 && <p className="dr-asks">{asks.map((a) => <span key={a}>{a}</span>)}</p>}
      {p.status === 'failed' && <p className="go-note">✕ {known ? `${known[1]} ${t[known[0]]}` : p.note}</p>}
      {p.locked && <p className="go-error">{t.locked}</p>}
      <div className="dr-two"><a href={`tel:${p.receiverPhone.replace(/[^\d+]/g, '')}`}>📞 {t.call}</a><a href={way} target="_blank" rel="noreferrer">🧭 {t.way}</a></div>
      {asking ? <div className="dr-why">
        <strong>{t.why}</strong>
        <div className="dr-reasons">{REASONS.map(([k, icon, text]) => <button key={k} className="go-tell" disabled={busy} onClick={() => fail(text)}><span aria-hidden="true">{icon}</span>{t[k]}</button>)}</div>
        {other == null ? <button className="dr-no" onClick={() => setOther('')}>{t.otherReason}</button>
          : <form className="dr-other" onSubmit={(e) => { e.preventDefault(); if (other.trim()) fail(other.trim()); }}><input aria-label={t.write} placeholder={t.write} value={other} maxLength={200} onChange={(e) => setOther(e.target.value)} /><button disabled={busy || !other.trim()}>{t.send}</button></form>}
        <button className="dr-no" onClick={() => setAsking(false)}>{t.back}</button>
      </div> : <>
        {!p.locked && <button className="go-button" onClick={onGive}>{t.give}</button>}
        {p.status !== 'failed' && <button className="dr-no" onClick={() => setAsking(true)}>{t.problem}</button>}
      </>}
      {error && <p className="go-error" role="alert">{say(t, lang, error)}</p>}
    </section>
  );
}

/** Only the steps that this parcel needs: the money, the code, the photo, the signature, and always who took it. */
function GiveSteps({ p, t, lang, onClose, onDone }) {
  const proof = useProof(p, t);
  const steps = [p.cod > 0 && 'cash', p.needsCode && 'code', p.needsPhoto && 'photo', p.needsSign && 'sign', 'who'].filter(Boolean);
  const [step, setStep] = useState(steps[0]);
  const [code, setCode] = useState('');
  const [self, setSelf] = useState(true);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const at = steps.indexOf(step), ready = { cash: true, code: code.length === 4, photo: proof.hasPhoto, sign: proof.signed, who: self || !!name.trim() }[step];
  async function forward(e) {
    e.preventDefault();
    if (!ready || busy) return;
    setError('');
    if (step !== 'who') return setStep(steps[at + 1]);
    setBusy(true);
    try {
      if (p.proof) await proof.send();
      await api(`/driver/parcels/${p.id}/deliver`, { method: 'POST', body: { received_by: self ? p.receiverName : name.trim(), cash_taken: p.cod > 0, ...(p.needsCode && { code }) } });
      await onDone();
    } catch (e2) {
      if (e2.code === 'wrong_code') { setCode(''); setStep('code'); }
      setError(troubleOf(e2)); setBusy(false);
    }
  }
  return (
    <Modal title={`#${p.id} ${p.item}`} onClose={onClose}>
      <form className="dr-steps" noValidate onSubmit={forward}>
        {steps.length > 1 && <div className="dr-dots" aria-label={`${at + 1} / ${steps.length}`}>{steps.map((s, i) => <i key={s} className={i <= at ? 'on' : ''} />)}</div>}
        {/* Hidden, not removed: a signature that was drawn stays when the driver goes back. */}
        <div hidden={step !== 'cash'}><h2>💵 {t.askCash}</h2><p className="dr-money">{takaIn(lang, p.cod)}</p></div>
        <div hidden={step !== 'code'}><h2>🔑 {t.askCode}</h2><input className="code" aria-label={t.askCode} inputMode="numeric" autoComplete="off" value={code} maxLength={4} onChange={(e) => setCode(plainDigits(e.target.value).replace(/\D/g, ''))} /></div>
        {p.needsPhoto && <div hidden={step !== 'photo'}><h2>{t.askPhoto}</h2>{proof.photoBox}</div>}
        {p.needsSign && <div hidden={step !== 'sign'}><h2>✍️ {t.askSign}</h2>{proof.signBox}</div>}
        <div hidden={step !== 'who'}>
          <h2>{t.askWho}</h2>
          <div className="dr-who"><button type="button" aria-pressed={self} onClick={() => setSelf(true)}>👤 {p.receiverName}</button><button type="button" aria-pressed={!self} onClick={() => setSelf(false)}>👥 {t.someoneElse}</button></div>
          {!self && <label>{t.theirName}<input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></label>}
          {p.proof && !p.needsPhoto && proof.photoBox}
        </div>
        {error && <p className="go-error" role="alert">{say(t, lang, error)}</p>}
        <button className="go-button" disabled={!ready || busy}>{busy ? t.saving : step === 'who' ? `✓ ${t.done}` : step === 'cash' ? `✓ ${t.gotCash}` : t.nextStep}</button>
        <button type="button" className="dr-no" disabled={busy} onClick={() => { setError(''); if (at) setStep(steps[at - 1]); else onClose(); }}>{t.back}</button>
      </form>
    </Modal>
  );
}
