// What the driver paid on the way, trip by trip: one button for each thing, one small form, and a picture of the receipt if they like.
// For a driver with an account and for one with a link: `send` is how each talks to the server.
import { useCallback, useEffect, useState } from 'react';
import Modal from './Modal.jsx';
import { usePhoto, PhotoPick } from './DriverPhoto.jsx';
import { DriverFoot } from './DriverGoods.jsx';
import { numberIn, takaIn, plainDigits } from './guestWords.js';
import { troubleOf, say, dayIn, timeIn } from './driverWords.js';

const KINDS = ['fuel', 'toll', 'case', 'maintenance', 'other'];
const NONE = 'none'; // paid for the vehicle, on no trip

/** `trip`: the one that is driven now. It is shown first; one that ended today can still be chosen, for what was forgotten. */
export default function DriverCosts({ send, t, lang, trip }) {
  const [bills, setBills] = useState(null);
  const [chosen, setChosen] = useState(null);
  const [kind, setKind] = useState(null); // the form that is open
  const [sure, setSure] = useState(null); // the entry whose ✕ was pressed once
  const [error, setError] = useState('');
  const load = useCallback(() => send('bills').then(setBills).catch(() => setBills((had) => had ?? false)), [send]); // false: no internet yet
  useEffect(() => { setChosen(null); load(); }, [load, trip]);
  useEffect(() => { if (bills !== false) return; const again = setInterval(load, 8000); return () => clearInterval(again); }, [bills, load]);
  if (!bills) return null;
  const sum = (list) => list.reduce((n, c) => n + c.amount, 0);
  const name = (b) => `${dayIn(t, lang, b.startAt)} ${timeIn(lang, b.startAt)}, ${b.name ?? b.bus}`; // the time first: a phone cuts a long name
  const choices = [...bills.trips.map((b) => ({ ...b, key: String(b.id), label: name(b) })), ...(bills.vehicle || bills.loose.length ? [{ key: NONE, id: null, label: t.noTripCost, lines: bills.loose, total: sum(bills.loose) }] : [])];
  const bill = choices.find((b) => b.key === chosen) ?? choices[0];
  if (!bill) return null;
  const remove = async (key) => {
    if (sure !== key) return setSure(key);
    setError('');
    try { await send(`costs/${key}`, { method: 'DELETE' }); } catch (e) { setError(troubleOf(e)); }
    setSure(null); load();
  };
  return (
    <section className="dr-costs" aria-label={t.costs}>
      <div className="dr-label"><strong>{bill.id && bill.id === trip ? t.costsNow : t.costs}</strong></div>
      {choices.length > 1
        ? <select value={bill.key} aria-label={t.whichTrip} onChange={(e) => { setChosen(e.target.value); setSure(null); }}>{choices.map((b) => <option key={b.key} value={b.key}>{b.label}</option>)}</select>
        : <span className="dr-which">{bill.label}</span>}
      <div className="go-tells" role="group">{KINDS.map((k) => <button key={k} className="go-tell" onClick={() => setKind(k)}>{t.paidFor[k]}</button>)}</div>
      {bill.lines.length > 0 && <ul>{bill.lines.map((c) => (
        <li key={c.key}><span>{t.paidFor[c.kind]}<small>{[c.litres != null && `${numberIn(lang, c.litres)} ${t.litre}`, c.note, c.photo && t.hasPhoto, !c.mine && t.byOffice].filter(Boolean).join(', ')}</small></span><b>{takaIn(lang, c.amount)}</b>
          {c.mine ? <button className="dr-no" aria-label={`${t.takeBack}: ${t.paidFor[c.kind]}`} onClick={() => remove(c.key)}>{sure === c.key ? t.takeBack : '✕'}</button> : <i className="dr-no-space" />}</li>
      ))}<li className="dr-sum"><span>{t.totalPaid}</span><strong>{takaIn(lang, bill.total)}</strong></li></ul>}
      {error && <p className="go-error" role="alert">{say(t, lang, error)}</p>}
      {kind && <Pay key={kind} kind={kind} trip={bill} send={send} t={t} lang={lang} onClose={() => { setKind(null); load(); }} />}
    </section>
  );
}

function Pay({ kind, trip, send, t, lang, onClose }) {
  const [f, setF] = useState({ amount: '', litres: '', odometer: '', note: '' });
  const [once] = useState(() => Array.from(crypto.getRandomValues(new Uint32Array(3)), (n) => n.toString(36)).join('-')); // pressed again on a bad connection, it is still one entry
  const [saved, setSaved] = useState(null); // the key, when only the picture is still to be sent
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fuel = kind === 'fuel', ready = saved || (f.amount !== '' && Number(f.amount) > 0 && (!fuel || Number(f.litres) > 0));
  const picture = usePhoto(setError), { photo } = picture;
  const digits = (k, dot) => ({ inputMode: dot ? 'decimal' : 'numeric', autoComplete: 'off', value: f[k], disabled: !!saved, onChange: (e) => { setError(''); setF({ ...f, [k]: plainDigits(e.target.value).replace(dot ? /[^\d.]/g : /\D/g, '') }); } });
  async function submit(e) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true); setError('');
    let key = saved;
    try {
      key ??= (await send('costs', { method: 'POST', body: { kind, once, trip: trip.id, amount: Number(f.amount), ...(fuel ? { litres: Number(f.litres), odometer: f.odometer ? Number(f.odometer) : null } : { note: f.note.trim() }) } })).key;
      if (photo) await send(`costs/${key}/photo`, { method: 'POST', body: photo.blob });
      onClose();
    } catch (e2) {
      setSaved(key ?? null); setError(key ? 'photoLeft' : troubleOf(e2)); setBusy(false);
    }
  }
  return (
    <Modal title={t.paidFor[kind]} lead={trip.label} focus onClose={onClose}>
      <form className="dr-steps dr-pay" noValidate onSubmit={submit}>
        <label><h2>{t.howMuchPaid}</h2><span className="dr-amount">৳<input {...digits('amount')} maxLength={8} /></span></label>
        {fuel ? <><label>{t.litres}<input {...digits('litres', true)} maxLength={7} /></label><label>{t.odometer}<input {...digits('odometer')} maxLength={8} /></label></>
          : <label>{t.noteMaybe}<input value={f.note} maxLength={200} disabled={!!saved} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>}
        <PhotoPick of={picture} label={t.addPhoto} t={t} />
        <DriverFoot error={error} back={saved ? t.withoutPhoto : t.back} onBack={onClose} busy={busy} t={t} lang={lang}><button className="go-button" disabled={!ready || busy}>{busy ? t.saving : t.save}</button></DriverFoot>
      </form>
    </Modal>
  );
}
