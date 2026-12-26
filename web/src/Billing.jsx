import { useEffect, useState } from 'react';
import { api } from './api.js';
import { useFiles, FileList, SendPaper } from './media.jsx';
import Table from './Table.jsx';
import PlanPicker from './PlanPicker.jsx';
import VehiclePlaces from './VehiclePlaces.jsx';
import { taka, METHODS, day, lastDay, STATE, reminder, trialThen } from './money.js';
import { PLAN, PLACES, BILLING as W } from './billingWords.js';
import { dayRules } from './billingWords.js';

export const paymentColumns = [
  { key: 'at', label: 'Received', cell: (p) => day(p.at) },
  { key: 'amount', label: 'Amount', cell: (p) => <strong>{taka(p.amount)}</strong> },
  { key: 'method', label: 'Paid by', value: (p) => METHODS[p.method] },
  { key: 'reference', label: 'Transaction' },
  { key: 'from', label: 'For', cell: (p) => `${day(p.from)} – ${lastDay(p.until)}` },
  { key: 'buses', label: 'Buses', cell: (p) => (p.kind === 'add' ? `+${p.buses}` : p.buses) },
  { key: 'plan', label: 'Plan', value: (p) => PLAN[p.plan] ?? '', cell: (p) => PLAN[p.plan] ?? '—' },
];
export const paymentPhone = { title: 'amount', end: 'at', line: ['method', 'from'] };

/** What a customer's admin sees: the plan, what to pay, and what was paid. Also shown when the service has stopped. */
export default function Billing() {
  const [b, setB] = useState(null);
  const [err, setErr] = useState('');
  const [few, setFew] = useState(false), [wish, setWish] = useState(null), [turn, setTurn] = useState(0); // the wished plan is too small for the active vehicles
  const receipts = useFiles('receipt');
  useEffect(() => { api('/admin/billing').then(setB).catch((e) => setErr(e.message)); }, []);
  if (err) return <div className="error">{err}</div>;
  if (!b) return <p className="muted">Loading…</p>;
  const [tone, label] = STATE[b.state], note = reminder(b);
  return (
    <>
      {note && <div className={b.state === 'expired' ? 'error' : 'summary'} role="status">{note}</div>}
      {trialThen(b) && <div className="summary">{trialThen(b)}</div>}
      <div className="figures">
        <div><span>Plan</span><strong><span className={`pill ${tone}`}>{label}</span></strong>{W.runs(b) && <small>{W.runs(b)}</small>}</div>
        <div><span>{b.state === 'trial' || b.state === 'paid' ? 'Runs until' : 'Ended on'}</span><strong>{lastDay(b.until)}</strong></div>
        <div><span>Buses in the plan</span><strong>{b.maxBuses}</strong>{W.upTo(b) && <small>{W.upTo(b)}</small>}</div>
      </div>
      <section className="box builder"><h2>{W.title}</h2><PlanPicker b={b} plans={b.plans} path="/admin/billing/quote" turn={turn} onPick={({ wish: w, quote, code }) => { setWish(w); if (quote || code) setFew(code === 'too_few_buses'); }} /></section>
      <section className="box"><h2>Day plan rules</h2><ul>{dayRules(b.tripOverrunHours).map((r) => <li key={r}>{r}</li>)}</ul></section>
      {few && <VehiclePlaces onDone={() => setTurn((n) => n + 1)} />}
      <section className="box"><h2>{W.perDay}</h2>
        {Object.entries(b.plans).map(([k, p]) => <p key={k}><strong>{PLAN[k]}</strong> {W.rates(p)}{p.offer ? `, ${taka(p.offer)} off` : ''}<br /><span className="muted small">{W.rule[k](p)}</span></p>)}
        <p className="muted small">{W.all}</p>
        <p className="muted small">{PLACES.rule}</p>
      </section>
      <div className="summary"><strong>How to pay</strong><span className="pay-to">{b.payTo ?? 'Contact Bahonix for the payment details.'}</span><span className="muted small">Send us the receipt below afterwards.</span></div>
      <section className="box"><h2>Send a receipt</h2><p className="muted">A screenshot of the payment. We look at it and extend your plan.</p>
        {wish && <p className="summary">{W.payingFor(wish)}</p>}
        <SendPaper kind="receipt" extra={wish} label="Transaction ID" hint={b.payTo && W.confirm(b.payTo)} button="Send receipt" onDone={receipts.reload} />
        {receipts.error && <div className="error" role="alert">{receipts.error}</div>}
        <FileList files={receipts.list} />
      </section>
      <Table rows={b.payments} rowKey={(p) => p.id} empty="No payments yet." columns={paymentColumns} phone={paymentPhone} />
    </>
  );
}
