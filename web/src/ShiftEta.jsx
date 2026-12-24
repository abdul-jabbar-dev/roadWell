import { useState } from 'react';
import { api, fmtTime } from './api.js';
import { usePlace, homeBranch } from './place.jsx';
import { useLiveBuses } from './useLiveBuses.jsx';
import { useGet } from './useGet.js';
import { rowsFor, startOfShift } from './shift.js';
import Table from './Table.jsx';

const MIN = 60_000;
const aboard = (bus) => { const s = bus?.trip?.seats; return s ? s.offered - s.free : null; };
const state = (r) => (r.late == null ? (r.trip.endedAt ? ['done', 'Ended by hand'] : ['bad', 'Broken down']) : r.late ? ['wait', `${r.late} min late`] : [r.eta.live || r.eta.sure ? 'ok' : 'plan', r.eta.sure ? 'Arrived' : r.eta.live ? 'On time' : 'Not on the way yet']);

export default function ShiftEta({ go }) {
  const place = usePlace();
  const { board, list } = useLiveBuses();
  const { data, error } = useGet('/admin/planning');
  const [chosen, setChosen] = useState(null);
  const [note, setNote] = useState('');
  const now = Date.now();
  const shifts = (data?.shifts ?? []).filter((s) => s.branchId == null || place.id === 'all' || s.branchId === place.id);
  // The shift that starts next, or that started less than an hour ago.
  const shift = shifts.find((s) => s.id === chosen) ?? shifts.find((s) => startOfShift(s, now) > now - 60 * MIN) ?? shifts.at(-1);
  const busOf = (id) => list.find((b) => b.busId === id);
  const rows = shift ? rowsFor(shift, shifts, board?.trips ?? [], busOf, now) : [];
  const start = shift && startOfShift(shift, now), late = rows.filter((r) => r.late || (r.late == null && !r.trip.endedAt));
  const from = Math.min(start - 60 * MIN, ...rows.map((r) => r.trip.startAt)), to = Math.max(start + 30 * MIN, ...rows.map((r) => (r.eta?.at ?? 0) + 5 * MIN));
  const x = (ms) => `${(100 * (Math.min(Math.max(ms, from), to) - from)) / (to - from)}%`;
  const step = Math.max(30, Math.ceil((to - from) / MIN / 5 / 30) * 30) * MIN, ticks = [];
  if (shift) for (let t = start - Math.floor((start - from) / step) * step; t <= to; t += step) if (Math.abs(t - start) > step / 3) ticks.push(t);
  async function tell(r) {
    setNote('');
    const text = `${r.trip.busName} on ${r.trip.routeName} ${r.late == null ? 'will not arrive in time' : `is ${r.late} min late`} for ${shift.name} (${fmtTime(start)}).${r.eta ? ` Expected at ${fmtTime(r.eta.at)}.` : ''}`;
    try { await api('/admin/notices', { method: 'POST', body: { text, route_id: r.trip.routeId ?? null, branch_id: r.trip.branchId ?? homeBranch(place) } }); setNote('The notice is posted. Riders, drivers and the office see it now.'); } catch (e) { setNote(e.message); }
  }
  const [worst] = late;
  return (
    <div className="page wide-page">
      <header className="head"><div><h1>Shift ETA</h1><p>{place.branch ? `${place.branch.name} · ` : ''}{new Date(now).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}. Do the buses arrive before the shift starts?</p></div>
        {shifts.length > 0 && <label className="filter">Shift<select value={shift.id} onChange={(e) => { setNote(''); setChosen(Number(e.target.value)); }}>{shifts.map((s) => <option key={s.id} value={s.id}>{s.name} · {fmtTime(startOfShift(s, now))}</option>)}</select></label>}</header>
      {error && <div className="error" role="alert">{error}</div>}
      {data && !shift && <div className="empty"><strong>No shift yet</strong><p className="muted">Write down when each shift starts, and this page shows which bus will be late for it.</p>{place.can('branch') && place.branch ? <button onClick={() => go('settings/shifts')}>Add a shift</button> : place.company && <button onClick={() => go('org/trips')}>Add a shift</button>}</div>}
      {worst && (
        <div className="banner"><div><strong>{worst.late == null ? `${worst.trip.busName} will not arrive for ${shift.name}` : `${worst.trip.busName} is ${worst.late} min behind ${shift.name}`}</strong>
          <span>{[worst.trip.routeName, aboard(worst.bus) != null && `${aboard(worst.bus)} on board`, `Shift ${fmtTime(start)}`, worst.eta && `ETA ${fmtTime(worst.eta.at)}`, late.length > 1 && `${late.length - 1} more late`].filter(Boolean).join(' · ')}</span></div>
          {place.can('trips') && <button onClick={() => tell(worst)}>Post a notice</button>}</div>
      )}
      {note && <div className="summary" role="status">{note}</div>}
      {shift && !rows.length && data && <div className="empty"><strong>No bus for {shift.name} today</strong><p className="muted">A trip to the base belongs to a shift when it should arrive within 90 minutes before it starts, or up to an hour after.</p></div>}
      {rows.length > 0 && <>
        <section className="box gantt" aria-label={`Buses for ${shift.name}`}>
          <div className="ticks" aria-hidden="true">{ticks.map((t) => <span key={t} style={{ left: x(t) }}>{fmtTime(t)}</span>)}<b style={{ left: x(start) }}>{fmtTime(start)} shift</b></div>
          <div className="lanes">
            {rows.map((r) => { const end = r.eta?.at ?? r.trip.endedAt ?? now, [tone, text] = state(r); return (
              <div key={r.trip.id} className="lane" title={`${r.trip.busName}: ${fmtTime(r.trip.startAt)} to ${r.eta ? fmtTime(r.eta.at) : 'unknown'}, ${text}`}>
                <i className={tone} style={{ left: x(r.trip.startAt), width: `calc(${x(end)} - ${x(r.trip.startAt)})` }} /><span>{r.trip.busName} · {r.trip.routeName} · <b>{r.eta ? fmtTime(r.eta.at) : '—'}</b></span>
              </div>); })}
            <u style={{ left: x(start) }} />
          </div>
        </section>
        <Table rows={rows} rowKey={(r) => r.trip.id} phone={{ title: 'bus', end: 'state', line: ['eta', 'route'] }} columns={[
          { key: 'bus', label: 'Bus', value: (r) => r.trip.busName, cell: (r) => <strong>{r.trip.busName}</strong> },
          { key: 'route', label: 'Route', value: (r) => r.trip.routeName }, { key: 'driver', label: 'Driver', value: (r) => r.trip.driverName },
          { key: 'aboard', label: 'On board', value: (r) => aboard(r.bus) },
          { key: 'eta', label: 'ETA', value: (r) => r.eta?.at, cell: (r) => (r.eta ? <span>{fmtTime(r.eta.at)}{!r.eta.live && !r.eta.sure && <small className="muted"> timetable</small>}</span> : '—') },
          { key: 'state', label: 'Status', value: (r) => r.late ?? Infinity, cell: (r) => { const [tone, text] = state(r); return <span className={`pill ${tone}`}>{text}</span>; } },
        ]} />
      </>}
    </div>
  );
}
