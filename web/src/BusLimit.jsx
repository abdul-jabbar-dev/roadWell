// Every place of the plan is taken: choose which vehicles should run. One can take another's place (once a day), or places are
// paid for here, and those vehicles go on when the service has approved the payment.
import { useEffect, useState } from 'react';
import { api } from './api.js';
import { useGet } from './useGet.js';
import Modal from './Modal.jsx';
import { SendPaper } from './media.jsx';
import { taka } from './money.js';
import { LIMIT as W } from './billingWords.js';

/** `first`: the vehicle they wanted to activate. `extra`: new vehicles they wanted to add. */
export default function BusLimit({ first, extra = 0, onClose, onDone }) {
  const { data } = useGet('/admin/vehicles');
  const [b, setB] = useState(undefined); // null: this admin does not pay
  const [picked, setPicked] = useState(first ? [first] : []), [more, setMore] = useState(extra), [out, setOut] = useState('');
  const [quote, setQuote] = useState(null), [no, setNo] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [sent, setSent] = useState(false);
  const places = picked.length + (Number(more) || 0);
  useEffect(() => { api('/admin/billing').then(setB).catch(() => setB(null)); }, []);
  useEffect(() => {
    let gone = false;
    setQuote(null); setNo('');
    if (b && places > 0) api(`/admin/billing/quote?kind=add&buses=${places}`).then((q) => !gone && setQuote(q), (e) => !gone && setNo(e.message));
    return () => { gone = true; };
  }, [b, places]);

  const off = (data ?? []).filter((v) => v.off), active = (data ?? []).filter((v) => !v.off);
  async function swap() {
    setBusy(true); setErr('');
    try { await api(`/admin/buses/${picked[0]}/active`, { method: 'PUT', body: { active: true, instead_of: Number(out) } }); await onDone?.(); onClose(); } catch (e) { setErr(e.message); setBusy(false); }
  }
  const name = (v) => `${v.name} (${v.plate})`;
  return (
    <Modal title={W.title} lead={W.lead} onClose={onClose}>
      {sent ? <p className="summary" role="status">{W.sent}</p> : (
        <>
          {off.map((v) => <label className="check" key={v.id}><input type="checkbox" checked={picked.includes(v.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, v.id] : picked.filter((x) => x !== v.id))} /><span>{name(v)}</span></label>)}
          <label>{W.more}<input type="number" inputMode="numeric" min={0} value={more} onChange={(e) => setMore(e.target.value)} /></label>
          {picked.length === 1 && !Number(more) && (
            <section className="box">
              <h3>{W.swap}</h3><p className="muted small">{W.swapMore}</p>
              <select aria-label={W.out} value={out} onChange={(e) => setOut(e.target.value)}><option value="">{W.out}</option>{active.map((v) => <option key={v.id} value={v.id}>{name(v)}</option>)}</select>
              <button className="ghost" disabled={!out || busy} onClick={swap}>{W.swapGo}</button>
            </section>
          )}
          {err && <div className="error" role="alert">{err}</div>}
          {b === null && <p className="muted">{W.ask}</p>}
          {b && places > 0 && (
            <section className="box">
              <h3>{W.pay}</h3>
              {no && <><div className="error" role="alert">{no}</div><a href="#/billing" onClick={onClose}>{W.billing}</a></>}
              {quote && (
                <>
                  <p className="summary">{W.price(places, quote.days, taka(quote.amount))}</p>
                  <p>{W.to(b.payTo)}</p>
                  <SendPaper kind="receipt" extra={{ kind: 'add', buses: places, ...(picked.length && { vehicles: picked.join(',') }) }} label={W.reference} button={W.send} onDone={async () => setSent(true)} />
                </>
              )}
            </section>
          )}
        </>
      )}
    </Modal>
  );
}
