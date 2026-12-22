import { useCallback, useEffect, useState } from 'react';
import { MapContainer, TileLayer, Polyline, CircleMarker, Tooltip } from 'react-leaflet';
import { api, connectSocket, BUS_STATUS } from './api.js';
import Trips from './Trips.jsx';
import RouteBuilder from './RouteBuilder.jsx';
import { waypoints } from './EditablePath.jsx';
import { tileProps, Resize } from './BusMap.jsx';
import Table from './Table.jsx';
import { routeColumns } from './Timetable.jsx';
import { BUS_ICONS, BUS_TYPES, iconOf } from './busIcons.js';
import ConfirmModal from './ConfirmModal.jsx';
import { useOrg } from './brand.js';

function useLoad() {
  const [data, setData] = useState({ routes: [], buses: [], users: [], depots: [], base: null, org: null });
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    try {
      const [routes, buses, users, depots, base, org] = await Promise.all([api('/routes'), api('/buses'), api('/admin/users'), api('/depots'), api('/base'), api('/admin/org')]);
      setData({ routes, buses, users, depots, base, org });
    } catch (e) { setErr(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const s = connectSocket();
    s.on('config:changed', () => { load(); window.dispatchEvent(new Event('membership')); }); // the plan may have changed too
    return () => s.close();
  }, [load]);
  return { ...data, err, setErr, load };
}

export default function Admin({ tab, go, focus, newTrip }) {
  const d = useLoad();
  const [building, setBuilding] = useState(false);
  const [ask, setAsk] = useState(null);
  const newRoute = () => { setBuilding(true); go('routes'); };
  const exec = async (fn, a) => {
    d.setErr('');
    try { await fn(...a); await d.load(); } catch (e) { d.setErr(e.message); }
  };
  const run = (fn, confirmMsg) => async (...a) => {
    if (confirmMsg) return setAsk({ message: confirmMsg, onConfirm: async () => { await exec(fn, a); setAsk(null); } });
    await exec(fn, a);
  };

  return (
    <div className="admin">
      {d.err && <div className="error">{d.err}</div>}
      {tab === 'trips' && <Trips onNewRoute={newRoute} focus={focus} newTrip={newTrip} />}
      {tab === 'routes' && <Routes d={d} run={run} building={building} setBuilding={setBuilding} />}
      {tab === 'buses' && <Buses d={d} run={run} />}
      {tab === 'users' && <Users d={d} run={run} />}
      <ConfirmModal open={!!ask} {...(!/^Delete/.test(ask?.message) && { title: 'Are you sure?', confirmText: 'Yes' })} message={ask?.message} onConfirm={ask?.onConfirm} onCancel={() => setAsk(null)} />
    </div>
  );
}

function Routes({ d, run, building, setBuilding }) {
  const { base } = useOrg();
  const [hover, setHover] = useState(null);
  const [slot, setSlot] = useState(null); // where the route form is shown
  const [editing, setEditing] = useState(null); // the route being edited, as it was when Edit was pressed
  const shown = d.routes.find((r) => r.id === hover);
  const open = building || !!editing;
  const close = () => { setBuilding(false); setEditing(null); setHover(null); d.load(); };
  const remove = run(async () => {
    await api(`/admin/routes/${editing.id}`, { method: 'DELETE' });
    setEditing(null);
    setHover(null);
  }, editing && `Delete route "${editing.name}" with its stops?`);

  return (
    <div className={`split admin-split${open ? '' : ' over-table'}`}>
      {open && <aside className="panel builder" ref={setSlot} />}
      {!open && (
        <section className="under">
          <Table rows={d.routes} rowKey={(r) => r.id} search="Search a route or stop" empty="No routes yet."
            columns={[...routeColumns, { key: 'edit', label: '', cell: () => <button className="ghost small" tabIndex={-1}>✎ Edit</button> }]}
            onRow={setEditing} onHover={(r) => setHover(r?.id ?? null)}
            tools={<button onClick={() => setBuilding(true)}>+ New route</button>} />
        </section>
      )}

      <MapContainer center={[base.lat, base.lng]} zoom={12} className="map">
        <TileLayer {...tileProps} />
        <Resize />
        {open ? slot && (
          <RouteBuilder key={editing?.id ?? 'new'} panel={slot} base={d.base} depots={d.depots} count={d.routes.length} route={editing}
            onCancel={close} onDelete={remove}
            onDone={async () => { await d.load(); close(); }} />
        ) : <>
          {d.routes.map((r) => (
            <Polyline key={r.id} smoothFactor={0.3} positions={r.path ?? waypoints(r.stops).map((p) => [p.lat, p.lng])} pathOptions={{ color: r.color, weight: hover === r.id ? 8 : 5, opacity: !hover || hover === r.id ? 0.8 : 0.25 }} />
          ))}
          {shown?.stops.map((s) => (
            <CircleMarker key={s.id} center={[s.lat, s.lng]} radius={7} pathOptions={{ color: '#fff', weight: 2, fillColor: shown.color, fillOpacity: 1 }}>
              <Tooltip permanent direction="top">{s.name}</Tooltip>
            </CircleMarker>
          ))}
        </>}
      </MapContainer>
    </div>
  );
}

