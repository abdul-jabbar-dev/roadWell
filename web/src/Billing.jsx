import { useEffect, useState } from 'react';
import { api } from './api.js';
import Table from './Table.jsx';
import { taka, METHODS, day, lastDay, STATE, reminder } from './money.js';

export const paymentColumns = [
  { key: 'at', label: 'Received', cell: (p) => day(p.at) },
  { key: 'amount', label: 'Amount', cell: (p) => <strong>{taka(p.amount)}</strong> },
  { key: 'method', label: 'Paid by', value: (p) => METHODS[p.method] },
  { key: 'reference', label: 'Transaction' },
  { key: 'from', label: 'For', cell: (p) => `${day(p.from)} – ${lastDay(p.until)}` },
  { key: 'buses', label: 'Buses' },
];

/** What a customer's admin sees: the plan, what to pay, and what was paid. Also shown when the service has stopped. */
export default function Billing() {
  const [b, setB] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { api('/admin/billing').then(setB).catch((e) => setErr(e.message)); }, []);
  if (err) return <div className="error">{err}</div>;
  if (!b) return <p className="muted">Loading…</p>;
  const [tone, label] = STATE[b.state], note = reminder(b);
  return (
    <>
      {note && <div className={b.state === 'expired' ? 'error' : 'summary'} role="status">{note}</div>}
      <div className="figures">
        <div><span>Plan</span><strong><span className={`pill ${tone}`}>{label}</span></strong></div>
        <div><span>{b.state === 'trial' || b.state === 'paid' ? 'Runs until' : 'Ended on'}</span><strong>{lastDay(b.until)}</strong></div>
        <div><span>Buses in the plan</span><strong>{b.maxBuses}</strong></div>
        <div><span>Per month</span><strong>{taka(b.monthly)}</strong><small>{b.maxBuses} × {taka(b.pricePerBus)}</small></div>
      </div>
      <div className="summary"><strong>How to pay</strong><span className="pay-to">{b.payTo ?? 'Contact Routewell for the payment details.'}</span><span className="muted small">Send us the transaction ID afterwards. For more buses or another plan, contact us too.</span></div>
      <Table rows={b.payments} rowKey={(p) => p.id} empty="No payments yet." columns={paymentColumns} />
    </>
  );
}
