// Which vehicles take a place in the plan. A deactivated one keeps its history and is in no other list.
import { useState } from 'react';
import { api } from './api.js';
import { useGet } from './useGet.js';
import { PLACES as W } from './billingWords.js';
import BusLimit from './BusLimit.jsx';

/** The refusals that the window for a full plan answers. */
export const isFull = (e) => e.code === 'bus_limit' || e.code === 'swap_used';

export const setActive = (id, active) => api(`/admin/buses/${id}/active`, { method: 'PUT', body: { active } });

/** The active vehicles, to deactivate some, or with `off` the deactivated ones. Shows nothing when there are none. `inPlace`: only those of the branch on the screen. */
export default function VehiclePlaces({ off = false, inPlace = () => true, onDone }) {
  const { data, reload } = useGet('/admin/vehicles');
  const [busy, setBusy] = useState(null), [err, setErr] = useState(''), [full, setFull] = useState(null);
  const list = (data ?? []).filter((v) => v.off === off && inPlace(v.branchId));
  async function change(v) {
    setBusy(v.id); setErr('');
    try { await setActive(v.id, off); await Promise.all([reload(), onDone?.()]); } catch (e) { if (off && isFull(e)) setFull(v.id); else setErr(e.message); }
    setBusy(null);
  }
  if (!list.length && !err) return null;
  return (
    <section className="box">
      <h2>{off ? W.off : W.active} ({list.length})</h2>
      <p className="muted small">{off ? W.offMore : W.activeMore}</p>
      {err && <div className="error" role="alert">{err}</div>}
      {full && <BusLimit first={full} onClose={() => setFull(null)} onDone={async () => { await Promise.all([reload(), onDone?.()]); }} />}
      {list.map((v) => (
        <div className="need" key={v.id}>
          <div><strong>{v.name}</strong><span>{v.plate}</span></div>
          <button className="ghost small" disabled={busy != null} aria-label={`${off ? W.activate : W.deactivate} ${v.name}`} onClick={() => change(v)}>{off ? W.activate : W.deactivate}</button>
        </div>
      ))}
    </section>
  );
}