function Buses({ d, run }) {
  const blank = { name: '', plate: '', icon: 'bus', audience: 'all', default_route_id: '', default_driver_id: '' };
  const [f, setF] = useState(blank);
  const [adding, setAdding] = useState(false);
  const drivers = d.users.filter((u) => u.role === 'driver');
  const patch = (id, body) => run(() => api(`/admin/buses/${id}`, { method: 'PATCH', body }))();
  const num = (v) => (v === '' ? null : Number(v));
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const routeOptions = <><option value="">No default</option>{d.routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</>;
  const driverOptions = <><option value="">No default</option>{drivers.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</>;
  const iconOptions = Object.entries(BUS_ICONS).map(([k, i]) => <option key={k} value={k}>{i.emoji} {i.label}</option>);
  const typeOptions = Object.entries(BUS_TYPES).map(([k, label]) => <option key={k} value={k}>{label}</option>);
  const nameOf = (list, id) => list.find((x) => x.id === id)?.name ?? '';

  return (
    <div className="page wide-page">
      <h2 className="page-title">Buses</h2>
      <p className="muted">The default route and driver are filled in when you choose the bus for a new trip. You can still change them there.</p>
      <Table rows={d.buses} rowKey={(b) => b.busId} search="Search bus, plate, route or driver" empty="No buses yet. Add one below."
        columns={[
          { key: 'icon', label: 'Icon', value: (b) => iconOf(b).label, cell: (b) => <span className="icon-pick" title={iconOf(b).label}>{iconOf(b).emoji}<select aria-label={`Icon of ${b.name}`} value={b.icon ?? 'bus'} onChange={(e) => patch(b.busId, { icon: e.target.value })}>{iconOptions}</select></span> },
          { key: 'name', label: 'Name', cell: (b) => <Cell key={b.name} value={b.name} label={`Name of ${b.name}`} save={(name) => name && patch(b.busId, { name })} /> },
          { key: 'plate', label: 'Plate', cell: (b) => <Cell key={b.plate} value={b.plate} label={`Plate of ${b.name}`} save={(plate) => plate && patch(b.busId, { plate })} /> },
          { key: 'audience', label: 'Type', value: (b) => BUS_TYPES[b.audience === 'priority' ? 'priority' : 'all'], cell: (b) => <select aria-label={`Type of ${b.name}`} className={b.audience === 'priority' ? 'fc-select' : ''} value={b.audience === 'priority' ? 'priority' : 'all'} onChange={(e) => patch(b.busId, { audience: e.target.value })}>{typeOptions}</select> },
          { key: 'route', label: 'Default route', value: (b) => nameOf(d.routes, b.defaultRouteId), cell: (b) => <select aria-label={`Default route of ${b.name}`} value={b.defaultRouteId ?? ''} onChange={(e) => patch(b.busId, { default_route_id: num(e.target.value) })}>{routeOptions}</select> },
          { key: 'driver', label: 'Default driver', value: (b) => nameOf(drivers, b.defaultDriverId), cell: (b) => <select aria-label={`Default driver of ${b.name}`} value={b.defaultDriverId ?? ''} onChange={(e) => patch(b.busId, { default_driver_id: num(e.target.value) })}>{driverOptions}</select> },
          { key: 'now', label: 'Now', value: (b) => (b.trip ? `On a trip ${b.trip.driverName}` : 'Free'), cell: (b) => (b.trip ? <><span className={`pill ${b.online ? 'ok' : 'wait'}`}>{b.paused ? 'Paused' : 'On a trip'}</span> <span className="muted small">{nameOf(d.routes, b.routeId)} · {b.trip.driverName}</span></> : <span className="pill done">Free</span>) },
          { key: 'status', label: 'Condition', value: (b) => b.status ?? '', cell: (b) => (
            <select aria-label={`Condition of ${b.name}`} value={b.status ?? ''} onChange={(e) => patch(b.busId, { status: e.target.value || null })}>
              <option value="">Working</option>
              {Object.entries(BUS_STATUS).map(([k, [, text]]) => <option key={k} value={k}>{text}</option>)}
            </select>) },
          { key: 'x', label: '', cell: (b) => <button className="ghost small" aria-label={`Delete ${b.name}`} onClick={run(() => api(`/admin/buses/${b.busId}`, { method: 'DELETE' }), `Delete ${b.name}?`)}>✕</button> },
        ]} />
      <form className="card add" onSubmit={async (e) => { e.preventDefault(); setAdding(true); try { await run(async () => { await api('/admin/buses', { method: 'POST', body: { ...f, default_route_id: num(f.default_route_id), default_driver_id: num(f.default_driver_id) } }); setF(blank); })(); } finally { setAdding(false); } }}>
        <h3>Add a bus</h3>
        <label>Icon<select value={f.icon} onChange={set('icon')}>{iconOptions}</select></label>
        <label>Type<select value={f.audience} onChange={set('audience')}>{typeOptions}</select></label>
        <label>Name<input placeholder="Bus 3" value={f.name} onChange={set('name')} required /></label>
        <label>Plate<input placeholder="DHAKA-METRO-03" value={f.plate} onChange={set('plate')} required /></label>
        <label>Default route<select value={f.default_route_id} onChange={set('default_route_id')}>{routeOptions}</select></label>
        <label>Default driver<select value={f.default_driver_id} onChange={set('default_driver_id')}>{driverOptions}</select></label>
        <button disabled={adding}>{adding ? 'Adding…' : 'Add bus'}</button>
      </form>
    </div>
  );
}

/** Text in a table that saves when you leave the box or press Enter. */
function Cell({ value: saved, label, save, ...rest }) {
  const [value, setValue] = useState(saved ?? '');
  const commit = () => { if (value.trim() !== (saved ?? '')) save(value.trim()); };
  return <input className="cell" aria-label={label} value={value} onChange={(e) => setValue(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }} {...rest} />;
}

function Users({ d, run }) {
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '', role: 'driver' });
  const [done, setDone] = useState('');
  const [role, setRole] = useState('');
  const [adding, setAdding] = useState(false);
  const waiting = d.users.filter((u) => u.status === 'pending'), members = d.users.filter((u) => u.status !== 'pending');
  return (
    <div className="page wide-page">
      <h2 className="page-title">Users</h2>
      {d.org && <div className="summary"><span>Code to join <strong className="code">{d.org.joinCode}</strong></span><span className="muted small">Give it to your riders. They create an account, enter the code, and wait here until you let them in.</span></div>}
      {waiting.length > 0 && (
        <section aria-label="Waiting to be let in">
          <h4>Waiting to be let in ({waiting.length})</h4>
          {waiting.map((u) => (
            <div className="bus-row" key={u.id}>
              <span><strong>{u.name}</strong> <span className="muted">{u.email}</span></span>
              <span className="chips">
                <button onClick={run(() => api(`/admin/users/${u.id}`, { method: 'PATCH', body: { status: 'active' } }))}>Let in</button>
                <button className="ghost" onClick={run(() => api(`/admin/users/${u.id}`, { method: 'DELETE' }), `Turn away ${u.email}?`)}>Turn away</button>
              </span>
            </div>
          ))}
        </section>
      )}
      <Table rows={role ? members.filter((u) => u.role === role) : members} rowKey={(u) => u.id} search="Search name, email or phone" empty="No users."
        tools={<div className="seg" role="group" aria-label="Role">{[['', 'All'], ['driver', 'Drivers'], ['rider', 'Riders'], ['admin', 'Admins']].map(([k, t]) => <button key={k} className={role === k ? 'on' : ''} aria-pressed={role === k} onClick={() => setRole(k)}>{t}</button>)}</div>}
        columns={[
          { key: 'name', label: 'Name', cell: (u) => <span className="person"><i className="avatar">{u.name.slice(0, 1)}</i><strong>{u.name}</strong></span> },
          { key: 'email', label: 'Email' },
          { key: 'phone', label: 'Phone', cell: (u) => <Cell key={u.phone} type="tel" placeholder="Add number" value={u.phone} label={`Phone of ${u.name}`} save={(phone) => run(() => api(`/admin/users/${u.id}`, { method: 'PATCH', body: { phone } }))()} /> },
          { key: 'role', label: 'Role', cell: (u) => (
            <select aria-label={`Role of ${u.name}`} value={u.role} onChange={(e) => { const role = e.target.value; run(() => api(`/admin/users/${u.id}`, { method: 'PATCH', body: { role } }), `Make ${u.email} a ${role}?`)(); /* the list shows the old role again before the answer */ }}>
              <option value="rider">rider</option><option value="driver">driver</option><option value="admin">admin</option>
            </select>) },
          { key: 'priority', label: 'Type', cell: (u) => u.role !== 'rider' ? <span className="muted">—</span> : (
            <select aria-label={`Type of ${u.name}`} value={u.priority ? 'priority' : 'regular'} onChange={(e) => run(() => api(`/admin/users/${u.id}`, { method: 'PATCH', body: { priority: e.target.value === 'priority' } }))()}>
              <option value="regular">Regular</option><option value="priority">Priority</option>
            </select>) },
          { key: 'x', label: '', cell: (u) => <button className="ghost small" aria-label={`Delete ${u.name}`} onClick={run(() => api(`/admin/users/${u.id}`, { method: 'DELETE' }), `Delete ${u.email}?`)}>✕</button> },
        ]} />
      <h4>Register a new driver</h4>
      <p className="muted small">Choose a password and give it to the driver with the email. To promote someone already listed, change their role above. A rider with the type “Priority” (an officer, teacher or manager, for example) is picked up first; only an admin can set it.</p>
      {done && <div className="summary">{done}</div>}
      <form className="row wrap" onSubmit={async (e) => {
        e.preventDefault();
        setDone('');
        setAdding(true);
        try {
          await run(async () => {
            await api('/admin/users', { method: 'POST', body: f });
            setDone(`✓ ${f.name} registered as ${f.role}. They can log in with ${f.email}.`);
            setF({ ...f, name: '', email: '', phone: '', password: '' });
          })();
        } finally { setAdding(false); }
      }}>
        <input placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
        <input type="email" placeholder="Email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required />
        <input type="tel" placeholder="Phone, e.g. 01700000000" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required={f.role === 'driver'} />
        <input type="password" placeholder="Password (min 8)" minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required />
        <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
          <option value="driver">driver</option><option value="admin">admin</option>
        </select>
        <button disabled={adding}>{adding ? 'Registering…' : 'Register'}</button>
      </form>
    </div>
  );
}
