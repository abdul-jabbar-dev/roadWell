// For us: one customer's plan, trial and payments.
import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { useFiles, FileList } from './media.jsx';
import Table from './Table.jsx';
import PlanPicker from './PlanPicker.jsx';
import { BILLING as W } from './billingWords.js';
import { paymentColumns, paymentPhone } from './Billing.jsx';
import { taka, METHODS, lastDay } from './money.js';

export default function Account({ o, change, reload, confirm }) {
  const b = o.billing;
  const [payments, setPayments] = useState([]);
  const [plans, setPlans] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [trial, setTrial] = useState(30);
  const [picked, setPicked] = useState({});
  const [f, setF] = useState({ method: 'bkash', reference: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const free = f.method === 'free', { wish, quote } = picked;

  useEffect(() => { api('/config').then((c) => setPlans(c.plans)).catch((e) => setErr(e.message)); }, []);
  const load = useCallback(() => api(`/super/orgs/${o.id}/payments`).then(setPayments).catch((e) => setErr(e.message)), [o.id]);
  useEffect(() => { load(); }, [load]);
  const act = async (fn) => {
    setErr(''); setBusy(true);
    try { await fn(); } catch (e) { setErr(e.message); }
    await Promise.all([load(), reload()]);
    setBusy(false);
  };
  const pay = (e) => {
    e.preventDefault();
    act(async () => {
      await api(`/super/orgs/${o.id}/payments`, { method: 'POST', body: { ...wish, after: b.until, have: b.maxBuses, method: f.method, reference: f.reference } });
      setF({ ...f, reference: '' });
    });
  };
  const last = payments[0];
  const receipts = useFiles('receipt', { org: o.id });

  return (
    <div className="account">
      {err && <div className="error">{err}</div>}
      <form onSubmit={pay} aria-label={`Payment of ${o.name}`}>
        {plans && <PlanPicker key={`${b.until}:${b.maxBuses}:${b.agreedPrice}`} b={b} plans={plans} path={`/super/orgs/${o.id}/quote`} onPick={setPicked} />}
        <div className="row wrap">
          <label>Paid by<select value={f.method} onChange={set('method')}>{Object.entries(METHODS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
          {!free && <label>Transaction ID<input value={f.reference} onChange={set('reference')} maxLength={80} required={f.method !== 'cash'} /></label>}
          <button disabled={busy || !quote}>{free ? W.giveFree : `Record ${quote ? taka(quote.amount) : ''}`}</button>
        </div>
      </form>
      <div className="row wrap">
        <Own label={W.phone} value={o.trialPhone} save={(phone) => change(o, { phone })} />
        <Own label={W.trade} value={o.tradeLicense} save={(trade_license) => change(o, { trade_license })} />
        <Own label={W.agreed} type="number" min={1} max={1000} value={b.agreedPrice} save={(v) => change(o, { price_per_day: v == null ? null : Number(v) })} />
        {!payments.length && (
          <form className="limit" onSubmit={(e) => { e.preventDefault(); change(o, { trial_days: Number(trial) }); }}>
            Trial <input type="number" min={0} max={365} value={trial} onChange={(e) => setTrial(e.target.value)} aria-label={`Trial days of ${o.name}`} required /> days from today <button className="small ghost">Set</button>
          </form>
        )}
      </div>
      {receipts.list.length > 0 && <><h3>Receipts they sent</h3><FileList files={receipts.list} /></>}
      <Table rows={payments} rowKey={(p) => p.id} phone={paymentPhone} empty="No payments yet." columns={[...paymentColumns, { key: 'x', label: '', cell: (p) => p === last && <button className="ghost small" disabled={busy} onClick={() => confirm(`Remove the payment of ${taka(p.amount)}? ${o.name} loses the time until ${lastDay(p.until)}.`, 'Remove', () => act(() => api(`/super/orgs/${o.id}/payments/${p.id}`, { method: 'DELETE' })))}>Remove</button> }]} />
    </div>
  );
}

/** One thing we know of this customer, with a button to save it when it was changed. Empty takes it away. */
function Own({ label, value, save, ...rest }) {
  const [v, setV] = useState(value ?? '');
  return (
    <form className="row" onSubmit={(e) => { e.preventDefault(); save(String(v).trim() || null); }}>
      <label>{label}<input value={v} onChange={(e) => setV(e.target.value)} maxLength={40} {...rest} /></label>
      {String(v) !== String(value ?? '') && <button className="small">Save</button>}
    </form>
  );
}
