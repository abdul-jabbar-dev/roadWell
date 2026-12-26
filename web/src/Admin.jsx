import { useCallback, useEffect, useState } from 'react';
import { Polyline, CircleMarker, Tooltip } from 'react-leaflet';
import { api, connectSocket, BUS_STATUS } from './api.js';
import Trips from './Trips.jsx';
import { FarPill } from './offRoad.jsx';
import RouteBuilder from './RouteBuilder.jsx';
import { waypoints } from './EditablePath.jsx';
import MapView, { Reach } from './OneMap.jsx';
import Table, { Cell } from './Table.jsx';
import { routeColumns, routePhone } from './Timetable.jsx';
import { BUS_ICONS, BUS_TYPES, iconOf } from './busIcons.js';
import ConfirmModal from './ConfirmModal.jsx';
import VehiclePlaces, { setActive, isFull } from './VehiclePlaces.jsx';
import BusLimit from './BusLimit.jsx';
import { PLACES } from './billingWords.js';
import { useOrg } from './brand.js';
import { usePlace, homeBranch, BranchSelect } from './place.jsx';
import { endOfDay, lastDayOf } from './DayPicker.jsx';
import { endState } from './Fleet.jsx';
import { day } from './money.js';
import { JoinCode } from './Branches.jsx';
import { AccessForm } from './Team.jsx';
import Modal from './Modal.jsx';
import Types from './Types.jsx';
import { To } from './links.jsx';
import { Consequences } from './Item.jsx';
import { Field, Form, Group, More, Option, Part, PasswordInput, PHONE } from './Form.jsx';
import { capacityOf, DRIVER_TYPE } from './load.jsx';
import { Face, Pic, MediaModal, useFiles } from './media.jsx';

function useLoad() {
  const { inPlace, can } = usePlace(), office = can('buses');
  const [data, setData] = useState({ routes: [], buses: [], users: [], depots: [], base: null, org: null, types: null, fleet: [], vendors: [] });
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    try {
      const [routes, buses, users, depots, base, org, types, fleet, vendors] = await Promise.all([api('/routes'), api('/buses'), api('/admin/users'), api('/depots'), api('/base'), api('/admin/org'), api('/admin/types'), api('/admin/fleet'), office ? api('/admin/vendors') : []]);
      setData({ routes, buses, users, depots, base, org, types, fleet, vendors });
    } catch (e) { setErr(e.message); }
  }, [office]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const s = connectSocket();
    s.on('config:changed', load);
    return () => s.close();
  }, [load]);
  return {
    ...data, err, setErr, load,
    routes: data.routes.filter((r) => inPlace(r.branch_id)), buses: data.buses.filter((b) => !b.guest && inPlace(b.branchId)), users: data.users.filter((u) => inPlace(u.branchId)),
  };
}

export default function Admin({ tab, sub, go, focus, formKey, prefill }) {
  const d = useLoad();
  const [building, setBuilding] = useState(false);
  const [ask, setAsk] = useState(null);
  const newRoute = () => { setBuilding(true); go('routes'); };
  const exec = async (fn, a) => {
    d.setErr('');
    try { await fn(...a); await d.load(); } catch (e) { d.setErr(e.message); }
  };
  const [started, setStarted] = useState(null); // what the last new trip said, until another page or form is opened
  useEffect(() => { if (tab !== 'trips' || sub === 'new') setStarted(null); }, [tab, sub]);
  /** `about`: { kind, id } of what is deleted, to show what goes with it, or { text }. */
  const run = (fn, confirmMsg, about) => async (...a) => {
    if (confirmMsg) return setAsk({ about, title: confirmMsg, onConfirm: async () => { await exec(fn, a); setAsk(null); } });
    await exec(fn, a);
  };

  return (
    <div className="admin">
      {d.err && <div className="error">{d.err}</div>}
      {tab === 'trips' && <Trips key={formKey} types={d.types ?? []} onSeats={(id) => go(`trips/seats-${id}`)} onNewRoute={newRoute} focus={focus} form={formKey > 0} prefill={prefill} onForm={(open, result = null) => { setStarted(result); go(open ? 'trips/new' : 'trips'); }} started={started} />}
      {tab === 'routes' && <Routes d={d} run={run} building={building} setBuilding={setBuilding} />}
      {tab === 'transport' && (sub === 'types' ? <Types types={d.types} buses={d.buses} reload={d.load} go={go} /> : <Buses d={d} run={run} go={go} />)}
      {tab === 'people' && <People d={d} run={run} />}
      <ConfirmModal open={!!ask} title={ask?.title} confirmText={/^(Delete|Deactivate)/.exec(ask?.title)?.[0] ?? 'Yes'} onConfirm={ask?.onConfirm} onCancel={() => setAsk(null)}>{ask?.about && (ask.about.text ? <p className="muted">{ask.about.text}</p> : <Consequences {...ask.about} />)}</ConfirmModal>
    </div>
  );
}

