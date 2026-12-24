// The office duty of drivers, for an organization that turns it on: its switch and shifts, and what each driver did in a month.
// It stands beside the trips: how long a driver was on duty, how much of that on the road, and what was overtime.
import { useState } from 'react';
import { api, fmtTime } from './api.js';
import { usePlace } from './place.jsx';
import { useGet } from './useGet.js';
import { csv, download } from './csv.js';
import { branchOf, monthName, MonthSelect, useMonth } from './Fleet.jsx';
import { dayOf } from './DayPicker.jsx';
import { Field, Foot, Form } from './Form.jsx';
import Modal from './Modal.jsx';
import Sheet from './Sheet.jsx';
import Table from './Table.jsx';

const span = (ms) => { const m = Math.round(ms / 60_000), h = Math.floor(m / 60); return h ? `${h} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`; };
const clockOf = (hhmm) => fmtTime(new Date(`2000-01-01T${hhmm}:00`));
const dayName = (day) => new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

export function DutySettings({ duty, save }) {
  const none = { name: '', from: '', to: '' }, [s, setS] = useState(none), set = (k) => (e) => setS({ ...s, [k]: e.target.value });
  const put = (shifts) => save({ duty: { ...duty, shifts } });
  // Before it goes off, the office sees who is still on duty, and checks them out: otherwise their duty would stay open.
  const [still, setStill] = useState(null), [setup, setSetup] = useState(false);
  const turn = async (on) => {
    if (on) return setSetup(true); // turning it on asks for the usual check-out first
    const list = await api('/admin/duty/open').then((r) => r.list, () => []);
    if (list.length) return setStill(list);
    return save({ duty: { ...duty, on } });
  };
  return (
    <section className="box">
      <div className="setting"><div><h2>Driver duty</h2><p>On: drivers check in on their page when they come to the office and check out when they leave, with or without a trip. Reports show their hours and overtime. Trips work the same either way.</p></div>
        <label className="check"><input type="checkbox" checked={duty.on} onChange={(e) => turn(e.target.checked)} />Drivers check in</label></div>
      {still && <StillOnDuty list={still} onClose={() => setStill(null)} turnOff={() => save({ duty: { ...duty, on: false } })} />}
      {setup && <Sheet title="Turn on driver duty" lead="When a driver forgets to check out, and no shift says when the day ends, this is used as their check-out. The office sees that it was a guess and can change it." onClose={() => setSetup(false)}>
        <CheckoutForm value={duty.checkout} submit="Turn on" onSave={async (checkout) => { if (await save({ duty: { ...duty, on: true, checkout } })) setSetup(false); }} onCancel={() => setSetup(false)} />
      </Sheet>}
      {duty.on && <>
        {!duty.shifts.length && <p className="muted">Without a shift only the hours are counted. Add the working hours to see overtime too.</p>}
        {duty.shifts.map((x) => <div className="need" key={x.name}><div><strong>{x.name}</strong><span>{clockOf(x.from)} to {clockOf(x.to)}{x.to < x.from && ', the next day'}</span></div><button className="ghost small" aria-label={`Delete ${x.name}`} onClick={() => put(duty.shifts.filter((y) => y !== x))}>✕</button></div>)}
        <form className="add" onSubmit={async (e) => { e.preventDefault(); if (await put([...duty.shifts, s])) setS(none); }}>
          <label>Name<input value={s.name} onChange={set('name')} placeholder="Morning" required maxLength={40} /></label>
          <label>From<input type="time" value={s.from} onChange={set('from')} required /></label><label>To<input type="time" value={s.to} onChange={set('to')} required /></label><button>Add</button>
        </form>
        {duty.shifts.length > 0 && <p className="muted small">A check-in counts for the shift that fits its time best. A night counts for the day it began.</p>}
        <h3>Usual check-out</h3>
        <p className="muted small">For a driver who forgot to check out, when no shift says when the day ends.</p>
        <CheckoutForm value={duty.checkout} submit="Save" onSave={(checkout) => save({ duty: { ...duty, checkout } })} />
      </>}
    </section>
  );
}

