// For the driver of a trip with parcels: one card for each, and one small form to hand it over.
import { useCallback, useEffect, useState } from 'react';
import { api, picture } from './api.js';
import { useLiveSteady } from './useLiveBuses.jsx';
import { useOrg } from './brand.js';
import Modal from './Modal.jsx';
import { numberIn, takaIn, plainDigits } from './guestWords.js';
import { troubleOf, say } from './driverWords.js';
import { GoodsList, CountGoods, CountLines, DriverFoot, WhatHappened, useCount } from './DriverGoods.jsx';
import { usePhoto } from './DriverPhoto.jsx';

// The office reads the reason in English; the driver sees a picture and their own words.
const REASONS = [['nobodyHome', '🚪', 'Nobody home'], ['noAnswer', '📵', 'Phone not answered'], ['noAddress', '📍', 'Address not found'], ['refused', '✋', 'Receiver refused']];
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The parcels of this driver. `left`: still to hand over, also after the trip, because it ends by itself on arrival.
 * Those that go to a stop of the trip come in its order.
 */
export function useMyParcels(tripId, stops) {
  const { cargo, connected } = useLiveSteady();
  return useParcels(tripId, stops, (ids) => ids.map((id) => cargo[id] ?? 0).join(), connected, account); // not for the parcels of others
}
/** How a driver with an account talks to the server. `options.picture`: the answer is the address of a picture. */
export const account = (path, options) => (options?.picture ? picture(`/driver/${path}`) : api(`/driver/${path}`, options));
/** `news(trip ids)`: something that changes when their parcels do. `connected`: it will be told. `send`: how this driver talks to the server; always the same function. */
export function useParcels(tripId, stops, news, connected, send) {
  const [all, setAll] = useState([]);
  const [loaded, setLoaded] = useState(null); // null while the first answer is awaited, false when it failed, true once a list came
  const load = useCallback(() => send('parcels').then((list) => { setAll(list); setLoaded(true); }).catch(() => setLoaded((was) => was || false)), [send]); // the next message or reconnect asks again
  const mine = news([...new Set([tripId, ...all.map((p) => p.tripId)])].filter(Boolean).sort());
  useEffect(() => { load(); }, [load, mine, tripId, connected]);
  // Shown at once. The server tells everybody that the parcel changed, and then the list is asked for; without that message we ask now.
  const settle = (id, now) => { setAll((list) => list.map((p) => (p.id === id ? { ...p, now: true, ...now } : p))); if (!connected) load(); };
  const place = (p) => { const i = stops.findIndex((s) => same(s.name, p.dropoff)); return i < 0 ? stops.length : i; };
  const left = all.filter((p) => p.status === 'on_trip').sort((a, b) => place(a) - place(b) || a.id - b.id), failed = all.filter((p) => p.status === 'failed');
  const trips = new Set([...left, ...failed].map((p) => p.tripId)); // the count goes on after the trip, until its last parcel is gone
  return { left, failed, done: all.filter((p) => p.status === 'delivered' && (p.now || trips.has(p.tripId))).length, cash: all.reduce((sum, p) => sum + (p.status === 'delivered' ? p.cashTaken ?? 0 : 0), 0), loaded, load, settle, send };
}

export default function DriverParcels({ mine, stops, next, t, lang }) {
  const { left, failed, done, cash, loaded, load, settle, send } = mine;
  const [open, setOpen] = useState(null); // the card that is open; at first the one on top
  const [giving, setGiving] = useState(null);
  const [counting, setCounting] = useState(null);
  const shown = left.some((p) => p.id === open) || failed.some((p) => p.id === open) ? open : left[0]?.id;
  const total = left.length + failed.length + done, n = (x) => numberIn(lang, x);
  const card = (p) => <Card key={p.id} p={p} open={p.id === shown} onOpen={() => setOpen(p.id)} onGive={() => setGiving(p)} onCount={() => setCounting(p)} stop={stops.find((s) => same(s.name, p.dropoff))} near={!!next && same(next.name, p.dropoff)} settle={settle} send={send} t={t} lang={lang} />;
  return (
    <>
      {cash > 0 && <section className="dr-card dr-cash"><span>💵 {t.cash}<small>{t.cashMore}</small></span><strong>{takaIn(lang, cash)}</strong></section>}
      {total > 0 && <div className="dr-progress"><strong>{n(done)} / {n(total)}</strong> {t.delivered}<progress value={done} max={total} /></div>}
      {!total && loaded === null && <section className="dr-card dr-empty"><strong>{t.parcelsLoading}</strong></section>}
      {!total && loaded === false && <section className="dr-card dr-empty" role="alert"><strong>{t.parcelsFailed}</strong><span>{t.parcelsFailedMore}</span></section>}
      {!total && loaded === true && <section className="dr-card dr-empty"><strong>{t.noParcels}</strong><span>{t.noParcelsMore}</span></section>}
      {total > 0 && !left.length && !failed.length && <section className="dr-card dr-empty good"><strong>✓ {t.allDone}</strong></section>}
      {left.map(card)}
      {failed.length > 0 && <h3 className="dr-head">✕ {t.failedOnes}</h3>}
      {failed.map(card)}
      {counting && <CountGoods key={counting.id} p={counting} send={send} t={t} lang={lang} onClose={() => setCounting(null)} onDone={(now) => { settle(counting.id, { now: counting.now, ...now }); setCounting(null); }} />}
      {giving && <Give key={giving.id} p={giving} send={send} t={t} lang={lang} onClose={() => { setGiving(null); load(); }} onDone={(cash) => { navigator.vibrate?.(150); settle(giving.id, { status: 'delivered', cashTaken: cash }); setGiving(null); }} />}
    </>
  );
}