const branchName = (place, id) => place.branches.find((b) => b.id === id)?.name ?? 'Whole organization';

function Routes({ d, run, building, setBuilding }) {
  const place = usePlace();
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
  }, editing && `Delete route "${editing.name}" with its stops?`, editing && { kind: 'route', id: editing.id });

  return (
    <div className={`split admin-split${open ? '' : ' over-table'}`}>
      {open && <aside className="panel builder" ref={setSlot} />}
      {!open && (
        <section className="under">
          <Table rows={d.routes} rowKey={(r) => r.id} search="Search a route or stop" empty="No routes yet."
            phone={routePhone} columns={[...routeColumns, ...(place.id === 'all' && place.branches.length ? [{ key: 'branch', label: 'Branch', value: (r) => branchName(place, r.branch_id) }] : []), { key: 'edit', label: '', cell: (r) => <span className="row"><FarPill route={r} /><To kind="route" id={r.id} className="button-link">Connections</To><button className="ghost small" onClick={() => setEditing(r)}>✎ Edit</button></span> }]}
            onRow={setEditing} onHover={(r) => setHover(r?.id ?? null)}
            tools={<button onClick={() => setBuilding(true)}>+ New route</button>} />
        </section>
      )}

      <MapView center={[base.lat, base.lng]} zoom={12}>
        {open ? slot && (
          <RouteBuilder key={editing?.id ?? 'new'} panel={slot} base={d.base} depots={d.depots} count={d.routes.length} route={editing} branch={editing ? editing.branch_id ?? null : homeBranch(place)}
            onCancel={close} onDelete={remove}
            onDone={async () => { await d.load(); close(); }} />
        ) : <>
          <Reach points={d.routes.flatMap((r) => r.stops.map((s) => [s.lat, s.lng]))} />
          {d.routes.map((r) => (
            <Polyline key={r.id} smoothFactor={0.3} positions={r.path ?? waypoints(r.stops).map((p) => [p.lat, p.lng])} pathOptions={{ color: r.color, weight: hover === r.id ? 8 : 5, opacity: !hover || hover === r.id ? 0.8 : 0.25 }} />
          ))}
          {shown?.stops.map((s) => (
            <CircleMarker key={s.id} center={[s.lat, s.lng]} radius={7} pathOptions={{ color: '#fff', weight: 2, fillColor: shown.color, fillOpacity: 1 }}>
              <Tooltip permanent direction="top">{s.name}</Tooltip>
            </CircleMarker>
          ))}
        </>}
      </MapView>
    </div>
  );
}

