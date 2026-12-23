// What the driver paid on the way: one button for each thing, one small form, and a picture of the receipt if they like.
// For a driver with an account and for one with a link: `send` is how each talks to the server.
import { useCallback, useEffect, useState } from 'react';
import Modal from './Modal.jsx';
import { usePhoto, PhotoPick } from './DriverPhoto.jsx';
import { numberIn, takaIn, clockIn, plainDigits } from './guestWords.js';
import { troubleOf, say } from './driverWords.js';

const KINDS = ['fuel', 'toll', 'case', 'maintenance', 'other'];

export default function DriverCosts({ send, t, lang }) {
  const [list, setList] = useState([]);
  const [kind, setKind] = useState(null); // the form that is open
  const [sure, setSure] = useState(null); // the entry whose ✕ was pressed once
  const [error, setError] = useState('');
  const load = useCallback(() => send('costs').then(setList).catch(() => {}), [send]);
  useEffect(() => { load(); }, [load]);
  const remove = async (key) => {
    if (sure !== key) return setSure(key);
    setError('');
    try { await send(`costs/${key}`, { method: 'DELETE' }); } catch (e) { setError(troubleOf(e)); }
    setSure(null); load();
  };
  return (
    <section className="dr-costs" aria-label={t.costs}>
      <div className="dr-label"><strong>{t.costs}</strong>{list.length > 0 && <strong>{takaIn(lang, list.reduce((n, c) => n + c.amount, 0))}</strong>}</div>
      <div className="go-tells" role="group">{KINDS.map((k) => <button key={k} className="go-tell" onClick={() => setKind(k)}>{t.paidFor[k]}</button>)}</div>
      {list.length > 0 && <ul>{list.map((c) => (
        <li key={c.key}><span>{t.paidFor[c.kind]}<small>{clockIn(lang, c.at)}{c.litres != null && ` · ${numberIn(lang, c.litres)} ${t.litre}`}{c.photo && ` · ${t.hasPhoto}`}</small></span><b>{takaIn(lang, c.amount)}</b>
          <button className="dr-no" aria-label={`${t.takeBack}: ${t.paidFor[c.kind]}`} onClick={() => remove(c.key)}>{sure === c.key ? t.takeBack : '✕'}</button></li>
      ))}</ul>}
      {error && <p className="go-error" role="alert">{say(t, lang, error)}</p>}
      {kind && <Pay key={kind} kind={kind} send={send} t={t} lang={lang} onClose={() => { setKind(null); load(); }} />}
    </section>
  );
}

function Pay({ kind, send, t, lang, onClose }) {
  const [f, setF] = useState({ amount: '', litres: '', odometer: '', note: '' });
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
      key ??= (await send('costs', { method: 'POST', body: { kind, amount: Number(f.amount), ...(fuel ? { litres: Number(f.litres), odometer: f.odometer ? Number(f.odometer) : null } : { note: f.note.trim() }) } })).key;
      if (photo) await send(`costs/${key}/photo`, { method: 'POST', body: photo.blob });
      onClose();
    } catch (e2) {
      setSaved(key ?? null); setError(key ? 'photoLeft' : troubleOf(e2)); setBusy(false);
    }
  }
  return (
    <Modal title={t.paidFor[kind]} onClose={onClose}>
      <form className="dr-steps dr-pay" noValidate onSubmit={submit}>
        <label><h2>{t.howMuchPaid}</h2><span className="dr-amount">৳<input {...digits('amount')} maxLength={8} /></span></label>
        {fuel ? <><label>{t.litres}<input {...digits('litres', true)} maxLength={7} /></label><label>{t.odometer}<input {...digits('odometer')} maxLength={8} /></label></>
          : <label>{t.noteMaybe}<input value={f.note} maxLength={200} disabled={!!saved} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>}
        <PhotoPick of={picture} label={t.addPhoto} t={t} />
        {error && <p className="go-error" role="alert">{say(t, lang, error)}</p>}
        <button className="go-button" disabled={!ready || busy}>{busy ? t.saving : t.save}</button>
        <button type="button" className="dr-no" disabled={busy} onClick={onClose}>{saved ? t.withoutPhoto : t.back}</button>
      </form>
    </Modal>
  );
}
