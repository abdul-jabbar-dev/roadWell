// Choose a plan and see what it costs. The server works out every sum; here it is only asked and shown.
import { useEffect, useState } from 'react';
import { api } from './api.js';
import { taka } from './money.js';
import { PLAN, BILLING as W } from './billingWords.js';

/** `b`: the billing of the customer. `path`: where to ask. onPick hears { wish, quote, code } each time: quote is null while there is none, `code` says why not. Another `turn` asks again. */
export default function PlanPicker({ b, plans, path, onPick, turn = 0 }) {
  const [kind, setKind] = useState('monthly'), [days, setDays] = useState(7), [buses, setBuses] = useState(b.maxBuses), [more, setMore] = useState(1);
  const [quote, setQuote] = useState(null), [err, setErr] = useState('');
  const adding = kind === 'add', wish = adding ? { kind, buses: Number(more) } : { plan: kind, buses: Number(buses), ...(kind !== 'monthly' && { days: Number(days) }) };
  const ask = new URLSearchParams(wish).toString(), priced = kind !== 'enterprise' || b.agreedPrice != null;

  useEffect(() => {
    let gone = false;
    setQuote(null); setErr(''); onPick?.({ wish, quote: null });
    if (!priced || [wish.buses, wish.days ?? 1].some((n) => !Number.isInteger(n) || n < 1)) return undefined;
    const clock = setTimeout(() => api(`${path}?${ask}`).then((q) => { if (!gone) { setQuote(q); onPick?.({ wish, quote: q }); } }, (e) => { if (!gone) { setErr(e.message); onPick?.({ wish, quote: null, code: e.code }); } }), 300); // not for each key
    return () => { gone = true; clearTimeout(clock); };
  }, [ask, path, priced, turn]); // eslint-disable-line react-hooks/exhaustive-deps

  const number = (label, value, set, max) => <label>{label}<input type="number" inputMode="numeric" min={1} max={max} value={value} onChange={(e) => set(e.target.value)} required /></label>;
  return (
    <>
      <div className="row wrap">
        <label>{W.plan}<select value={kind} onChange={(e) => setKind(e.target.value)}>{[...Object.keys(plans), ...(b.state === 'paid' && b.plan ? ['add'] : [])].map((k) => <option key={k} value={k}>{PLAN[k]}</option>)}</select></label>
        {!adding && kind !== 'monthly' && number(W.days, days, setDays, plans[kind].maxDays)}
        {adding ? number(W.more, more, setMore) : number(W.buses, buses, setBuses)}
      </div>
      <p className="muted small">{W.rule[kind](plans[adding ? b.plan : kind])}</p>
      {err && <div className="error" role="alert">{err}</div>}
      {quote && (
        <div className="summary" role="status">
          {quote.lines.map((l) => <span key={l.kind} className="setting"><span>{W.line(l)}</span><span>{l.amount < 0 ? `− ${taka(-l.amount)}` : taka(l.amount)}</span></span>)}
          <strong className="setting"><span>{W.total}</span><span>{taka(quote.amount)}</span></strong>
        </div>
      )}
    </>
  );
}
