// For us, the people who run Routewell: customers, their plans, and the system log.
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { MapContainer, TileLayer, CircleMarker, useMapEvents } from 'react-leaflet';
import { api } from './api.js';
import { PRODUCT } from './brand.js';
import { tileProps, Resize } from './BusMap.jsx';
import PlaceSearch from './PlaceSearch.jsx';
import Table from './Table.jsx';
import ConfirmModal from './ConfirmModal.jsx';
import Account from './Account.jsx';
import { taka, lastDay, STATE } from './money.js';

const DeveloperLog = lazy(() => import('./DeveloperLog.jsx'));
const day = (ms) => (ms ? new Date(ms).toLocaleDateString() : 'never');

export default function Customers({ user, onLogout }) {
  const [tab, setTab] = useState('orgs');
  const [orgs, setOrgs] = useState([]);
  const [adding, setAdding] = useState(false);
  const [made, setMade] = useState(null);
  const [ask, setAsk] = useState(null);
  const [err, setErr] = useState('');
  const load = useCallback(() => api('/super/orgs').then(setOrgs).catch((e) => setErr(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const change = async (o, body) => {
    setErr('');
    try { await api(`/super/orgs/${o.id}`, { method: 'PATCH', body }); await load(); } catch (e) { setErr(e.message); }
  };
  const paying = orgs.filter((o) => o.billing.state === 'paid' && o.status === 'active');
  const count = (state) => orgs.filter((o) => o.billing.state === state).length;
  const sum = (list) => list.reduce((n, o) => n + o.billing.monthly, 0);
  const confirm = (message, confirmText, fn) => setAsk({ message, confirmText, onConfirm: async () => { await fn(); setAsk(null); } });

  return (
    <div className="app">
      <header className="topbar">
        <img className="logo" src="/icon.svg" alt="" />
        <div className="brand"><strong>{PRODUCT}</strong><span>{user.name}</span></div>
        <div className="seg" role="group" aria-label="Page">{[['orgs', 'Customers'], ['log', 'System log']].map(([k, t]) => <button key={k} className={tab === k ? 'on' : ''} aria-pressed={tab === k} onClick={() => setTab(k)}>{t}</button>)}</div>
        <button className="ghost" onClick={onLogout}>Logout</button>
      </header>
      <main>
        {tab === 'log' ? <Suspense fallback={<p className="muted page">Loading…</p>}><DeveloperLog /></Suspense> : (
          <div className="page wide-page">
            <h2 className="page-title">Customers</h2>
            {err && <div className="error">{err}</div>}
            {made && <div className="summary"><span>✓ {made.name} is ready. Its admin logs in with <strong>{made.email}</strong>.</span><span>Code for its riders: <strong className="code">{made.joinCode}</strong></span></div>}
            {!adding && orgs.length > 0 && (
              <div className="figures">
                <div><span>Paying customers</span><strong>{paying.length}</strong><small>{count('trial')} on trial</small></div>
                <div><span>Income per month</span><strong>{taka(sum(paying))}</strong><small>from customers who have paid</small></div>
                <div><span>Payment due</span><strong>{count('grace')}</strong><small>{count('expired')} stopped</small></div>
                <div><span>Ending in 7 days</span><strong>{orgs.filter((o) => ['trial', 'paid'].includes(o.billing.state) && o.billing.daysLeft <= 7).length}</strong><small>trial or paid</small></div>
              </div>
            )}
            {adding ? <NewCustomer onCancel={() => setAdding(false)} onDone={(m) => { setMade(m); setAdding(false); load(); }} /> : (
              <Table rows={orgs} rowKey={(o) => o.id} search="Search a customer or code" empty="No customers yet." detail={(o) => <Account key={o.billing.pricePerBus} o={o} change={change} reload={load} confirm={confirm} />}
                tools={<button onClick={() => { setMade(null); setAdding(true); }}>+ New customer</button>}
                columns={[
                  { key: 'name', label: 'Customer', cell: (o) => <strong>{o.name}</strong> },
                  { key: 'joinCode', label: 'Code', cell: (o) => <span className="code">{o.joinCode}</span> },
                  { key: 'buses', label: 'Buses', cell: (o) => <Limit key={o.maxBuses} o={o} save={(max_buses) => change(o, { max_buses })} /> },
                  { key: 'plan', label: 'Plan', value: (o) => STATE[o.billing.state][1], cell: (o) => <span className={`pill ${STATE[o.billing.state][0]}`}>{STATE[o.billing.state][1]}</span> },
                  { key: 'until', label: 'Until', value: (o) => o.billing.until, cell: (o) => lastDay(o.billing.until) },
                  { key: 'monthly', label: 'Per month', value: (o) => o.billing.monthly, cell: (o) => taka(o.billing.monthly) },
                  { key: 'users', label: 'Users' },
                  { key: 'trips30', label: 'Trips, 30 days' },
                  { key: 'lastTrip', label: 'Last trip', cell: (o) => day(o.lastTrip) },
                  { key: 'status', label: 'Access', cell: (o) => <span className={`pill ${o.status === 'active' ? 'ok' : 'bad'}`}>{o.status === 'active' ? 'On' : 'Paused'}</span> },
                  { key: 'x', label: '', cell: (o) => (
                    <span className="chips">
                      {o.status === 'active'
                        ? <button className="ghost small" onClick={() => confirm(`Pause ${o.name}? Everyone there is locked out at once, also drivers who are on a trip.`, 'Pause', () => change(o, { status: 'suspended' }))}>Pause</button>
                        : <button className="small" onClick={() => change(o, { status: 'active' })}>Resume</button>}
                      <button className="ghost small" onClick={() => confirm(`Give ${o.name} a new code? The old one stops working. People already in stay.`, 'New code', () => change(o, { new_code: true }))}>New code</button>
                    </span>) },
                ]} />
            )}
          </div>
        )}
      </main>
      <ConfirmModal open={!!ask} title="Are you sure?" message={ask?.message} confirmText={ask?.confirmText} onConfirm={ask?.onConfirm} onCancel={() => setAsk(null)} />
    </div>
  );
}

function Limit({ o, save }) {
  const [n, setN] = useState(o.maxBuses);
  return (
    <form className="limit" onSubmit={(e) => { e.preventDefault(); save(Number(n)); }}>
      {o.buses} of <input type="number" min={1} max={1000} value={n} onChange={(e) => setN(e.target.value)} aria-label={`Bus limit of ${o.name}`} required />
      {Number(n) !== o.maxBuses && <button className="small">Save</button>}
    </form>
  );
}

function Pick({ onPick }) {
  useMapEvents({ click: (e) => onPick(e.latlng) });
  return null;
}

function NewCustomer({ onDone, onCancel }) {
  const [f, setF] = useState({ name: '', max_buses: 5, price: 400, trial: 30, baseName: '', admin: '', email: '', password: '' });
  const [at, setAt] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const field = (k, label, props) => <label>{label}<input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} required {...props} /></label>;
  const pick = (p) => { setAt({ lat: p.lat, lng: p.lng }); if (p.name) setF((x) => ({ ...x, baseName: x.baseName || p.name })); };

  async function submit(e) {
    e.preventDefault();
    if (!at) return setErr('Click the map where the main location is.');
    setErr(''); setBusy(true);
    try {
      const { joinCode } = await api('/super/orgs', { method: 'POST', body: { name: f.name, max_buses: Number(f.max_buses), price_per_bus: Number(f.price), trial_days: Number(f.trial), base: { name: f.baseName, ...at }, admin: { name: f.admin, email: f.email, password: f.password } } });
      onDone({ name: f.name, email: f.email, joinCode });
    } catch (e2) { setErr(e2.message); setBusy(false); }
  }

  return (
    <form className="card builder" onSubmit={submit}>
      <div className="row wrap">{field('name', 'Customer', { placeholder: 'Company, academy, school or other organization', minLength: 2, autoFocus: true })}{field('max_buses', 'Buses in the plan', { type: 'number', min: 1, max: 1000 })}{field('price', 'Price per bus a month (৳)', { type: 'number', min: 0, max: 100000 })}{field('trial', 'Free trial, days', { type: 'number', min: 0, max: 365 })}</div>
      {field('baseName', 'Name of the main location', { placeholder: 'Shown as the last stop of every route', maxLength: 80 })}
      <span className="muted small">Main location (office, academy, factory): search or click the map. Every route starts or ends here; it cannot move once there are routes.</span>
      <div style={{ height: 320 }}>
        <MapContainer center={[23.7808, 90.4071]} zoom={11} className="map">
          <TileLayer {...tileProps} />
          <Resize />
          <Pick onPick={pick} />
          <PlaceSearch onPick={pick} />
          {at && <CircleMarker center={at} radius={9} pathOptions={{ color: '#0d443e', fillOpacity: 0.9 }} />}
        </MapContainer>
      </div>
      <div className="row wrap">{field('admin', 'First admin', { placeholder: 'Name', minLength: 2 })}{field('email', 'Email', { type: 'email' })}{field('password', 'First password', { type: 'text', minLength: 8, autoComplete: 'off' })}</div>
      {err && <div className="error">{err}</div>}
      <div className="row"><button disabled={busy}>{busy ? 'Please wait…' : 'Create customer'}</button><button type="button" className="ghost" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}