function Card({ p, open, onOpen, onGive, onCount, stop, near, settle, send, t, lang }) {
  const [asking, setAsking] = useState(false);
  const [other, setOther] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fail = async (reason) => {
    setBusy(true); setError('');
    try { await send(`parcels/${p.id}/failed`, { method: 'POST', body: { reason } }); setAsking(false); setOther(null); settle(p.id, { status: 'failed', note: reason }); } catch (e) { setError(troubleOf(e)); }
    setBusy(false);
  };
  // A stop of the trip has a point on the map; any other address is searched for as it is written.
  const way = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(stop ? `${stop.lat},${stop.lng}` : p.dropoff)}`;
  const known = REASONS.find((r) => r[2] === p.note);
  const toCount = p.items.length > 0 && !p.loadedAt; // first what gets on, then what is handed over
  const asks = [p.cod > 0 && `💵 ${takaIn(lang, p.cod)} ${t.take}`, p.needsCode && '🔑'].filter(Boolean);
  if (!open) return <button className="dr-card dr-row" onClick={onOpen}><b>#{p.id}</b><span><strong>{p.dropoff}</strong><small>{p.item}</small></span>{p.cod > 0 && <em>{takaIn(lang, p.cod)}</em>}<i aria-hidden="true">›</i></button>;
  return (
    <section className="dr-card dr-parcel" aria-label={`#${p.id} ${p.item}`}>
      <div className="dr-label"><b>#{p.id}</b> {p.item} · {numberIn(lang, p.weightKg)} {t.kg}{near && <mark>{t.nearNext}</mark>}</div>
      <h2>📍 {p.dropoff}</h2>
      <p>👤 {p.receiverName}</p>
      {toCount && <p>{t.pickUp}: <strong>{p.pickup}</strong></p>}
      {p.items.length > 0 && <GoodsList p={p} send={send} t={t} lang={lang} />}
      {asks.length > 0 && <p className="dr-asks">{asks.map((a) => <span key={a}>{a}</span>)}</p>}
      {p.status === 'failed' && <p className="go-note">✕ {known ? `${known[1]} ${t[known[0]]}` : p.note}</p>}
      {p.locked && <p className="go-error">{t.locked}</p>}
      <div className="dr-two">{p.receiverPhone && <a href={`tel:${p.receiverPhone.replace(/[^\d+]/g, '')}`}>📞 {t.call}</a>}<a href={way} target="_blank" rel="noreferrer">🧭 {t.way}</a></div>
      {asking ? <div className="dr-why">
        <strong>{t.why}</strong>
        <div className="dr-reasons">{REASONS.map(([k, icon, text]) => <button key={k} className="go-tell" disabled={busy} onClick={() => fail(text)}><span aria-hidden="true">{icon}</span>{t[k]}</button>)}</div>
        {other == null ? <button className="dr-no" onClick={() => setOther('')}>{t.otherReason}</button>
          : <form className="dr-other" onSubmit={(e) => { e.preventDefault(); if (other.trim()) fail(other.trim()); }}><input aria-label={t.write} placeholder={t.write} value={other} maxLength={200} onChange={(e) => setOther(e.target.value)} /><button disabled={busy || !other.trim()}>{t.send}</button></form>}
        <button className="dr-no" onClick={() => setAsking(false)}>{t.back}</button>
      </div> : <>
        {toCount ? <button className="go-button" onClick={onCount}>{t.countGoods}</button> : !p.locked && <button className="go-button" onClick={onGive}>{t.give}</button>}
        {p.items.length > 0 && !toCount && <button className="dr-no" onClick={onCount}>{t.countAgain}</button>}
        {p.status !== 'failed' && <button className="dr-no" onClick={() => setAsking(true)}>{t.problem}</button>}
      </>}
      {error && <p className="go-error" role="alert">{say(t, lang, error)}</p>}
    </section>
  );
}

