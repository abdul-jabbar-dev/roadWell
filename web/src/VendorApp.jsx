// What a vendor sees after login: its own buses, drivers and trips, and nothing else of the organization.
import { useState } from 'react';
import { api } from './api.js';
import { PRODUCT, useOrg } from './brand.js';
import { useGet } from './useGet.js';
import { taka } from './load.jsx';
import { day } from './money.js';
import { MyFace, Pic } from './media.jsx';
import { ChangePassword } from './Password.jsx';
import Icon, { Mark } from './icons.jsx';
import Modal from './Modal.jsx';
import { Field, Form, Part, PasswordInput, PHONE } from './Form.jsx';
import { isPhone, usePhone } from './usePhone.js';
import TabBar from './TabBar.jsx';
import Table from './Table.jsx';
import { Scorecard, vendorTrips, vendorTripsPhone, endState } from './Fleet.jsx';

const PAGES = [['home', 'today', 'My dashboard', 'Dashboard'], ['transport', 'transport', 'My buses', 'Buses'], ['drivers', 'people', 'My drivers', 'Drivers'], ['trips', 'trips', 'My trips', 'Trips'], ['bill', 'reports', 'My target']];

function busState(b) {
  if (b.broken) return ['bad', 'Broken down'];
  if (b.blocked) return ['bad', 'Blocked by the office'];
  if (!b.trip) return ['done', 'No trip now'];
  if (b.trip.waiting) return ['wait', 'Waiting for driver'];
  return b.trip.online ? ['ok', 'On the road'] : ['bad', 'No signal'];
}

