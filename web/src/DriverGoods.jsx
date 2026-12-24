// The goods in a parcel, for its driver: the list on the card, and counting them, once when they get on and once with the receiver.
import { useEffect, useState } from 'react';
import Modal from './Modal.jsx';
import { usePhoto, PhotoPick } from './DriverPhoto.jsx';
import { numberIn, plainDigits } from './guestWords.js';
import { troubleOf, say, unitFor } from './driverWords.js';

const pictures = new Map(); // id -> its address, while the page is open: a picture never changes
function Thumb({ parcel, item, send, t }) {
  const [url, setUrl] = useState(null);
  const [big, setBig] = useState(false);
  const { photo, name } = item;
  useEffect(() => {
    let current = true;
    if (!photo) return;
    if (!pictures.has(photo)) pictures.set(photo, send(`parcels/${parcel}/pictures/${photo}`, { picture: true }).catch((e) => { pictures.delete(photo); throw e; }));
    pictures.get(photo).then((u) => current && setUrl(u), () => {});
    return () => { current = false; };
  }, [parcel, photo, send]);
  if (!url) return null;
  return <><button type="button" className="dr-thumb" aria-label={`${name}: ${t.seePhoto}`} onClick={() => setBig(true)}><img src={url} alt="" /></button>{big && <Modal title={name} onClose={() => setBig(false)}><img className="proof-pic" src={url} alt={name} /></Modal>}</>;
}

const amount = (lang, t, n, unit) => `${numberIn(lang, n)} ${unitFor(t.units, unit, n)}`;
/** '2 cartons less', or nothing. */
const Gap = ({ n, of, unit, t, lang }) => (n === of ? null : <em className="dr-gap">{amount(lang, t, Math.abs(n - of), unit)} {n < of ? t.fewer : t.extra}</em>);

/** On the card. After counting it shows what is really there. */
export const GoodsList = ({ p, send, t, lang }) => (
  <ul className="dr-goods">{p.items.map((i) => (
    <li key={i.id}><Thumb parcel={p.id} item={i} send={send} t={t} /><span>{i.name}{i.loaded != null && <Gap n={i.loaded} of={i.qty} unit={i.unit} t={t} lang={lang} />}</span><b>{amount(lang, t, i.loaded ?? i.qty, i.unit)}</b></li>
  ))}</ul>
);

/** The numbers while they are counted. They start as they should be, so that nothing has to be written when all is right. */
export function useCount(items, step) {
  const want = (i) => (step === 'received' ? i.loaded ?? i.qty : i.qty);
  const [n, setN] = useState(() => Object.fromEntries(items.map((i) => [i.id, String(step === 'loaded' ? i.loaded ?? i.qty : want(i))])));
  const number = (i) => (n[i.id] === '' ? NaN : Number(n[i.id])), ready = items.every((i) => Number.isFinite(number(i)));
  return { n, want, ready, off: ready && items.some((i) => number(i) !== want(i)), set: (id, value) => setN((now) => ({ ...now, [id]: value })), list: () => items.map((i) => ({ id: i.id, n: number(i) })) };
}
export const CountLines = ({ p, count, disabled, send, t, lang }) => (
  <ul className="dr-goods counting">{p.items.map((i) => {
    const text = count.n[i.id], now = Number(text) || 0, want = count.want(i), dot = i.unit === 'kg' || !Number.isInteger(i.qty);
    const step = (by) => count.set(i.id, String(Math.max(0, Math.round((now + by) * 10) / 10)));
    return (
      <li key={i.id} className={text !== '' && now !== want ? 'off' : ''}>
        <Thumb parcel={p.id} item={i} send={send} t={t} />
        <span>{i.name}<small>{amount(lang, t, want, i.unit)}</small>{text !== '' && <Gap n={now} of={want} unit={i.unit} t={t} lang={lang} />}</span>
        <div className="dr-step">
          <button type="button" aria-label={`${i.name}: ${t.oneLess}`} disabled={disabled || now <= 0} onClick={() => step(-1)}>−</button>
          <input aria-label={i.name} inputMode={dot ? 'decimal' : 'numeric'} autoComplete="off" maxLength={7} disabled={disabled} value={dot || text === '' ? text : numberIn(lang, text)} onChange={(e) => count.set(i.id, plainDigits(e.target.value).replace(dot ? /[^\d.]/g : /\D/g, ''))} />
          <button type="button" aria-label={`${i.name}: ${t.oneMore}`} disabled={disabled} onClick={() => step(1)}>+</button>
        </div>
      </li>
    );
  })}</ul>
);
/** Only when a count differs: what happened, in words or in a picture. */
export const WhatHappened = ({ note, setNote, photo, disabled, t }) => (
  <>
    <label>{t.whatHappened}<input value={note} maxLength={200} disabled={disabled} onChange={(e) => setNote(e.target.value)} /></label>
    <PhotoPick of={photo} label={t.goodsPhoto} t={t} />
  </>
);

/** The end of a driver's window: back, and the large button that does it. It stays in sight. */
export const DriverFoot = ({ error, back, onBack, busy, t, lang, children }) => (
  <div className="foot">
    {error && <p className="go-error" role="alert">{say(t, lang, error)}</p>}
    <div className="foot-row"><button type="button" className="dr-no" disabled={busy} onClick={onBack}>{back}</button>{children}</div>
  </div>
);

/** Counting when the goods get on. `onDone`: what is known of the parcel now. */
export function CountGoods({ p, send, t, lang, onClose, onDone }) {
  const count = useCount(p.items, 'loaded');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false); // only the picture is still to be sent
  const photo = usePhoto(setError);
  const done = () => onDone({ loadedAt: Date.now(), items: p.items.map((i) => ({ ...i, loaded: Number(count.n[i.id]) })) });
  async function submit(e) {
    e.preventDefault();
    if (!count.ready || busy) return;
    setBusy(true); setError('');
    let safe = saved;
    try {
      if (!safe) { await send(`parcels/${p.id}/count`, { method: 'POST', body: { items: count.list(), note: count.off ? note.trim() : '' } }); safe = true; }
      if (count.off && photo.photo) await send(`parcels/${p.id}/photo/load`, { method: 'POST', body: photo.photo.blob });
      done();
    } catch (e2) { setSaved(safe); setError(safe ? 'countPhotoLeft' : troubleOf(e2)); setBusy(false); }
  }
  return (
    <Modal title={t.countGoods} focus={false} onClose={saved ? done : onClose}>
      <form className="dr-steps" noValidate onSubmit={submit}>
        <CountLines p={p} count={count} disabled={saved} send={send} t={t} lang={lang} />
        {count.off && <WhatHappened note={note} setNote={setNote} photo={photo} disabled={saved} t={t} />}
        <DriverFoot error={error} back={saved ? t.withoutPhoto : t.back} onBack={saved ? done : onClose} busy={busy} t={t} lang={lang}>
          <button className={`go-button${count.off ? ' warn' : ''}`} disabled={!count.ready || busy}>{busy ? t.saving : count.off ? t.saveOff : `✓ ${t.allRight}`}</button>
        </DriverFoot>
      </form>
    </Modal>
  );
}