/** The amount and one button. The office can ask for more care with a parcel: then the amount is fixed, and the receiver tells the code. */
function Give({ p, send, t, lang, onClose, onDone }) {
  const { costs } = useOrg() ?? {}, money = p.cod > 0 || (costs && !p.needsCode);
  const [amount, setAmount] = useState(p.cod ? String(p.cod) : '');
  const [code, setCode] = useState('');
  const [other, setOther] = useState(null); // the name, when someone else took it
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const count = useCount(p.items, 'received'), goods = p.items.length > 0;
  const [note, setNote] = useState('');
  const [saved, setSaved] = useState(null); // it is delivered, and only the picture is still to be sent
  const photo = usePhoto(setError);
  const less = p.cod - Number(amount), ready = count.ready && (!p.cod || amount !== '') && (!p.needsCode || code.length === 4) && (other == null || other.trim());
  const digits = (set) => (e) => { setError(''); set(plainDigits(e.target.value).replace(/\D/g, '')); };
  async function submit(e) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true); setError('');
    let safe = saved;
    const paid = p.needsCode ? { cash_taken: p.cod > 0, code } : amount !== '' && (p.cod > 0 || Number(amount) > 0) ? { cash: Number(amount) } : {};
    try {
      if (!safe) {
        await send(`parcels/${p.id}/deliver`, { method: 'POST', body: { received_by: other?.trim() ?? p.receiverName, ...paid, ...(goods && { items: count.list(), note: count.off ? note.trim() : '' }) } });
        safe = { cash: paid.cash ?? (paid.cash_taken ? p.cod : null) };
      }
      if (count.off && photo.photo) await send(`parcels/${p.id}/photo/handover`, { method: 'POST', body: photo.photo.blob });
      onDone(safe.cash);
    } catch (e2) {
      if (e2.code === 'wrong_code') setCode('');
      setSaved(safe); setError(safe ? 'countPhotoLeft' : troubleOf(e2)); setBusy(false);
    }
  }
  return (
    <Modal title={`#${p.id} ${p.item}`} focus={p.needsCode && !goods} onClose={saved ? () => onDone(saved.cash) : onClose}>
      <form className="dr-steps" noValidate onSubmit={submit}>
        <p>👤 {p.receiverName}</p>
        {goods && <><h2>{t.countTogether}</h2><CountLines p={p} count={count} disabled={!!saved} send={send} t={t} lang={lang} />{count.off && <WhatHappened note={note} setNote={setNote} photo={photo} disabled={!!saved} t={t} />}</>}
        {money && !saved && (p.needsCode ? <div><h2>💵 {t.askCash}</h2><p className="dr-money">{takaIn(lang, p.cod)}</p></div>
          : <label><h2>💵 {t.howMuch}{!p.cod && <small> ({t.optional})</small>}</h2><span className="dr-amount">৳<input inputMode="numeric" autoComplete="off" value={numberIn(lang, amount)} maxLength={8} onChange={digits(setAmount)} /></span>
            {p.cod > 0 && amount !== '' && less > 0 && <span className="go-note">{takaIn(lang, less)} {t.lessPaid}</span>}</label>)}
        {p.needsCode && !saved && <label><h2>🔑 {t.askCode}</h2><input className="code" inputMode="numeric" autoComplete="off" value={code} maxLength={4} onChange={digits(setCode)} /></label>}
        {saved ? null : other == null ? <button type="button" className="dr-no" onClick={() => setOther('')}>👥 {t.someoneElse}</button> : <label>{t.theirName}<input value={other} maxLength={80} autoFocus onChange={(e) => setOther(e.target.value)} /></label>}
        <DriverFoot error={error} back={saved ? t.withoutPhoto : t.back} onBack={saved ? () => onDone(saved.cash) : onClose} busy={busy} t={t} lang={lang}>
          <button className="go-button" disabled={!ready || busy}>{busy ? t.saving : saved ? t.sendPhoto : `✓ ${t.done}`}</button>
        </DriverFoot>
      </form>
    </Modal>
  );
}