const outText = (c) => (c?.kind === 'time' ? `At ${clockOf(c.at)}` : c?.kind === 'hours' ? `${c.hours} h after the check-in` : 'Not set');
/** The usual check-out: at a time of day, so many hours after the check-in, or none. `onSave(checkout)`. */
function CheckoutForm({ value, submit, onSave, onCancel }) {
  const [kind, setKind] = useState(value?.kind ?? 'time'), [at, setAt] = useState(value?.at ?? '18:00'), [hours, setHours] = useState(value?.hours ?? 9), [busy, setBusy] = useState(false);
  const go = async (e) => { e.preventDefault(); setBusy(true); try { await onSave(kind === 'time' ? { kind, at } : kind === 'hours' ? { kind, hours: Number(hours) } : null); } finally { setBusy(false); } };
  return (
    <form className="builder" onSubmit={go}>
      {!onCancel && <p className="small">Now: {outText(value)}</p>}
      <label className="check"><input type="radio" name="out" checked={kind === 'time'} onChange={() => setKind('time')} />At a time of day</label>
      {kind === 'time' && <label>Check-out time<input type="time" value={at} onChange={(e) => setAt(e.target.value)} required /></label>}
      <label className="check"><input type="radio" name="out" checked={kind === 'hours'} onChange={() => setKind('hours')} />Hours after the check-in</label>
      {kind === 'hours' && <label>Hours<input type="number" min={1} max={16} step={0.5} value={hours} onChange={(e) => setHours(e.target.value)} required /></label>}
      <label className="check"><input type="radio" name="out" checked={kind === 'none'} onChange={() => setKind('none')} />None: the office writes it in by hand</label>
      {onCancel ? <Foot><button type="button" className="ghost" disabled={busy} onClick={onCancel}>Go back</button><button disabled={busy}>{busy ? 'Please wait…' : submit}</button></Foot>
        : <div className="row"><button disabled={busy}>{busy ? 'Please wait…' : submit}</button></div>}
    </form>
  );
}

/** The drivers who are on duty while the office turns duty off: check out one by one, or all of them and turn it off. */
function StillOnDuty({ list, onClose, turnOff }) {
  const [rows, setRows] = useState(list), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const out = async (d) => { await api(`/admin/duty/${d.id}/out`, { method: 'POST' }); setRows((r) => r.filter((x) => x.id !== d.id)); };
  const go = (fn) => async () => { setBusy(true); setError(''); try { await fn(); } catch (e) { setError(e.message); } setBusy(false); };
  const all = go(async () => { for (const d of rows) await out(d); if (await turnOff()) onClose(); });
  const left = rows.length;
  return (
    <Sheet title={left ? `${left === 1 ? '1 driver is' : `${left} drivers are`} still on duty` : 'Nobody is on duty now'} lead={left ? 'Check them out before you turn duty off. Their check-out time will be now.' : 'You can turn duty off.'} onClose={() => !busy && onClose()}>
      {error && <div className="error" role="alert">{error}</div>}
      {rows.map((d) => (
        <div className="need" key={d.id}><div><strong>{d.name}</strong><span>Since {fmtTime(d.in)}{d.shift && `, ${d.shift}`}</span></div>
          {d.driving && <span className="pill wait">On a trip now</span>}
          {d.mine !== false && <button type="button" className="ghost small" disabled={busy} onClick={go(() => out(d))}>Check out</button>}</div>))}
      <Foot><button type="button" className="ghost" disabled={busy} onClick={onClose}>Keep duty on</button>
        <button type="button" disabled={busy || rows.some((d) => d.mine === false)} onClick={all}>{busy ? 'Please wait…' : left ? 'Check out all and turn off' : 'Turn duty off'}</button></Foot>
    </Sheet>
  );
}

