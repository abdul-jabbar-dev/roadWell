// Reports about the vehicles: how vendors did, what fuel was used, what trips cost, and what ends soon.
import { useState } from 'react';
import { api, fmtDelay } from './api.js';
import { useOrg } from './brand.js';
import { usePlace } from './place.jsx';
import { useLiveBuses } from './useLiveBuses.jsx';
import { useGet } from './useGet.js';
import { taka } from './load.jsx';
import { day } from './money.js';
import { csv, download } from './csv.js';
import { dayOf, endOfDay, lastDayOf, shiftDay } from './DayPicker.jsx';
import Table, { Cell } from './Table.jsx';
import Modal from './Modal.jsx';
import { Choice, Field, Form, PHONE } from './Form.jsx';
import ConfirmModal from './ConfirmModal.jsx';
import { Pic } from './media.jsx';

const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
export const monthName = (m) => new Date(`${m}-15T12:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
const lastMonths = () => Array.from({ length: 12 }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); return dayOf(d).slice(0, 7); });
export const MonthSelect = ({ value, onChange }) => <select aria-label="Month" value={value} onChange={(e) => onChange(e.target.value)}>{lastMonths().map((m) => <option key={m} value={m}>{monthName(m)}</option>)}</select>;
export const useMonth = () => useState(() => dayOf(Date.now()).slice(0, 7));
export const branchOf = (place) => (place.branch ? `&branch=${place.id}` : '');
/** The day that something was bought, as a time on that day; nothing for today, then the server takes now. */
const timeOn = (d) => (!d || d === dayOf(Date.now()) ? undefined : endOfDay(d) - 43_200_000);

/** The picture that a driver took of what they paid. */
export function Receipt({ id, title }) {
  const [open, setOpen] = useState(false);
  if (!id) return '—';
  return <><button className="ghost small" onClick={() => setOpen(true)}>See it</button>{open && <Modal title={title} wide onClose={() => setOpen(false)}><Pic id={id} alt={title} className="proof-pic"><p className="muted">Loading…</p></Pic></Modal>}</>;
}

// ---------- vendors ----------
export const Delay = ({ sec }) => (sec == null ? <span className="muted">Not known</span> : <span className={`pill ${sec > 120 ? 'wait' : 'ok'}`}>{fmtDelay(sec)}</span>);
export const vendorTrips = [
  { key: 'at', label: 'Date', value: (t) => t.startAt, cell: (t) => <strong>{day(t.startAt)}</strong> }, { key: 'route', label: 'Route' }, { key: 'bus', label: 'Bus' }, { key: 'driver', label: 'Driver' },
  { key: 'km', label: 'Distance', value: (t) => t.km || null, cell: (t) => (t.km ? `${t.km} km` : '—') }, { key: 'delay', label: 'Timetable', cell: (t) => (t.delay == null ? '—' : <Delay sec={t.delay} />) },
];
export const vendorTripsPhone = { title: 'route', end: 'at', line: ['bus', 'driver'] };
/** What one vendor did in a month. The same card is on the vendor's own page. */
export function Scorecard({ v }) {
  const { costs } = useOrg(), over = v.percent != null && v.percent >= v.target;
  return (
    <>
      <div className="figures">
        <div><span>On time</span><strong>{v.percent == null ? '—' : `${v.percent}%`}</strong><small className={v.percent == null ? '' : over ? 'good' : 'low'}>{v.percent == null ? 'No trip measured' : over ? 'Reaches the target' : `Below the target of ${v.target}%`}</small></div>
        <div><span>Breakdowns</span><strong>{v.broken}</strong><small>this month</small></div>
        <div><span>Missed trips</span><strong>{v.missed}</strong><small className="keep">of {v.trips + v.missed}</small></div>
        <div><span>Average delay</span><strong>{v.delaySec == null ? '—' : `${Math.round(v.delaySec / 60)} min`}</strong><small>per trip</small></div>
      </div>
      {v.percent != null && <div className="meter"><div><span>On time against the target ({v.target}%)</span><b>{v.percent}%</b></div><div className="track" role="img" aria-label={`${v.percent}% on time, target ${v.target}%`}><i style={{ width: `${v.percent}%` }} /><u style={{ left: `${v.target}%` }} /></div></div>}
      {costs && <><div className="need framed"><div><strong>Penalty, estimated</strong><span>{v.penalty ? `${taka(v.penaltyPer)} for each point below ${v.target}%` : 'None while the target is reached'}</span></div><strong className={v.penalty ? 'low' : 'good'}>{taka(v.penalty)}</strong></div>
      <div className="need framed"><div><strong>Bill, estimated</strong><span>{many(v.trips, 'trip')} at {taka(v.rate)}{v.penalty ? ', less the penalty' : ''}</span></div><strong>{taka(v.bill)}</strong></div></>}
    </>
  );
}

export function Vendors({ go }) {
  const place = usePlace(), { costs } = useOrg();
  const [month, setMonth] = useMonth();
  const { data, error, reload } = useGet(`/admin/reports/vendors?month=${month}${branchOf(place)}`);
  const [chosen, setChosen] = useState(null);
  const [form, setForm] = useState(null);
  const vendors = data?.vendors ?? [], v = vendors.find((x) => x.id === chosen) ?? vendors[0];
  const save = () => download(`vendors-${month}.csv`, csv([
    ['Vendor', 'Buses', 'Trips', 'On time %', 'Target %', 'Breakdowns', 'Missed trips', ...(costs ? ['Penalty (BDT)', 'Bill (BDT)'] : [])], ...vendors.map((x) => [x.name, x.buses, x.trips, x.percent ?? '', x.target, x.broken, x.missed, ...(costs ? [x.penalty, x.bill] : [])]),
    [], ['Vendor', 'Date', 'Route', 'Bus', 'Driver', 'km', 'Late (min)'], ...vendors.flatMap((x) => x.list.map((t) => [x.name, dayOf(t.startAt), t.route, t.bus, t.driver, t.km ?? '', t.delay == null ? '' : Math.round(t.delay / 60)])),
  ]));
  return (
    <div className="page wide-page">
      <header className="head"><div><h1>Vendors</h1><p className="hint">Buses that you hire, and how well they run.</p></div><div className="row tools"><MonthSelect value={month} onChange={setMonth} />{vendors.length > 0 && <button className="ghost" onClick={save}>{costs ? 'Export for billing' : 'Export CSV'}</button>}{place.company && <button onClick={() => setForm({})}>Add a vendor</button>}</div></header>
      {error && <div className="error" role="alert">{error}</div>}
      {data && !v && <div className="empty"><strong>No vendor yet</strong><p className="muted">{place.company ? 'Add the companies that you hire buses from. Then choose the vendor of each bus under Transport.' : 'A company admin adds the companies that buses are hired from.'}</p></div>}
      {v && <>
        <div className="sides">
          <div className="rows">{vendors.map((x) => <button key={x.id} className={x.id === v.id ? 'on' : ''} aria-pressed={x.id === v.id} onClick={() => setChosen(x.id)}><span><strong>{x.name}</strong><small>{many(x.buses, 'bus', 'buses')} · {x.percent == null ? 'no trip measured' : `${x.percent}% on time`}</small></span>{x.percent != null && x.percent < x.target && <span className="pill wait">Below target</span>}</button>)}</div>
          <section className="box stacked">
            <header className="head"><div><h2>{v.name}</h2>{v.phone && <a href={`tel:${v.phone.replace(/[^\d+]/g, '')}`}>{v.phone}</a>}</div>{place.company && <button className="ghost" onClick={() => setForm(v)}>Change</button>}</header>
            <Scorecard v={v} />
            {!v.buses && <p className="muted">No bus belongs to this vendor{place.branch ? ' in this branch' : ''}. <button className="link" onClick={() => go('transport')}>Choose it under Transport</button></p>}
          </section>
        </div>
        <Table key={v.id} rows={v.list} rowKey={(t) => t.id} columns={vendorTrips} phone={vendorTripsPhone} search="Search route, bus or driver" empty={`No finished trip in ${monthName(month)}.`} />
      </>}
      {place.company && v && <p className="muted small">A vendor can have its own login, which shows only its own buses, drivers and trips. <button className="link" onClick={() => go('team')}>Make it under Team</button></p>}
      {form && <VendorForm vendor={form.id ? form : null} onClose={() => setForm(null)} onDone={async (id) => { setForm(null); if (id) setChosen(id); await reload(); }} />}
    </div>
  );
}

function VendorForm({ vendor, onClose, onDone }) {
  const { costs } = useOrg();
  const [f, setF] = useState({ name: vendor?.name ?? '', phone: vendor?.phone ?? '', target: vendor?.target ?? 95, penalty: vendor?.penaltyPer ?? 0, rate: vendor?.rate ?? 0 });
  const [ask, setAsk] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function save() {
    const body = { ...f, target: Number(f.target), penalty: Number(f.penalty), rate: Number(f.rate) };
    onDone(vendor ? (await api(`/admin/vendors/${vendor.id}`, { method: 'PATCH', body }), vendor.id) : (await api('/admin/vendors', { method: 'POST', body })).id);
  }
  const [err, setErr] = useState('');
  const remove = async () => { try { await api(`/admin/vendors/${vendor.id}`, { method: 'DELETE' }); onDone(null); } catch (e) { setErr(e.message); setAsk(false); } };
  return (
    <>
      <Modal title={vendor ? `Edit ${vendor.name}` : 'Add a vendor'} lead={vendor ? undefined : 'A company whose buses or drivers you hire.'} onClose={onClose}>
        <Form onSave={save} submit={vendor ? 'Save changes' : 'Add vendor'}>
          <Field label="Name"><input value={f.name} onChange={set('name')} required minLength={2} maxLength={80} placeholder="e.g. Rahman Travels" /></Field>
          <Field label="Phone" optional><input {...PHONE} value={f.phone} onChange={set('phone')} /></Field>
          <Field label="How many trips must be on time?" after="%" hint="The vendor report compares with this."><input type="number" min={1} max={100} value={f.target} onChange={set('target')} required /></Field>
          {costs && <div className="pair"><Field label="You pay per trip" before="৳"><input type="number" min={0} value={f.rate} onChange={set('rate')} required /></Field><Field label="Taken off when late" before="৳" hint={`For every 1% below ${f.target || 0}%`}><input type="number" min={0} value={f.penalty} onChange={set('penalty')} required /></Field></div>}
          {err && <div className="error" role="alert">{err}</div>}
          {vendor && <button type="button" className="link remove" onClick={() => setAsk(true)}>Delete this vendor</button>}
        </Form>
      </Modal>
      <ConfirmModal open={ask} title={`Delete ${vendor?.name}?`} message="It cannot be brought back." confirmText="Delete vendor" onCancel={() => setAsk(false)} onConfirm={remove} />
    </>
  );
}

// ---------- fuel ----------
const CHECK = { ok: ['ok', 'Normal'], watch: ['wait', 'Watch'], review: ['bad', 'Review'], none: ['done', 'No fuel written down'], unset: ['done', 'Set km per litre'], nokm: ['done', 'Distance not known'] };
const litres = (n) => `${Math.round(n * 10) / 10} L`;
export function Fuel() {
  const place = usePlace();
  const [days, setDays] = useState(7);
  const { data, error, setError, reload } = useGet(`/admin/reports/fuel?days=${days}${branchOf(place)}`);
  const [adding, setAdding] = useState(false);
  const [ask, setAsk] = useState(null);
  const { fleet: list } = useLiveBuses();
  const buses = data?.buses ?? [], shown = buses.filter((b) => b.expected != null), most = Math.max(1, ...shown.flatMap((b) => [b.expected, b.litres]));
  const flagged = buses.filter((b) => ['review', 'watch'].includes(b.check)).sort((a, b) => b.over - a.over), unset = buses.filter((b) => b.check === 'unset');
  const percent = (b) => `${b.over > 0 ? '+' : ''}${Math.round(b.over * 100)}%`;
  return (
    <div className="page wide-page">
      <header className="head"><div><h1>Fuel check</h1><p className="hint">Fuel that was filled, against the distance that the phones measured.</p></div><div className="row tools"><select aria-label="Period" value={days} onChange={(e) => setDays(Number(e.target.value))}>{[7, 30, 90].map((n) => <option key={n} value={n}>Last {n} days</option>)}</select><button disabled={!list.length} onClick={() => setAdding(true)}>Write down fuel</button></div></header>
      {error && <div className="error" role="alert">{error}</div>}
      <div className="sides even">
        <section className="box">
          <h2>Expected and filled, in litres</h2>
          {!shown.length && <p className="muted">{data ? 'Nothing to compare yet. It needs fuel entries, trips with a distance, and the km per litre of the bus (under Transport).' : 'Loading…'}</p>}
          {shown.length > 0 && <>
            <div className="legend left"><span><i className="key expected" />Expected</span><span><i className="key filled" />Filled</span><span><i className="key flagged" />Filled, far too much</span></div>
            {shown.map((b) => <div className="bars" key={b.id} title={`${b.name}: ${litres(b.expected)} expected, ${litres(b.litres)} filled`}><strong>{b.name}</strong><div>
              <p><i className="expected" style={{ width: `${(100 * b.expected) / most}%` }} /><span>{litres(b.expected)}</span></p>
              <p><i className={b.check === 'review' ? 'flagged' : 'filled'} style={{ width: `${(100 * b.litres) / most}%` }} /><span>{litres(b.litres)}</span></p></div></div>)}
          </>}
        </section>
        <section className="box">
          <h2>To look at</h2>
          {!flagged.length && <p className="muted">Nothing now.</p>}
          {flagged.map((b) => <div className="need" key={b.id}><div><strong>{b.name}</strong><span>Expected {litres(b.expected)}, filled {litres(b.litres)}, {litres(b.litres - b.expected)} more</span></div><span className={`pill ${CHECK[b.check][0]}`}>{percent(b)}</span></div>)}
          {unset.length > 0 && <div className="need"><div><strong>{unset.map((b) => b.name).join(', ')}</strong><span>Km per litre is not set, so nothing can be compared. Set it under Transport.</span></div></div>}
          <p className="muted small">A tank that was filled just now looks like too much, above all over a few days. Look at 30 days before you ask the driver.</p>
        </section>
      </div>
      <Table rows={buses} rowKey={(b) => b.id} phone={{ title: 'name', end: 'check', line: ['km', 'litres'] }} columns={[
        { key: 'name', label: 'Bus', cell: (b) => <strong>{b.name}</strong> }, { key: 'km', label: 'Distance', cell: (b) => `${Math.round(b.km)} km` }, { key: 'litres', label: 'Filled', cell: (b) => litres(b.litres) }, { key: 'expected', label: 'Expected', cell: (b) => (b.expected == null ? '—' : litres(b.expected)) },
        { key: 'cost', label: 'Paid', cell: (b) => taka(b.cost) }, { key: 'check', label: 'Check', value: (b) => CHECK[b.check][1], cell: (b) => <span className={`pill ${CHECK[b.check][0]}`}>{CHECK[b.check][1]}</span> },
      ]} />
      <h2 className="gap">Entries</h2>
      <Table rows={data?.logs ?? []} rowKey={(l) => l.id} search="Search a bus or person" empty="No fuel written down. Drivers can do it on their own screen." phone={{ title: 'bus', end: 'cost', line: ['at', 'litres'] }} columns={[
        { key: 'at', label: 'Date', cell: (l) => <strong>{day(l.at)}</strong> }, { key: 'bus', label: 'Bus' }, { key: 'litres', label: 'Fuel', cell: (l) => litres(l.litres) }, { key: 'cost', label: 'Paid', cell: (l) => taka(l.cost) }, { key: 'odometer', label: 'Odometer', cell: (l) => (l.odometer == null ? '—' : `${l.odometer} km`) }, { key: 'by', label: 'Written by' }, { key: 'file', label: 'Picture', value: (l) => (l.file ? 1 : 0), cell: (l) => <Receipt id={l.file} title={`${litres(l.litres)}, ${taka(l.cost)}, ${l.bus}`} /> },
        { key: 'x', label: '', cell: (l) => <button className="ghost small" aria-label={`Delete the fuel of ${l.bus}, ${day(l.at)}`} onClick={() => setAsk(l)}>✕</button> },
      ]} />
      {adding && <Spend title="Write down fuel" fuel buses={list} onClose={() => setAdding(false)} onDone={() => { setAdding(false); reload(); }} />}
      <ConfirmModal open={!!ask} title={`Delete ${litres(ask?.litres ?? 0)} of ${ask?.bus}?`} message="The fuel check and the trip cost count again without it." onCancel={() => setAsk(null)} onConfirm={async () => { try { await api(`/admin/fuel/${ask.id}`, { method: 'DELETE' }); await reload(); } catch (e) { setError(e.message); } setAsk(null); }} />
    </div>
  );
}

export const COST = { fuel: 'Fuel', rent: 'Vendor rent', allowance: 'Driver allowance', toll: 'Toll', case: 'Traffic case', maintenance: 'Maintenance', other: 'Other' };
/** One amount of money for a bus: fuel, or another cost. `trip`: { id, busId } when it is for that trip; then the bus and the day are known. */
export function Spend({ title, fuel: only, buses, trip, onClose, onDone }) {
  const [f, setF] = useState({ bus: trip?.busId ?? buses[0]?.busId ?? '', litres: '', amount: '', odometer: '', kind: trip ? 'toll' : 'allowance', note: '', on: dayOf(Date.now()) });
  const fuel = only || f.kind === 'fuel';
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function save() {
    const both = { bus_id: Number(f.bus), ...(trip ? { trip_id: trip.id } : { at: timeOn(f.on) }) };
    await (fuel ? api('/admin/fuel', { method: 'POST', body: { ...both, litres: Number(f.litres), cost: Number(f.amount), odometer: f.odometer ? Number(f.odometer) : null } }) : api('/admin/costs', { method: 'POST', body: { ...both, kind: f.kind, amount: Number(f.amount), note: f.note } }));
    onDone();
  }
  return (
    <Modal title={title} onClose={onClose}>
      <Form onSave={save} submit={fuel ? 'Save fuel' : 'Save cost'}>
        {!only && <Choice label="What was it for?" value={f.kind} onChange={(kind) => setF({ ...f, kind })} options={[...(trip ? ['fuel'] : []), 'toll', 'case', 'maintenance', 'allowance', 'other'].map((k) => [k, COST[k]])} />}
        <div className={fuel ? 'pair' : undefined}>
          {fuel && <Field label="Fuel" after="litres"><input type="number" step="0.1" min="0.1" max="2000" value={f.litres} onChange={set('litres')} required /></Field>}
          <Field label="Paid" before="৳"><input type="number" min={fuel ? 0 : 1} value={f.amount} onChange={set('amount')} required /></Field>
        </div>
        {!trip && <div className="pair">
          <Field label="Bus"><select value={f.bus} onChange={set('bus')} required>{buses.map((b) => <option key={b.busId} value={b.busId}>{b.name}</option>)}</select></Field>
          <Field label="Day"><input type="date" value={f.on} max={dayOf(Date.now())} onChange={set('on')} required /></Field>
        </div>}
        {fuel ? <Field label="Odometer" optional after="km" hint="The number on the dashboard. With it the fuel check is more exact."><input type="number" min="0" value={f.odometer} onChange={set('odometer')} /></Field> : <Field label="Note" optional><input value={f.note} onChange={set('note')} maxLength={200} /></Field>}
      </Form>
    </Modal>
  );
}

// ---------- cost ----------
export function Cost() {
  const place = usePlace();
  const [month, setMonth] = useMonth();
  const { data, error, setError, reload } = useGet(`/admin/reports/cost?month=${month}${branchOf(place)}`);
  const [adding, setAdding] = useState(false);
  const [ask, setAsk] = useState(null);
  const { fleet: list } = useLiveBuses();
  const kinds = Object.keys(COST).filter((k) => data?.kinds[k]), per = (n) => (n && data.total ? taka(Math.round(data.total / n)) : '—');
  const perTrip = (r) => Math.round(r.cost / r.trips), margin = (r) => (r.bill ? (r.bill - perTrip(r)) / r.bill : null);
  const name = (r) => r.name ?? 'No fixed route';
  const save = () => download(`trip-cost-${month}.csv`, csv([['Route', 'Trips', 'Cost per trip (BDT)', 'Billed per trip (BDT)', 'Margin %'], ...data.routes.map((r) => [name(r), r.trips, perTrip(r), r.bill ?? '', margin(r) == null ? '' : Math.round(margin(r) * 100)]), [], ['Cost', 'BDT'], ...kinds.map((k) => [COST[k], Math.round(data.kinds[k])])]));
  return (
    <div className="page wide-page">
      <header className="head"><div><h1>Trip cost</h1><p className="hint">What the trips of a month cost, and what is left of the price.</p></div><div className="row tools"><MonthSelect value={month} onChange={setMonth} />{data?.trips > 0 && <button className="ghost" onClick={save}>Export CSV</button>}<button disabled={!list.length} onClick={() => setAdding(true)}>Write down a cost</button></div></header>
      {error && <div className="error" role="alert">{error}</div>}
      <div className="figures">
        <div><span>Total cost</span><strong>{data ? taka(data.total) : '—'}</strong><small>{data && many(data.trips, 'trip')}</small></div>
        <div><span>Cost per km</span><strong>{data ? per(data.km) : '—'}</strong><small>{data && `${data.km} km`}</small></div>
        <div><span>Cost per rider</span><strong>{data ? per(data.riders) : '—'}</strong><small>{data && `${many(data.riders, 'rider')} on board`}</small></div>
      </div>
      {kinds.length > 0 && (
        <section className="box">
          <h2>What it was spent on</h2>
          <div className="split-bar">{kinds.map((k) => <i key={k} className={k} style={{ flexGrow: data.kinds[k] }} title={`${COST[k]}: ${taka(Math.round(data.kinds[k]))}`} />)}</div>
          <div className="legend left">{kinds.map((k) => <span key={k}><i className={`key ${k}`} />{COST[k]} <b>{Math.round((100 * data.kinds[k]) / data.total)}%</b> {taka(Math.round(data.kinds[k]))}</span>)}</div>
          {data.loose > 0 && <p className="muted small">{taka(data.loose)} is for buses that made no trip this month. It is in the total, but in no route.</p>}
        </section>
      )}
      <Table rows={data?.routes ?? []} rowKey={(r) => r.id ?? 0} empty={data ? `No finished trip in ${monthName(month)}.` : 'Loading…'} phone={{ title: 'name', end: 'margin', line: ['trips', 'per'] }} columns={[
        { key: 'name', label: 'Route', value: name, cell: (r) => <strong>{name(r)}</strong> }, { key: 'trips', label: 'Trips', wide: true, short: (r) => many(r.trips, 'trip') }, { key: 'per', label: 'Cost per trip', wide: true, short: (r) => `${taka(perTrip(r))} each`, value: perTrip, cell: (r) => taka(perTrip(r)) },
        { key: 'bill', label: 'Billed per trip (৳)', cell: (r) => (r.id ? <Cell key={r.bill} type="number" min="0" placeholder="Not set" value={r.bill == null ? '' : String(r.bill)} label={`Billed per trip on ${name(r)}`} save={async (v) => { try { await api(`/admin/routes/${r.id}/bill`, { method: 'PUT', body: { bill: v === '' ? null : Number(v) } }); await reload(); } catch (e) { setError(e.message); } }} /> : '—') },
        { key: 'margin', label: 'Margin', value: margin, cell: (r) => { const m = margin(r); return m == null ? '—' : <span className={`pill ${m < 0 ? 'bad' : m < 0.05 ? 'wait' : 'ok'}`}>{m > 0 && '+'}{Math.round(m * 100)}%</span>; } },
      ]} />
      <p className="muted small">A toll or case that was written on a trip counts for that trip. Fuel and everything else of a bus is divided over its trips by distance.</p>
      {data?.costs.length > 0 && <Table rows={data.costs} rowKey={(c) => c.id} phone={{ title: 'kind', end: 'amount', line: ['at', 'bus'] }} columns={[
        { key: 'at', label: 'Date', cell: (c) => <strong>{day(c.at)}</strong> }, { key: 'bus', label: 'Bus' }, { key: 'kind', label: 'What for', value: (c) => COST[c.kind] }, { key: 'amount', label: 'Amount', cell: (c) => taka(c.amount) }, { key: 'note', label: 'Note', value: (c) => c.note || null }, { key: 'by', label: 'Written by' }, { key: 'file', label: 'Picture', value: (c) => (c.file ? 1 : 0), cell: (c) => <Receipt id={c.file} title={`${COST[c.kind]}, ${taka(c.amount)}, ${c.bus}`} /> },
        { key: 'x', label: '', cell: (c) => <button className="ghost small" aria-label={`Delete ${COST[c.kind]} of ${c.bus}`} onClick={() => setAsk(c)}>✕</button> },
      ]} />}
      {adding && <Spend title="Write down a cost" buses={list} onClose={() => setAdding(false)} onDone={() => { setAdding(false); reload(); }} />}
      <ConfirmModal open={!!ask} title={`Delete ${taka(ask?.amount ?? 0)} of ${ask?.bus}?`} message="The trip cost counts again without it." onCancel={() => setAsk(null)} onConfirm={async () => { try { await api(`/admin/costs/${ask.id}`, { method: 'DELETE' }); await reload(); } catch (e) { setError(e.message); } setAsk(null); }} />
    </div>
  );
}

// ---------- what ends ----------
export const DAY = 86_400_000;
export const endState = (until, now = Date.now()) => { const n = Math.floor((until - now) / DAY); return until <= now ? ['bad', 'Ended'] : [n <= 7 ? 'bad' : n <= 30 ? 'wait' : 'ok', n === 0 ? 'Last day' : n === 1 ? '1 day left' : `${n} days left`]; };
export function Compliance({ go }) {
  const place = usePlace();
  const { data, error, setError, reload } = useGet('/admin/compliance');
  const [all, setAll] = useState(false);
  const items = (data ?? []).filter((x) => place.inPlace(x.branchId)), now = Date.now();
  const count = (from, to) => items.filter((x) => x.until > from && x.until <= to).length, soon = items.filter((x) => x.until <= now + 30 * DAY);
  const act = async (path, body) => { setError(''); try { await api(path, { method: 'PATCH', body }); await reload(); } catch (e) { setError(e.message); } };
  return (
    <div className="page wide-page">
      <header className="head"><div><h1>Compliance</h1><p className="hint">Papers of buses and drivers, services, and driver access that ends.</p></div></header>
      {error && <div className="error" role="alert">{error}</div>}
      <div className="figures">
        <div className={count(0, now) ? 'alarm' : ''}><span>Ended</span><strong>{data ? count(0, now) : '—'}</strong></div>
        <div className={count(now, now + 7 * DAY) ? 'warn' : ''}><span>Ends within 7 days</span><strong>{data ? count(now, now + 7 * DAY) : '—'}</strong></div>
        <div><span>Good for longer</span><strong>{data ? count(now + 7 * DAY, Infinity) : '—'}</strong></div>
      </div>
      <Table rows={all ? items : soon} rowKey={(x) => x.key} search="Search a paper, bus or person" phone={{ title: 'title', end: (x) => { const [tone, text] = endState(x.until); return <span className={`pill ${tone}`}>{text}</span>; }, line: ['name', 'until', (x) => x.blocked && 'Trips blocked'] }} empty={data ? 'Nothing ends within 30 days.' : 'Loading…'}
        tools={<div className="seg" role="group" aria-label="Which">{[[false, 'Within 30 days'], [true, 'All']].map(([k, t]) => <button key={t} className={all === k ? 'on' : ''} aria-pressed={all === k} onClick={() => setAll(k)}>{t}</button>)}</div>}
        columns={[
          { key: 'title', label: 'What', cell: (x) => <strong>{x.title}</strong> }, { key: 'name', label: 'Of' }, { key: 'until', label: 'Last day', cell: (x) => day(x.until - 1) },
          { key: 'state', label: 'Status', wide: true, value: (x) => x.until, cell: (x) => { const [tone, text] = endState(x.until); return <span className="pills"><span className={`pill ${tone}`}>{text}</span>{x.blocked && <span className="pill done">Trips blocked</span>}</span>; } },
          { key: 'x', label: '', cell: (x) => (
            <span className="pills">
              {'blocked' in x && (x.blocked || x.until <= now + 7 * DAY) && <button className="ghost small" onClick={() => act(`/admin/buses/${x.id}`, { blocked: !x.blocked })}>{x.blocked ? 'Allow trips' : 'Block trips'}</button>}
              {x.phone && <a className="call" href={`tel:${x.phone.replace(/[^\d+]/g, '')}`}>Call {x.phone}</a>}
              {x.kind === 'access' && <button className="ghost small" onClick={() => act(`/admin/users/${x.id}`, { access_until: endOfDay(shiftDay(lastDayOf(Math.max(x.until, now + DAY)), 30)) })}>30 days more</button>}
              {(x.kind === 'bus' || x.kind === 'service') && <button className="ghost small" onClick={() => go('transport')}>Open transport</button>}
              {x.kind === 'person' && <button className="ghost small" onClick={() => go('people')}>Open people</button>}
            </span>) },
        ]} />
      <p className="muted small">Papers are added with a last day under Transport and People. A blocked bus starts no trip, by hand or by a schedule.</p>
    </div>
  );
}
