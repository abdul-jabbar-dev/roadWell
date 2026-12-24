// Trips that repeat. A plan makes its trips by itself; one day of it can be changed without changing the plan.
import { useState } from 'react';
import { api, fmtTime } from './api.js';
import { usePlace } from './place.jsx';
import { useLiveBuses } from './useLiveBuses.jsx';
import { useGet } from './useGet.js';
import { dayOf, shiftDay } from './DayPicker.jsx';
import { DRIVER_TYPE } from './load.jsx';
import Table from './Table.jsx';
import Tabs from './Tabs.jsx';
import Modal from './Modal.jsx';
import { Check, Choice, Field, Form, Group, More, Part } from './Form.jsx';
import ConfirmModal from './ConfirmModal.jsx';
import Dashboard from './Dashboard.jsx';

const WEEK = [[6, 'Sat'], [0, 'Sun'], [1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri']]; // the week starts on Saturday here
const clock = (hhmm) => fmtTime(new Date(`2000-01-01T${hhmm}:00`));

/** '012346' -> 'Sat to Thu', '135' -> 'Mon, Wed, Fri'. Three or more days in a row are joined. */
function daysText(days) {
  if (days.length === 7) return 'Every day';
  const on = WEEK.map(([d]) => days.includes(String(d))), out = [];
  for (let i = 0; i < 7; i++) {
    if (!on[i]) continue;
    let j = i;
    while (on[j + 1]) j++;
    out.push(j - i > 1 ? `${WEEK[i][1]} to ${WEEK[j][1]}` : WEEK.slice(i, j + 1).map((d) => d[1]).join(', '));
    i = j;
  }
  return out.join(', ');
}
function when(ms) {
  const day = dayOf(ms), today = dayOf(Date.now());
  return `${day === today ? 'Today' : day === shiftDay(today, 1) ? 'Tomorrow' : new Date(ms).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}, ${fmtTime(ms)}`;
}

export default function Schedules({ sub, go, onMap, onNewTrip }) {
  const { id } = usePlace();
  const at = sub === 'day' ? 'day' : 'plans';
  const tabs = <Tabs label="Schedules" at={at} onChange={(t) => go(t === 'day' ? 'schedules/day' : 'schedules')} tabs={[['plans', 'Repeating trips'], ['day', 'Day schedule and notices']]} />;
  if (at === 'day') return <div className="overlay">{tabs}<Dashboard key={id} isAdmin onMap={onMap} onNewTrip={onNewTrip} /></div>;
  return <>{tabs}<Plans go={go} /></>;
}

function Plans({ go }) {
  const place = usePlace(), edit = place.can('trips');
  const { fleet: list, routes } = useLiveBuses();
  const { data, error, setError, reload } = useGet('/admin/planning', 60_000);
  const people = useGet('/admin/users').data ?? [], fleet = useGet('/admin/fleet').data ?? [];
  const [form, setForm] = useState(null); // {} for a new one, else the plan
  const [ask, setAsk] = useState(null);
  const bus = (id) => list.find((b) => b.busId === id), driver = (id) => people.find((u) => u.id === id), route = (id) => routes.find((r) => r.id === id);
  const facts = (id) => fleet.find((f) => f.id === id);
  const plans = (data?.plans ?? []).filter((p) => place.inPlace(p.branchId)), runs = (data?.runs ?? []).filter((r) => place.inPlace(r.branchId));
  const now = Date.now(), today = dayOf(now);
  const drivers = people.filter((u) => u.role === 'driver' && u.status === 'active' && place.inPlace(u.branchId));
  const act = async (fn) => { setError(''); try { await fn(); await reload(); } catch (e) { setError(e.message); } };
  const patchRun = (r, body) => act(() => api(`/admin/runs/${r.id}`, { method: 'PATCH', body }));
  /** The driver that a run of this plan will have, as far as it is known now. */
  const driverOf = (p) => driver(p.driverId ?? (facts(p.busId)?.vendorId ? bus(p.busId)?.defaultDriverId : null));
  const ready = (p) => {
    if (p.status === 'paused') return ['done', 'Paused'];
    if (!p.next) return ['done', 'No more days'];
    const next = runs.find((r) => r.planId === p.id && r.startAt > now);
    if (next?.state === 'started') return ['ok', 'Started'];
    if (next?.state === 'skipped') return ['done', 'Skipped'];
    const busId = next ? next.busId : p.busId, driverId = next ? next.driverId : driverOf(p)?.id;
    if (bus(busId)?.status === 'broken') return ['bad', 'Bus broken'];
    if (facts(busId)?.blocked) return ['bad', 'Bus blocked'];
    if (!busId) return ['wait', 'No bus'];
    return driverId ? ['ok', 'Ready'] : ['wait', 'No driver'];
  };
  const upcoming = runs.filter((r) => ['waiting', 'skipped'].includes(r.state) && r.startAt > now - 3_600_000);
  const missed = runs.filter((r) => r.state === 'missed' && dayOf(r.startAt) === today);
  const open = upcoming.filter((r) => r.state === 'waiting' && (!r.driverId || !r.busId));

  return (
    <div className="page wide-page">
      <header className="head"><div><h1>Schedules</h1><p className="hint">Trips that repeat. They start by themselves half an hour before they leave.</p></div>{edit && <button disabled={!routes.length} onClick={() => setForm({})}>New schedule</button>}</header>
      {error && <div className="error" role="alert">{error}</div>}
      <div className="figures">
        <div><span>Active schedules</span><strong>{data ? plans.filter((p) => p.status === 'active').length : '—'}</strong></div>
        <div><span>Trips started today by a schedule</span><strong>{data ? runs.filter((r) => r.state === 'started' && dayOf(r.startAt) === today).length : '—'}</strong></div>
        <div className={open.length ? 'alarm' : ''}><span>Need a driver or a bus</span><strong>{data ? open.length : '—'}</strong><small>in the next 12 hours</small></div>
      </div>
      {upcoming.length > 0 && (
        <section className="box">
          <h2>Next 12 hours</h2>
          {upcoming.map((r) => (
            <div className="need" key={r.id}>
              <div><strong>{r.name}</strong><span>{when(r.startAt)} · {route(r.routeId)?.name}{r.note && ` · ${r.note}`}</span></div>
              {r.state === 'skipped' ? <><span className="pill done">Skipped</span>{edit && r.startAt > now && <button className="ghost" onClick={() => patchRun(r, { state: 'waiting' })}>Drive after all</button>}</>
                : edit ? <>
                  <select aria-label={`Bus of ${r.name}`} value={r.busId ?? ''} onChange={(e) => patchRun(r, { bus_id: Number(e.target.value) || null })}><option value="">Choose a bus</option>{list.map((b) => <option key={b.busId} value={b.busId}>{b.name}</option>)}</select>
                  <select aria-label={`Driver of ${r.name}`} className={r.driverId ? '' : 'missing'} value={r.driverId ?? ''} onChange={(e) => patchRun(r, { driver_id: Number(e.target.value) || null })}><option value="">Choose a driver</option>{drivers.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
                  <button className="ghost" onClick={() => patchRun(r, { state: 'skipped' })}>Skip this day</button>
                </> : <span>{bus(r.busId)?.name ?? 'No bus'} · {driver(r.driverId)?.name ?? 'No driver'}</span>}
            </div>
          ))}
        </section>
      )}
      {missed.length > 0 && <div className="error">Missed today: {missed.map((r) => `${r.name}, ${fmtTime(r.startAt)}${r.note ? ` (${r.note})` : ''}`).join('; ')}</div>}
      <Table rows={plans} rowKey={(p) => p.id} search="Search a schedule, route or bus" empty={data ? 'No schedule yet. Make one for every trip that repeats.' : 'Loading…'} onRow={edit ? setForm : undefined} rowLabel="Change"
        phone={{ title: 'name', end: (p) => { const [tone, text] = ready(p); return <span className={`pill ${tone}`}>{text}</span>; }, line: ['departure', 'days', 'route'] }}
        columns={[
          { key: 'name', label: 'Schedule', cell: (p) => <strong>{p.name}</strong> },
          { key: 'route', label: 'Route', short: (p) => route(p.routeId)?.name, value: (p) => route(p.routeId)?.name, cell: (p) => <span>{route(p.routeId)?.name ?? '—'}<small className="block muted">{p.direction === 'outgoing' ? 'From base' : 'To base'}</small></span> },
          { key: 'bus', label: 'Transport and driver', value: (p) => `${bus(p.busId)?.name ?? 'Pick per trip'} ${driverOf(p)?.name ?? ''} ${facts(p.busId)?.vendor ?? ''}`, cell: (p) => {
            const d = driverOf(p), vendor = facts(p.busId)?.vendor;
            return <span>{bus(p.busId)?.name ?? 'Pick per trip'} · {d?.name ?? (vendor ? 'Vendor chooses' : 'Pick per trip')} <span className="tag plain">{vendor ?? (d ? (d.driverType === 'permanent' ? 'Own driver' : DRIVER_TYPE[d.driverType]) : 'Open')}</span></span>;
          } },
          { key: 'days', label: 'Repeat', value: (p) => daysText(p.days) },
          { key: 'departure', label: 'Time', wide: true, short: (p) => clock(p.departure), cell: (p) => <strong>{clock(p.departure)}</strong> },
          { key: 'next', label: 'Next run', value: (p) => p.next ?? Infinity, cell: (p) => { const [tone, text] = ready(p); return <span className="pills">{p.next && <span className="muted">{when(p.next)}</span>}<span className={`pill ${tone}`}>{text}</span></span>; } },
        ]} />
      <p className="muted small">Twelve hours before it leaves, each run appears above, so there is time to find a driver. Nothing drives on a holiday.{place.can('branch') && place.branch && <> <button className="link" onClick={() => go('settings/holidays')}>Holidays</button></>}</p>
      {form && <PlanForm plan={form.id ? form : null} buses={list} drivers={drivers} routes={routes} facts={facts} onClose={() => setForm(null)} onSaved={async () => { setForm(null); await reload(); }}
        onDelete={(p) => { setForm(null); setAsk(p); }} />}
      <ConfirmModal open={!!ask} title={`Delete the schedule “${ask?.name}”?`} message="It starts no more trips. Trips on the road and the history stay." confirmText="Delete schedule" onCancel={() => setAsk(null)} onConfirm={async () => { await act(() => api(`/admin/plans/${ask.id}`, { method: 'DELETE' })); setAsk(null); }} />
    </div>
  );
}

function PlanForm({ plan, buses, drivers, routes, facts, onClose, onSaved, onDelete }) {
  const [f, setF] = useState(() => (plan
    ? { name: plan.name, route: plan.routeId, direction: plan.direction, bus: plan.busId ?? '', driver: plan.driverId ?? '', days: plan.days, departure: plan.departure, from: plan.from ?? '', until: plan.until ?? '', skip: plan.skipHolidays, active: plan.status === 'active' }
    : { name: '', route: routes[0]?.id ?? '', direction: 'incoming', bus: '', driver: '', days: '012346', departure: '07:00', from: '', until: '', skip: true, active: true }));
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const day = (d) => setF({ ...f, days: f.days.includes(d) ? f.days.replace(d, '') : f.days + d });
  const vendor = facts(Number(f.bus))?.vendor;
  const time = f.departure ? `, ${clock(f.departure)}` : '', usual = `${(routes.find((r) => r.id === Number(f.route))?.name ?? 'Trip').slice(0, 80 - time.length)}${time}`;
  async function save() {
    if (!f.days) throw new Error('Choose at least one day.');
    const body = { name: f.name.trim() || usual, route_id: Number(f.route), direction: f.direction, bus_id: Number(f.bus) || null, driver_id: Number(f.driver) || null, days: f.days, departure: f.departure, from_date: f.from || null, until_date: f.until || null, skip_holidays: f.skip, status: f.active ? 'active' : 'paused' };
    await (plan ? api(`/admin/plans/${plan.id}`, { method: 'PATCH', body }) : api('/admin/plans', { method: 'POST', body }));
    await onSaved();
  }
  return (
    <Modal title={plan ? 'Edit the schedule' : 'New schedule'} lead={plan ? 'What was changed for one day only starts again from the schedule.' : 'A trip that starts by itself on the days you choose.'} onClose={onClose} wide>
      <Form onSave={save} submit={plan ? 'Save changes' : 'Create schedule'} saving={plan ? 'Saving…' : 'Creating…'}>
        {plan && <Check checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })}>{f.active ? 'Active' : 'Paused: no trip starts'}</Check>}
        <Part title="When">
          <Group label="Days" hint={f.days ? `${daysText(f.days)}${f.departure ? `, at ${clock(f.departure)}` : ''}` : 'Choose at least one day.'}><div className="weekdays">{WEEK.map(([d, text]) => <label key={d} className={f.days.includes(String(d)) ? 'on' : undefined}><input type="checkbox" checked={f.days.includes(String(d))} onChange={() => day(String(d))} />{text}</label>)}</div></Group>
          <Field label="Leaves at"><input type="time" value={f.departure} onChange={set('departure')} required /></Field>
          <Check checked={f.skip} onChange={(e) => setF({ ...f, skip: e.target.checked })}>Not on holidays</Check>
        </Part>
        <Part title="Where">
          <Field label="Route"><select value={f.route} onChange={set('route')} required>{routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
          <Choice label="Direction" value={f.direction} onChange={(direction) => setF({ ...f, direction })} options={[['incoming', 'To the base'], ['outgoing', 'From the base']]} />
          <Field label="Name in the list" optional hint={f.name.trim() ? undefined : `Left empty: ${usual}`}><input value={f.name} onChange={set('name')} placeholder="e.g. Uttara morning" maxLength={80} /></Field>
        </Part>
        <Part title="Bus and driver">
          <div className="pair">
            <Field label="Bus"><select value={f.bus} onChange={set('bus')}><option value="">Choose before each trip</option>{buses.map((b) => <option key={b.busId} value={b.busId}>{b.name}{facts(b.busId)?.vendor ? `, ${facts(b.busId).vendor}` : ''}</option>)}</select></Field>
            <Field label="Driver"><select value={f.driver} onChange={set('driver')}><option value="">{vendor ? `${vendor} chooses` : 'Choose before each trip'}</option>{drivers.map((u) => <option key={u.id} value={u.id}>{u.name}{u.driverType !== 'permanent' ? `, ${DRIVER_TYPE[u.driverType].toLowerCase()}` : ''}</option>)}</select></Field>
          </div>
        </Part>
        <More title="First and last day" now={f.from || f.until ? [f.from && `from ${f.from}`, f.until && `until ${f.until}`].filter(Boolean).join(' ') : 'From now on, with no end'}>
          <div className="pair"><Field label="First day" optional><input type="date" value={f.from} onChange={set('from')} /></Field><Field label="Last day" optional><input type="date" value={f.until} min={f.from || undefined} onChange={set('until')} /></Field></div>
        </More>
        {plan && <button type="button" className="link remove" onClick={() => onDelete(plan)}>Delete this schedule</button>}
      </Form>
    </Modal>
  );
}
