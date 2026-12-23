// Holidays and shifts, of one branch or of the whole organization.
import { useState } from 'react';
import { api, fmtTime } from './api.js';
import { useGet } from './useGet.js';
import { dayOf } from './DayPicker.jsx';

const WHAT = {
  holidays: { title: 'Holidays', text: 'Schedules make no trips on these days.', first: 'date', label: 'Date', type: 'date', show: (x) => new Date(`${x.date}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }), example: 'Victory Day', none: 'No holiday ahead.' },
  shifts: { title: 'Shifts', text: 'When work or classes start. Reports show which bus will be late for it.', first: 'starts', label: 'Starts at', type: 'time', show: (x) => fmtTime(new Date(`2000-01-01T${x.starts}:00`)), example: 'Day shift', none: 'No shift yet.' },
};
export default function Calendar({ kind, branch = null }) {
  const w = WHAT[kind];
  const { data, error, setError, reload } = useGet('/admin/planning');
  const [first, setFirst] = useState('');
  const [name, setName] = useState('');
  const act = async (fn) => { setError(''); try { await fn(); await reload(); return true; } catch (e) { setError(e.message); return false; } };
  const items = (data?.[kind] ?? []).filter((x) => x.branchId == null || x.branchId === branch);
  return (
    <section className="box">
      <h2>{w.title}</h2><p className="muted">{w.text}</p>
      {error && <div className="error" role="alert">{error}</div>}
      {data && !items.length && <p>{w.none}</p>}
      {items.map((x) => <div className="need" key={x.id}><div><strong>{x.name}</strong><span>{w.show(x)}{branch && x.branchId == null ? ' · whole organization' : ''}</span></div>{x.branchId === branch && <button className="ghost small" aria-label={`Delete ${x.name}`} onClick={() => act(() => api(`/admin/${kind}/${x.id}`, { method: 'DELETE' }))}>✕</button>}</div>)}
      <form className="add" onSubmit={async (e) => { e.preventDefault(); if (await act(() => api(`/admin/${kind}`, { method: 'POST', body: { [w.first]: first, name, branch_id: branch } }))) { setFirst(''); setName(''); } }}>
        <label>Name<input value={name} onChange={(e) => setName(e.target.value)} placeholder={w.example} required maxLength={60} /></label>
        <label>{w.label}<input type={w.type} min={w.type === 'date' ? dayOf(Date.now()) : undefined} value={first} onChange={(e) => setFirst(e.target.value)} required /></label><button>Add</button>
      </form>
    </section>
  );
}