const NOTE = { forgot: 'Did not check out: the end is a guess', auto: 'Began by itself with a trip' };
export default function Duty() {
  const place = usePlace(), [month, setMonth] = useMonth();
  const { data, error, reload } = useGet(`/admin/duty?month=${month}${branchOf(place)}`, 60_000);
  const [edit, setEdit] = useState(null);
  const list = data?.drivers ?? [], hours = (ms) => (ms == null ? '' : Math.round(ms / 36_000) / 100);
  const store = () => download(`driver-duty-${month}.csv`, csv([['Driver', 'Day', 'Shift', 'In', 'Out', 'On duty (hours)', 'Driving (hours)', 'Overtime (hours)', 'Note'],
    ...list.flatMap((d) => d.list.toReversed().map((x) => [d.name, x.day, x.shift ?? '', fmtTime(x.in), x.out ? fmtTime(x.out) : '', hours(x.ms), hours(x.drove), hours(x.over), x.forgot ? NOTE.forgot : x.auto ? NOTE.auto : '']))]));
  return (
    <div className="page wide-page">
      <header className="head"><div><h1>Driver duty</h1><p className="hint">Hours at work from check-in to check-out, and how much of that was driving.</p></div><div className="row tools"><MonthSelect value={month} onChange={setMonth} />{list.length > 0 && <button className="ghost" onClick={store}>Export CSV</button>}</div></header>
      {error && <div className="error" role="alert">{error}</div>}
      <Table rows={list} rowKey={(d) => d.id} empty={data ? `Nobody checked in in ${monthName(month)}.` : 'Loading…'} phone={{ title: 'name', end: 'now', line: ['ms', 'over'] }}
        columns={[
          { key: 'name', label: 'Driver', cell: (d) => <strong>{d.name}</strong> },
          { key: 'now', label: 'Now', value: (d) => d.since, cell: (d) => (d.since ? <span className="pill ok">Since {fmtTime(d.since)}</span> : d.forgot ? <span className="pill wait">{d.forgot} to check</span> : null) },
          { key: 'days', label: 'Days' }, { key: 'ms', label: 'On duty', cell: (d) => span(d.ms), short: (d) => `${span(d.ms)} on duty` }, { key: 'drove', label: 'Driving', cell: (d) => span(d.drove) },
          { key: 'over', label: 'Overtime', cell: (d) => (d.over == null ? '—' : span(d.over)), short: (d) => (d.over ? `${span(d.over)} overtime` : null) },
        ]}
        detail={(d) => d.list.map((x) => (
          <div className="need" key={x.id}><div><strong>{dayName(x.day)}{x.shift && `, ${x.shift}`}</strong>
            <span>{fmtTime(x.in)} to {x.out ? fmtTime(x.out) : 'now'} · {span(x.ms)}{x.drove > 0 && ` · ${span(x.drove)} driving`}{x.over > 0 && ` · ${span(x.over)} overtime`}</span>{(x.forgot || x.auto) && <span className={x.forgot ? 'low' : ''}>{x.forgot ? NOTE.forgot : NOTE.auto}</span>}</div>
            <button className="ghost small" onClick={() => setEdit(x)}>Change</button></div>))} />
      {edit && <Change x={edit} shifts={data.shifts} onClose={() => setEdit(null)} onDone={() => { setEdit(null); reload(); }} />}
    </div>
  );
}

const local = (ms) => (ms ? `${dayOf(ms)}T${new Date(ms).toTimeString().slice(0, 5)}` : '');
/** A time that was not touched stays exact to the second. */
const back = (text, was) => (text === local(was) ? was : text ? new Date(text).getTime() : null);
function Change({ x, shifts, onClose, onDone }) {
  const [f, setF] = useState({ in: local(x.in), out: local(x.out), shift: x.shift ?? '' }), set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const names = [...new Set([...shifts.map((s) => s.name), x.shift].filter(Boolean))];
  async function save() {
    await api(`/admin/duty/${x.id}`, { method: 'PATCH', body: { in_at: back(f.in, x.in), out_at: back(f.out, x.out), ...(f.shift !== (x.shift ?? '') && { shift: f.shift || null }) } });
    onDone();
  }
  return (
    <Modal title={`${x.name}, ${dayName(x.day)}`} onClose={onClose}>
      <Form onSave={save} submit="Save changes">
        <Field label="Checked in"><input type="datetime-local" value={f.in} onChange={set('in')} required /></Field>
        <Field label="Checked out" optional={!x.out} hint={x.out ? undefined : 'Empty: still on duty.'}><input type="datetime-local" value={f.out} onChange={set('out')} required={!!x.out} /></Field>
        {names.length > 0 && <Field label="Shift"><select value={f.shift} onChange={set('shift')}><option value="">None</option>{names.map((n) => <option key={n}>{n}</option>)}</select></Field>}
      </Form>
    </Modal>
  );
}