export default function VendorApp({ user, refresh, onLogout }) {
  const { costs } = useOrg();
  const { data, error, setError, reload } = useGet('/vendor', 20_000);
  const [page, setPage] = useState('home');
  const [open, setOpen] = useState(() => window.innerWidth > 1100), phone = usePhone();
  const [adding, setAdding] = useState(false);
  const [done, setDone] = useState('');
  const go = (p) => { setPage(p); setDone(''); if (isPhone()) setOpen(false); };
  const v = data?.vendor, active = (data?.drivers ?? []).filter((d) => d.status === 'active');
  const assign = async (bus, id) => { setError(''); try { await api(`/vendor/buses/${bus.id}/driver`, { method: 'PUT', body: { driver_id: id } }); } catch (e) { setError(e.message); } await reload(); };

  const buses = data && <Table rows={data.buses} rowKey={(b) => b.id} empty="The office has not given you a bus here yet." phone={{ title: 'name', end: 'state', line: [(b) => b.plate, 'driver'] }} columns={[
    { key: 'name', label: 'Bus', wide: true, short: (b) => b.name, value: (b) => `${b.name} ${b.plate}`, cell: (b) => <span><strong>{b.name}</strong><small className="block muted">{b.plate}</small></span> },
    { key: 'route', label: 'Drives', value: (b) => b.plans.join(', ') || b.route },
    { key: 'driver', label: 'My driver', value: (b) => data.drivers.find((d) => d.id === b.driverId)?.name, short: (b) => data.drivers.find((d) => d.id === b.driverId)?.name ?? 'No driver', cell: (b) => <select aria-label={`Driver of ${b.name}`} value={b.driverId ?? ''} onChange={(e) => assign(b, Number(e.target.value) || null)}><option value="">Not chosen</option>{active.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}{b.driverId && !active.some((d) => d.id === b.driverId) && <option value={b.driverId} disabled>{data.drivers.find((d) => d.id === b.driverId)?.name ?? 'A driver of the office'}</option>}</select> },
    { key: 'state', label: 'Status', wide: true, short: (b) => <span className={`pill ${busState(b)[0]}`}>{busState(b)[1]}</span>, value: (b) => busState(b)[1], cell: (b) => <span className="pills"><span className={`pill ${busState(b)[0]}`}>{busState(b)[1]}</span>{b.trip && <span className="muted small">{b.trip.driver}</span>}</span> },
    { key: 'service', label: 'Next service', value: (b) => b.serviceDue, cell: (b) => (b.serviceDue ? day(b.serviceDue - 1) : '—') },
  ]} />;
  const drivers = data && <Table rows={data.drivers} rowKey={(d) => d.id} empty="No driver yet." phone={{ title: 'name', end: 'status', line: ['phone', 'bus'] }} columns={[
    { key: 'name', label: 'Driver', cell: (d) => <strong>{d.name}</strong> }, { key: 'phone', label: 'Phone', short: (d) => d.phone, cell: (d) => (d.phone ? <a href={`tel:${d.phone.replace(/[^\d+]/g, '')}`}>{d.phone}</a> : '—') },
    { key: 'bus', label: 'Bus', value: (d) => data.buses.filter((b) => b.driverId === d.id).map((b) => b.name).join(', ') || null },
    { key: 'licence', label: 'Licence', cell: (d) => (d.licence ? <span className="pills">{day(d.licence - 1)} <span className={`pill ${endState(d.licence)[0]}`}>{endState(d.licence)[1]}</span></span> : <span className="muted">Not at the office</span>) },
    { key: 'status', label: 'Access', value: (d) => d.status, cell: (d) => (d.status !== 'active' ? <span className="pill wait">Waiting for the office</span> : d.until != null && d.until <= Date.now() ? <span className="pill bad">Ended</span> : <span className="pill ok">{d.until ? `Until ${day(d.until - 1)}` : 'Active'}</span>) },
  ]} />;
  const title = PAGES.find(([id]) => id === page)[2];

  return (
    <div className="app admin-app vendor-app tabbed">
      <header className="topbar">
        <button className="ghost burger" onClick={() => setOpen(!open)} aria-label="Menu" aria-expanded={open}><Icon name="menu" /></button>
        <span className="mark"><Pic id={user.logo} alt=""><Mark /></Pic></span>
        <span className="crumb org"><Icon name="branches" /><strong>{user.org.name}</strong></span><i className="slash" aria-hidden="true">/</i>
        <span className="crumb place"><Icon name="transport" /><strong>{v?.name ?? PRODUCT}</strong></span>
        <span className="grow" /><MyFace user={user} refresh={refresh} />
      </header>
      <div className="body">
        {(open || !phone) && <nav className={open ? 'sidebar' : 'sidebar rail'} aria-label="Pages">
          <p className="side-note"><strong>{v?.name}</strong>Vendor account</p>
          {PAGES.map(([id, icon, label]) => <button key={id} className={page === id ? 'item active' : 'item'} title={label} aria-current={page === id ? 'page' : undefined} onClick={() => go(id)}><Icon name={icon} /> {label}</button>)}
          <hr /><ChangePassword /><button className="item" title="Logout" onClick={onLogout}><Icon name="logout" /> Logout</button>
        </nav>}
        <main><div className="page wide-page">
          <header className="head"><div><h1>{title}</h1><p>{user.org.name} · {new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p></div>{['home', 'drivers'].includes(page) && data && <button onClick={() => { setDone(''); setAdding(true); }}>Add my driver</button>}</header>
          {error && <div className="error" role="alert">{error}</div>}
          {done && <div className="summary" role="status">{done}</div>}
          {!data && !error && <p className="muted">Loading…</p>}
          {data && page === 'home' && <>
            <p className="note">You see only your own buses and drivers. Other vendors do not see yours.</p>
            <div className="figures">
              <div><span>My buses on the road</span><strong>{data.buses.filter((b) => b.trip && !b.trip.waiting).length}</strong><small className="keep">of {data.buses.length}</small></div>
              <div><span>On time</span><strong>{v.percent == null ? '—' : `${v.percent}%`}</strong><small className="keep">target {v.target}%</small></div>
              <div><span>Trips this month</span><strong>{v.trips}</strong></div>
              {costs && <div><span>Bill so far, estimated</span><strong>{taka(v.bill)}</strong></div>}
            </div>
            <h2>My buses today</h2>{buses}<h2>My drivers</h2>{drivers}
          </>}
          {data && page === 'transport' && buses}
          {data && page === 'drivers' && drivers}
          {data && page === 'trips' && <Table rows={data.trips} rowKey={(t) => t.id} columns={vendorTrips} phone={vendorTripsPhone} search="Search route, bus or driver" empty="No finished trip this month." />}
          {data && page === 'bill' && <section className="box stacked"><h2>This month</h2><Scorecard v={v} />{costs && <p className="muted small">An estimate from the finished trips. The office makes the real bill.</p>}</section>}
        </div></main>
        {open && <div className="scrim" onClick={() => setOpen(false)} />}
      </div>
      {phone && <TabBar className="phone-bar" pages={PAGES.slice(0, 4).map(([id, icon, , short]) => [id, icon, short])} current={open ? null : page} go={go}>
        <button aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="menu" size={20} /><span>More</span></button>
      </TabBar>}
      {adding && <AddMine onClose={() => setAdding(false)} onDone={(name) => { setAdding(false); setDone(`${name} is written down. The office lets them in, then you can choose a bus for them.`); reload(); }} />}
    </div>
  );
}

function AddMine({ onClose, onDone }) {
  const [f, setF] = useState({ name: '', phone: '', email: '', password: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => { await api('/vendor/drivers', { method: 'POST', body: f }); onDone(f.name); };
  return (
    <Modal title="Add my driver" lead="They can log in when the office has let them in." onClose={onClose}>
      <Form onSave={save} submit="Add driver" saving="Adding…">
        <Field label="Name"><input value={f.name} onChange={set('name')} required minLength={2} maxLength={80} /></Field>
        <Field label="Phone"><input {...PHONE} value={f.phone} onChange={set('phone')} required /></Field>
        <Part title="Login">
          <p className="help">Give both to the driver: they log in with them.</p>
          <Field label="Email"><input type="email" value={f.email} onChange={set('email')} placeholder="e.g. karim@example.com" required autoComplete="off" /></Field>
          <Field label="Password" hint="8 characters or more"><PasswordInput value={f.password} onChange={set('password')} required minLength={8} autoComplete="new-password" /></Field>
        </Part>
      </Form>
    </Modal>
  );
}
