// For us: one customer's price, trial and payments.
import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { useFiles, FileList } from './media.jsx';
import Table from './Table.jsx';
import { paymentColumns, paymentPhone } from './Billing.jsx';
import { taka, METHODS, lastDay } from './money.js';

export default function Account({ o, change, reload, confirm }) {
  const b = o.billing;
  const [payments, setPayments] = useState([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [price, setPrice] = useState(b.pricePerBus);
  const [trial, setTrial] = useState(30);
  const blank = { months: 1, method: 'bkash', reference: '', amount: '' };
  const [f, setF] = useState(blank);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const due = b.monthly * Number(f.months), free = f.method === 'free';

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
      await api(`/super/orgs/${o.id}/payments`, { method: 'POST', body: { after: b.until, months: Number(f.months), method: f.method, amount: free ? 0 : Number(f.amount || due), reference: f.reference } });
      setF(blank);
    });
  };
  const last = payments[0];
  const receipts = useFiles('receipt', { org: o.id });

  return (
    <div className="account">
      {err && <div className="error">{err}</div>}
      <form className="row wrap" onSubmit={pay} aria-label={`Payment of ${o.name}`}>
        <label>Months<input type="number" min={1} max={36} value={f.months} onChange={set('months')} required /></label>
        <label>Paid by<select value={f.method} onChange={set('method')}>{Object.entries(METHODS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        {!free && <label>Amount (৳)<input type="number" min={1} step={1} placeholder={due} value={f.amount} onChange={set('amount')} required={!due} /></label>}
        {!free && <label>Transaction ID<input value={f.reference} onChange={set('reference')} maxLength={80} required={f.method !== 'cash'} /></label>}
        <button disabled={busy}>{free ? 'Give free months' : `Record ${taka(f.amount || due)}`}</button>
      </form>
      <div className="row wrap">
        <form className="limit" onSubmit={(e) => { e.preventDefault(); change(o, { price_per_bus: Number(price) }); }}>
          Price ৳<input type="number" min={0} max={100000} value={price} onChange={(e) => setPrice(e.target.value)} aria-label={`Price per bus of ${o.name}`} required /> per bus a month
          {Number(price) !== b.pricePerBus && <button className="small">Save</button>}
        </form>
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
