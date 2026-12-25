// Somebody without an organization starts their own, with a free trial, and becomes its admin.
import { useEffect, useState } from 'react';
import { api } from './api.js';
import BasePicker from './BasePicker.jsx';
import { BILLING as W } from './billingWords.js';

export default function StartOrg({ onDone, onCancel }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [trade, setTrade] = useState('');
  const [free, setFree] = useState(null);
  useEffect(() => { api('/config').then((c) => setFree(c.trialDays)).catch(() => {}); }, []);
  const [baseName, setBaseName] = useState('');
  const [at, setAt] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (!at) return setErr('Click the map where your main location is.');
    setErr(''); setBusy(true);
    try {
      await api('/orgs', { method: 'POST', body: { name, phone, trade_license: trade.trim() || null, base: { name: baseName, ...at } } });
      await onDone();
    } catch (e2) { setErr(e2.message); setBusy(false); }
  }

  return (
    <div className="page wide-page">
      <h2 className="page-title">Start your organization</h2>
      <form className="card builder" onSubmit={submit}>
        <span>{free && `${W.freeDays(free)} `}You become the admin and add the buses, drivers and riders.</span>
        <div className="row wrap">
          <label>Organization<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Company, academy, school or other" required minLength={2} maxLength={120} autoFocus /></label>
          <label>Your mobile number<input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01712345678" required maxLength={30} autoComplete="tel" /></label>
          <label>{W.trade}<input value={trade} onChange={(e) => setTrade(e.target.value)} placeholder={W.optional} maxLength={40} /></label>
        </div>
        <BasePicker name={baseName} setName={setBaseName} at={at} setAt={setAt} />
        {err && <div className="error" role="alert">{err}</div>}
        <div className="row"><button disabled={busy}>{busy ? 'Please wait…' : 'Start free trial'}</button><button type="button" className="ghost" onClick={onCancel}>Back</button></div>
      </form>
    </div>
  );
}