function Buses({ d, run, go }) {
  const place = usePlace();
  const [open, setOpen] = useState(false);
  const [branch, setBranch] = useState(() => homeBranch(place));
  const blank = { name: '', plate: '', icon: 'bus', audience: 'all', type_id: '', default_route_id: '', default_driver_id: '' };
  const kindOptions = (now) => <><option value="">No type</option>{(d.types ?? []).filter((t) => t.status === 'active' || t.id === now).map((t) => <option key={t.id} value={t.id}>{t.name}, {capacityOf(t)}</option>)}</>;
  const [f, setF] = useState(blank);
  const photos = useFiles('bus');
  const [turn, setTurn] = useState(0); // asks for the deactivated ones again
  const facts = (b) => d.fleet.find((f) => f.id === b.busId) ?? {};
  const soon = d.buses.filter((b) => facts(b).serviceDue != null && facts(b).serviceDue <= Date.now() + 7 * 86_400_000);
  const [media, setMedia] = useState(null); // the bus whose picture and papers are open
  const [full, setFull] = useState(false); // a new bus did not fit into the plan
  const drivers = d.users.filter((u) => u.role === 'driver');
  const patch = (id, body) => run(() => api(`/admin/buses/${id}`, { method: 'PATCH', body }))();
  const num = (v) => (v === '' ? null : Number(v));
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const routeOptions = <><option value="">None</option>{d.routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</>;
  const driverOptions = <><option value="">None</option>{drivers.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</>;
  const iconOptions = Object.entries(BUS_ICONS).map(([k, i]) => <option key={k} value={k}>{i.emoji} {i.label}</option>);
  const typeOptions = Object.entries(BUS_TYPES).map(([k, label]) => <option key={k} value={k}>{label}</option>);
  const nameOf = (list, id) => list.find((x) => x.id === id)?.name ?? '';

  return (
    <div className="page wide-page">
      <header className="head"><div><h1>Transport</h1><p><button className="link" onClick={() => go('transport/types')}>Transport types</button><span className="hint"> · The usual route and driver are filled in for a new trip.</span></p></div><button onClick={() => setOpen(true)}>Add a bus</button></header>
      {soon.length > 0 && <p className="note">Service due: {soon.map((b) => `${b.name}, ${day(facts(b).serviceDue - 1)}`).join('; ')}</p>}
      <Table rows={d.buses} rowKey={(b) => b.busId} detail={(b) => <BusFacts bus={b} f={facts(b)} vendors={d.vendors} save={(body) => patch(b.busId, body)} />} search="Search bus, plate, route or driver" empty="No buses yet. Add the first one."
        phone={{ title: 'name', end: 'now', line: ['plate', 'driver', (b) => b.status && <span className="low">{BUS_STATUS[b.status]?.[1] ?? b.status}</span>, (b) => facts(b).blocked && <span className="low">Trips blocked</span>], pic: (b) => iconOf(b).emoji }}
        columns={[
          { key: 'icon', label: 'Icon', value: (b) => iconOf(b).label, cell: (b) => <span className="icon-pick" title={iconOf(b).label}>{iconOf(b).emoji}<select aria-label={`Icon of ${b.name}`} value={b.icon ?? 'bus'} onChange={(e) => patch(b.busId, { icon: e.target.value })}>{iconOptions}</select></span> },
          { key: 'photo', label: 'Photo and papers', cell: (b) => <button type="button" className="thumb" aria-label={`Photo and papers of ${b.name}`} onClick={() => setMedia(b)}><Pic id={photos.of(b.busId)} alt="">📷</Pic></button> },
          { key: 'name', label: 'Name', short: (b) => b.name, cell: (b) => <Cell key={b.name} value={b.name} label={`Name of ${b.name}`} save={(name) => name && patch(b.busId, { name })} /> },
          ...(d.vendors.length ? [{ key: 'vendor', label: 'Owner', value: (b) => facts(b).vendor ?? 'Own bus' }] : []),
          { key: 'links', label: '', cell: (b) => <To kind="bus" id={b.busId} className="button-link">Connections</To> },
          { key: 'plate', label: 'Plate', short: (b) => b.plate, cell: (b) => <Cell key={b.plate} value={b.plate} label={`Plate of ${b.name}`} save={(plate) => plate && patch(b.busId, { plate })} /> },
          { key: 'type', label: 'Type', value: (b) => nameOf(d.types ?? [], b.typeId), cell: (b) => <select aria-label={`Transport type of ${b.name}`} value={b.typeId ?? ''} onChange={(e) => patch(b.busId, { type_id: num(e.target.value) })}>{kindOptions(b.typeId)}</select> },
          { key: 'audience', label: 'For', value: (b) => BUS_TYPES[b.audience === 'priority' ? 'priority' : 'all'], cell: (b) => <select aria-label={`Who ${b.name} is for`} className={b.audience === 'priority' ? 'fc-select' : ''} value={b.audience === 'priority' ? 'priority' : 'all'} onChange={(e) => patch(b.busId, { audience: e.target.value })}>{typeOptions}</select> },
          { key: 'route', label: 'Usual route', value: (b) => nameOf(d.routes, b.defaultRouteId), cell: (b) => <select aria-label={`Default route of ${b.name}`} value={b.defaultRouteId ?? ''} onChange={(e) => patch(b.busId, { default_route_id: num(e.target.value) })}>{routeOptions}</select> },
          { key: 'driver', label: 'Usual driver', value: (b) => nameOf(drivers, b.defaultDriverId), short: (b) => nameOf(drivers, b.defaultDriverId), cell: (b) => <select aria-label={`Default driver of ${b.name}`} value={b.defaultDriverId ?? ''} onChange={(e) => patch(b.busId, { default_driver_id: num(e.target.value) })}>{driverOptions}</select> },
          { key: 'now', label: 'Now', value: (b) => (b.trip ? `On a trip ${b.trip.driverName}` : 'Free'), short: (b) => (b.trip ? <span className={`pill ${b.online ? 'ok' : 'wait'}`}>{b.paused ? 'Paused' : 'On a trip'}</span> : 'Free'), cell: (b) => (b.trip ? <><span className={`pill ${b.online ? 'ok' : 'wait'}`}>{b.paused ? 'Paused' : 'On a trip'}</span> <span className="muted small">{nameOf(d.routes, b.routeId)} · {b.trip.driverName}</span></> : <span className="pill done">Free</span>) },
          { key: 'service', label: 'Next service', value: (b) => facts(b).serviceDue, cell: (b) => { const u = facts(b).serviceDue; return <span className="pills">{u == null ? <span className="muted">Not set</span> : endState(u)[0] === 'ok' ? day(u - 1) : <span className={`pill ${endState(u)[0]}`}>{day(u - 1)}</span>}{facts(b).blocked && <span className="pill bad">Trips blocked</span>}</span>; } },
          { key: 'status', label: 'Condition', value: (b) => b.status ?? '', cell: (b) => (
            <select aria-label={`Condition of ${b.name}`} value={b.status ?? ''} onChange={(e) => patch(b.busId, { status: e.target.value || null })}>
              <option value="">Working</option>
              {Object.entries(BUS_STATUS).map(([k, [, text]]) => <option key={k} value={k}>{text}</option>)}
            </select>) },
          ...((place.company ? place.branches.length : place.branches.length > 1) ? [{ key: 'branch', label: 'Branch', value: (b) => branchName(place, b.branchId), cell: (b) => <BranchSelect bare label={`Branch of ${b.name}`} value={b.branchId} onChange={(id) => patch(b.busId, { branch_id: id })} /> }] : []),
          { key: 'x', label: '', cell: (b) => <span className="row"><button className="ghost small" aria-label={`${PLACES.deactivate} ${b.name}`} onClick={run(async () => { await setActive(b.busId, false); setTurn((n) => n + 1); }, `${PLACES.deactivate} ${b.name}?`, { text: PLACES.sure })}>{PLACES.deactivate}</button><button className="ghost small" aria-label={`Delete ${b.name}`} onClick={run(() => api(`/admin/buses/${b.busId}`, { method: 'DELETE' }), `Delete ${b.name}?`, { kind: 'bus', id: b.busId })}>✕</button></span> },
        ]} />
      <VehiclePlaces key={turn} off inPlace={place.inPlace} onDone={d.load} />
      {full && <BusLimit extra={1} onClose={() => setFull(false)} onDone={async () => { setTurn((n) => n + 1); await d.load(); }} />}
      {media && <MediaModal title={media.name} kind="bus" paper="bus_paper" owner={media.busId} id={photos.of(media.busId)} onChange={photos.reload} onClose={() => setMedia(null)} />}
      {open && <Modal title="Add a bus" onClose={() => setOpen(false)}><Form submit="Add bus" saving="Adding…" onSave={async () => {
        try { await api('/admin/buses', { method: 'POST', body: { ...f, branch_id: branch, type_id: num(f.type_id), default_route_id: num(f.default_route_id), default_driver_id: num(f.default_driver_id) } }); } catch (e) {
          if (!isFull(e)) throw e;
          setOpen(false); setFull(true); return; // what was typed stays for the next try
        }
        setF(blank); setOpen(false); await d.load();
      }}>
        <Field label="Name" hint="What people call it, on the map and in lists."><input placeholder="e.g. Bus 3" value={f.name} onChange={set('name')} required /></Field>
        <Field label="Number plate"><input placeholder="e.g. DHAKA-METRO-03" value={f.plate} onChange={set('plate')} required /></Field>
        <Field label="Transport type" hint="It says how many seats or kilos it carries."><select value={f.type_id} onChange={set('type_id')}>{kindOptions()}</select></Field>
        <Part title="Usual trip">
          <p className="help">Filled in for every new trip of this bus. You can change it then.</p>
          <Field label="Route" optional><select value={f.default_route_id} onChange={set('default_route_id')}>{routeOptions}</select></Field>
          <Field label="Driver" optional><select value={f.default_driver_id} onChange={set('default_driver_id')}>{driverOptions}</select></Field>
        </Part>
        <More title="Icon, passengers and branch"><div className="pair"><Field label="Icon on the map"><select value={f.icon} onChange={set('icon')}>{iconOptions}</select></Field><Field label="Who rides it"><select value={f.audience} onChange={set('audience')}>{typeOptions}</select></Field></div><BranchSelect value={branch} onChange={setBranch} /></More>
      </Form></Modal>}
    </div>
  );
}

/** What only the office needs to know about a bus. */
function BusFacts({ bus, f, vendors, save }) {
  return (
    <div className="add">
      <label>Owner<select value={f.vendorId ?? ''} onChange={(e) => save({ vendor_id: Number(e.target.value) || null })}><option value="">Our own bus</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
      <label>Drives per litre, in km<Cell key={`k${f.kmPerL}`} type="number" step="0.1" min="0.1" placeholder="Not set" value={f.kmPerL == null ? '' : String(f.kmPerL)} label={`Km per litre of ${bus.name}`} save={(v) => save({ km_per_l: v === '' ? null : Number(v) })} /></label>
      <label>Next service<Cell key={`s${f.serviceDue}`} type="date" value={lastDayOf(f.serviceDue)} label={`Next service of ${bus.name}`} save={(v) => save({ service_due: v === '' ? null : endOfDay(v) })} /></label>
      <label className="check"><input type="checkbox" checked={!!f.blocked} onChange={(e) => save({ blocked: e.target.checked })} />Block trips of this bus</label>
    </div>
  );
}

const FIXED = "A driver's fixed number cannot be changed";

function People({ d, run }) {
  const place = usePlace();
  const [role, setRole] = useState('');
  const [adding, setAdding] = useState(false);
  const [promote, setPromote] = useState(null);
  const [done, setDone] = useState('');
  const faces = useFiles('avatar');
  const [media, setMedia] = useState(null);
  const waiting = d.users.filter((u) => u.status === 'pending'), members = d.users.filter((u) => u.status !== 'pending' && u.role !== 'admin');
  const count = (r) => members.filter((u) => u.role === r).length;
  const patch = (u, body, ask) => run(() => api(`/admin/users/${u.id}`, { method: 'PATCH', body }), ask)();
  const code = place.branch?.joinCode ?? d.org?.joinCode;
  const branches = place.company || place.branches.length > 1 ? place.branches : [];
  return (
    <div className="page wide-page">
      <header className="head"><div><h1>People</h1><p>{count('rider')} {count('rider') === 1 ? 'rider' : 'riders'} · {count('driver')} {count('driver') === 1 ? 'driver' : 'drivers'}</p></div><button onClick={() => { setDone(''); setAdding(true); }}>Add a driver</button></header>
      {done && <div className="summary" role="status">{done}</div>}
      {code && <JoinCode code={code} who={`Give it to your riders${place.branch ? ` of ${place.branch.name}` : ''}. They create an account, enter the code, and wait here until you let them in.`} />}
      {waiting.length > 0 && (
        <section className="box">
          <h2>Waiting to join ({waiting.length})</h2>
          {waiting.map((u) => (
            <div className="need" key={u.id}>
              <div><strong>{u.name}</strong><span>{u.email}{u.role === 'driver' && ` · driver${u.vendorId ? ` of ${d.vendors.find((v) => v.id === u.vendorId)?.name ?? 'a vendor'}` : ''}`}</span></div>
              {branches.length > 0 && <BranchSelect bare label={`Branch of ${u.name}`} value={u.branchId} onChange={(b) => patch(u, { branch_id: b })} />}
              <button onClick={() => patch(u, { status: 'active' })}>Let in</button>
              <button className="ghost" onClick={run(() => api(`/admin/users/${u.id}`, { method: 'DELETE' }), `Turn away ${u.email}?`)}>Turn away</button>
            </div>
          ))}
        </section>
      )}
      {media && <MediaModal title={media.name} kind="avatar" paper={media.role === 'driver' ? 'person_paper' : null} owner={media.id} id={faces.of(media.id)} onChange={faces.reload} onClose={() => setMedia(null)} />}
      <Table rows={role ? members.filter((u) => u.role === role) : members} rowKey={(u) => u.id} search="Search name, ID, email or phone" empty="Nobody yet."
        phone={{ title: 'name', end: 'role', line: [(u) => u.email, (u) => u.role === 'driver' && u.phone && `${u.phone} (fixed)${u.tripPhone ? ` · for trips ${u.tripPhone}` : ''}`], pic: (u) => <Face name={u.name} id={faces.of(u.id)} />,
          acts: (u) => <><To kind="person" id={u.id} className="button-link">Connections</To><button type="button" className="ghost small" onClick={() => setMedia(u)}>{u.role === 'driver' ? 'Picture and papers' : 'Picture'}</button></> }}
        tools={<div className="seg" role="group" aria-label="Role">{[['', 'All'], ['rider', 'Riders'], ['driver', 'Drivers']].map(([k, t]) => <button key={k} className={role === k ? 'on' : ''} aria-pressed={role === k} onClick={() => setRole(k)}>{t}</button>)}</div>}
        columns={[
          { key: 'name', label: 'Name', wide: true, short: (u) => u.name, value: (u) => `${u.name} ${u.email}`, cell: (u) => <span className="person"><button type="button" className="face-button" aria-label={u.role === 'driver' ? `Picture and papers of ${u.name}` : `Picture of ${u.name}`} onClick={() => setMedia(u)}><Face name={u.name} id={faces.of(u.id)} /></button><span><To kind="person" id={u.id}><strong>{u.name}</strong></To><small className="block muted">{u.email}</small>{u.role === 'driver' && <button type="button" className="link small" onClick={() => setMedia(u)}>Papers</button>}</span></span> },
          { key: 'memberId', label: 'ID' },
          { key: 'phone', label: 'Phone', value: (u) => [u.phone, u.tripPhone].filter(Boolean).join(' '), cell: (u) => u.role === 'driver' && u.phone
            ? <span className="phones"><span title={FIXED}>{u.phone} <small className="muted">fixed</small></span><small className="block muted">For trips: {u.tripPhone ?? 'the same'}</small></span>
            : <Cell key={u.phone} type="tel" placeholder="Add number" value={u.phone} label={`Phone of ${u.name}`} save={(phone) => (u.role === 'driver' && phone ? patch(u, { phone }, `Make ${phone} the fixed number of ${u.name}? ${FIXED}.`) : patch(u, { phone }))} /> },
          { key: 'role', label: 'Role', short: (u) => (u.role === 'driver' ? 'Driver' : u.priority ? 'Priority rider' : 'Rider'), cell: (u) => (
            <select aria-label={`Role of ${u.name}`} value={u.role} onChange={(e) => { const next = e.target.value; if (next === 'admin') setPromote(u); else patch(u, { role: next }, `Make ${u.email} a ${next}?`); /* the list shows the old role again before the answer */ }}>
              <option value="rider">Rider</option><option value="driver">Driver</option>{place.company && <option value="admin">Take into the team…</option>}
            </select>) },
          { key: 'priority', label: 'Type', value: (u) => (u.role === 'rider' ? (u.priority ? 'Priority' : 'Regular') : `${DRIVER_TYPE[u.driverType]} ${d.vendors.find((v) => v.id === u.vendorId)?.name ?? ''}`), cell: (u) => u.role !== 'rider' ? (
            <span className="driver-kind">
              <select aria-label={`Contract of ${u.name}`} value={u.driverType} onChange={(e) => patch(u, { driver_type: e.target.value })}>{Object.entries(DRIVER_TYPE).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
              {d.vendors.length > 0 && u.driverType !== 'permanent' && <select aria-label={`Vendor of ${u.name}`} value={u.vendorId ?? ''} onChange={(e) => patch(u, { vendor_id: Number(e.target.value) || null })}><option value="">No vendor</option>{d.vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>}
              {(u.driverType !== 'permanent' || u.accessUntil != null) && <span className="until"><small className={u.accessUntil != null && u.accessUntil <= Date.now() ? 'low' : 'muted'}>{u.accessUntil == null ? 'Access until' : u.accessUntil <= Date.now() ? 'Access ended' : 'Access until'}</small><Cell key={u.accessUntil} type="date" value={lastDayOf(u.accessUntil)} label={`Access of ${u.name} until`} save={(v) => patch(u, { access_until: v === '' ? null : endOfDay(v) })} /></span>}
            </span>) : (
            <select aria-label={`Type of ${u.name}`} value={u.priority ? 'priority' : 'regular'} onChange={(e) => patch(u, { priority: e.target.value === 'priority' })}>
              <option value="regular">Regular</option><option value="priority">Priority</option>
            </select>) },
          ...(branches.length ? [{ key: 'branch', label: 'Branch', value: (u) => branchName(place, u.branchId), cell: (u) => <BranchSelect bare label={`Branch of ${u.name}`} value={u.branchId} onChange={(b) => patch(u, { branch_id: b })} /> }] : []),
          { key: 'x', label: '', cell: (u) => <button className="ghost small" aria-label={`Delete ${u.name}`} onClick={run(() => api(`/admin/users/${u.id}`, { method: 'DELETE' }), `Delete ${u.email}?`, { kind: 'person', id: u.id })}>✕</button> },
        ]} />
      <p className="muted small">A driver has two numbers. The fixed one belongs to their account: once it is written, nobody can change it, you neither. The number for trips is the one riders and the office call; the driver changes it on their phone, and it is the fixed one until then.</p>
      <p className="muted small">A rider with the type “Priority” (an officer, teacher or manager, for example) is picked up first.{place.company && ' People with admin rights are under Team.'}</p>
      {adding && <AddDriver vendors={d.vendors} onClose={() => setAdding(false)} onDone={(text) => { setAdding(false); setDone(text); d.load(); }} />}
      {promote && <AccessForm promote person={{ ...promote, level: undefined, branchIds: promote.branchId ? [promote.branchId] : undefined }} onClose={() => setPromote(null)} onDone={() => { setDone(`${promote.name} is in the team now.`); setPromote(null); d.load(); }} />}
    </div>
  );
}

function AddDriver({ vendors, onClose, onDone }) {
  const place = usePlace();
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '' });
  const [kind, setKind] = useState('permanent');
  const [until, setUntil] = useState('');
  const [vendor, setVendor] = useState('');
  const [branch, setBranch] = useState(() => homeBranch(place));
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function save() {
    await api('/admin/users', { method: 'POST', body: { ...f, role: 'driver', branch_id: branch, driver_type: kind, ...(kind !== 'permanent' && { vendor_id: Number(vendor) || null, access_until: until ? endOfDay(until) : null }) } });
    onDone(`${f.name} is a driver now. They log in with ${f.email} and the password you chose.`);
  }
  return (
    <Modal title="Add a driver" onClose={onClose}>
      <Form onSave={save} submit="Add driver" saving="Adding…">
        <p className="help">Do they have an account already? Then let them join with the code, and change their role in the list.</p>
        <Field label="Name"><input value={f.name} onChange={set('name')} required minLength={2} /></Field>
        <Field label="Fixed phone number" hint={`${FIXED}. The driver can add another number for trips on their phone.`}><input {...PHONE} value={f.phone} onChange={set('phone')} required /></Field>
        <Part title="Login">
          <p className="help">Give both to the driver: they log in with them.</p>
          <Field label="Email"><input type="email" value={f.email} onChange={set('email')} placeholder="e.g. karim@example.com" required autoComplete="off" /></Field>
          <Field label="Password" hint="8 characters or more"><PasswordInput minLength={8} value={f.password} onChange={set('password')} required autoComplete="new-password" /></Field>
        </Part>
        <Group label="How do they work for you?">
          {[['permanent', 'Permanent', 'Our own driver'], ['contract', 'Contract', 'From a vendor, or on a contract'], ['temporary', 'Temporary', 'For some days. The login ends by itself.']].map(([k, title, more]) => <Option key={k} type="radio" name="contract" title={title} checked={kind === k} onChange={() => setKind(k)}>{more}</Option>)}
        </Group>
        {kind !== 'permanent' && vendors.length > 0 && <Field label="Vendor"><select value={vendor} onChange={(e) => setVendor(e.target.value)}><option value="">No vendor</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>}
        {kind !== 'permanent' && <Field label="Last day they can log in" optional={kind === 'contract'}><input type="date" value={until} onChange={(e) => setUntil(e.target.value)} required={kind === 'temporary'} /></Field>}
        <BranchSelect value={branch} onChange={setBranch} />
      </Form>
    </Modal>
  );
}
