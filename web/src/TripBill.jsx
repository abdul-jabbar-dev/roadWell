// The small bill of one trip: what the driver wrote on the way, what the office added, and the sum.
import { useState } from 'react';
import { api, fmtTime } from './api.js';
import { useGet } from './useGet.js';
import { taka } from './load.jsx';
import { dayOf, dayTitle } from './DayPicker.jsx';
import ConfirmModal from './ConfirmModal.jsx';
import { COST, Receipt, Spend } from './Fleet.jsx';

const inWords = (b) => [`Trip ${b.id}: ${b.name ?? 'no fixed route'}`, `${dayTitle(dayOf(b.startAt))}, ${fmtTime(b.startAt)}`, `${b.bus}, ${b.driver}`, '',
  ...b.lines.map((x) => `${COST[x.kind]}${x.litres ? ` ${x.litres} litres` : ''}${x.note ? ` (${x.note})` : ''}: ${taka(x.amount)}`), `Total: ${taka(b.total)}`].join('\n');

export default function TripBill({ id }) {
  const { data: b, error, setError, reload } = useGet(`/admin/trips/${id}/bill`, 60_000);
  const [adding, setAdding] = useState(false), [ask, setAsk] = useState(null), [copied, setCopied] = useState(false);
  const send = async () => {
    try { if (navigator.share) await navigator.share({ text: inWords(b) }); else { await navigator.clipboard.writeText(inWords(b)); setCopied(true); } } catch (e) { if (e.name !== 'AbortError') setError('The bill could not be sent from here.'); }
  };
  const remove = async () => {
    const [kind, no] = ask.key.split('-');
    try { await api(`/admin/${kind === 'fuel' ? 'fuel' : 'costs'}/${no}`, { method: 'DELETE' }); await reload(); } catch (e) { setError(e.message); }
    setAsk(null);
  };
  return (
    <section className="box bill">
      <header><h2>Bill of this trip</h2>{b?.lines.length > 0 && <button className="ghost small" onClick={send}>{copied ? 'Copied' : 'Share'}</button>}</header>
      {error && <div className="error" role="alert">{error}</div>}
      {b && !b.lines.length && <p className="muted">Nothing is written down yet. The driver does it on their own page, or you add it here.</p>}
      {b?.lines.length > 0 && <ul>
        {b.lines.map((x) => <li key={x.key}>
          <span><strong>{COST[x.kind]}</strong><small>{[x.litres && `${x.litres} litres`, x.note, x.by].filter(Boolean).join(', ')}</small></span>
          {x.file && <Receipt id={x.file} title={`${COST[x.kind]}, ${taka(x.amount)}`} />}<b>{taka(x.amount)}</b>
          <button className="ghost small" aria-label={`Delete ${COST[x.kind]}, ${taka(x.amount)}`} onClick={() => setAsk(x)}>✕</button>
        </li>)}
        <li className="sum"><span>Total</span><b>{taka(b.total)}</b><i /></li>
      </ul>}
      {b && <button className="ghost" onClick={() => setAdding(true)}>Add a cost</button>}
      {adding && <Spend title="Add a cost to this trip" trip={b} onClose={() => setAdding(false)} onDone={() => { setAdding(false); setCopied(false); reload(); }} />}
      <ConfirmModal open={!!ask} title={`Delete ${taka(ask?.amount ?? 0)} for ${COST[ask?.kind]?.toLowerCase()}?`} message="The bill counts again without it." onCancel={() => setAsk(null)} onConfirm={remove} />
    </section>
  );
}
