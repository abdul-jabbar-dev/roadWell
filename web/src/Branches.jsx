// The branches of the organization, and the settings of one.
import { useState } from 'react';
import { api } from './api.js';
import { usePlace } from './place.jsx';
import { useLiveBuses } from './useLiveBuses.jsx';
import { useGet } from './useGet.js';
import { useOpenInSight } from './Tabs.jsx';
import Calendar from './Calendar.jsx';
import Modal from './Modal.jsx';
import ConfirmModal from './ConfirmModal.jsx';
import { isLate } from './TripCard.jsx';
import { LEVEL } from './roles.js';

const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

export default function Branches({ open, reload }) {
  const { branches } = usePlace();
  const { list } = useLiveBuses();
  const [adding, setAdding] = useState(false);
  return (
    <div className="page wide-page">
      <header className="head"><div><h1>Branches</h1><p className="hint">Each branch has its own routes, buses, drivers and riders. Open one to work in it.</p></div><button onClick={() => setAdding(true)}>New branch</button></header>
      {!branches.length && <div className="empty"><strong>You have no branches</strong><p className="muted">You need none for one location. Make them when each depot, campus or factory has its own buses and its own manager.</p></div>}
      {branches.length > 0 && (
        <div className="rows">
          {branches.map((b) => {
            const mine = list.filter((x) => x.branchId === b.id), own = mine.filter((x) => !x.guest).length, road = mine.filter((x) => x.trip).length, broken = mine.filter((x) => x.status === 'broken').length;
            const late = mine.filter((x) => x.trip && isLate(x)).length;
            const [tone, text] = b.status === 'paused' ? ['done', 'Paused'] : broken ? ['bad', broken === 1 ? 'Bus broken down' : `${broken} buses broken down`] : late ? ['wait', `${late} running late`] : mine.some((x) => x.trip && x.online && !x.waiting) ? ['ok', 'All on time'] : road ? ['wait', 'Waiting for the driver'] : ['done', 'No trip now'];
            return (
              <button key={b.id} onClick={() => open(b.id)}>
                <span><strong>{b.name}</strong><small>{b.code} · {many(own, 'bus', 'buses')}, {road || 'none'} on the road · {many(b.riders, 'rider')}</small></span>
                <span className={`pill ${tone}`}>{text}</span><i aria-hidden="true">›</i>
              </button>
            );
          })}
        </div>
      )}
      {adding && <NewBranch branches={branches} onClose={() => setAdding(false)} onDone={async (id) => { await reload(); setAdding(false); open(id); }} />}
    </div>
  );
}

function NewBranch({ branches, onClose, onDone }) {
  const [f, setF] = useState({ name: '', code: '', address: '', copy: '' });
  const [typed, setTyped] = useState(false); // the code follows the name until it is changed by hand
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const codeOf = (name) => {
    const word = name.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
    let n = branches.length + 1, code;
    do code = `${word || 'BR'}-${String(n++).padStart(2, '0')}`; while (branches.some((b) => b.code === code));
    return code;
  };
  const code = typed ? f.code : codeOf(f.name);
  async function submit(e) {
    e.preventDefault();
    setErr(''); setBusy(true);
    try { await onDone((await api('/admin/branches', { method: 'POST', body: { name: f.name, code, address: f.address, copy_routes_from: f.copy ? Number(f.copy) : null } })).id); } catch (e2) { setErr(e2.message); setBusy(false); }
  }
  return (
    <Modal title="Create a new branch" onClose={onClose}>
      <form className="builder" onSubmit={submit}>
        <label>Branch name<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Uttara Depot" required minLength={2} maxLength={80} autoFocus /></label>
        <label>Branch code<input className="code" value={code} onChange={(e) => { setTyped(true); setF({ ...f, code: e.target.value.toUpperCase() }); }} required minLength={2} maxLength={12} /></label>
        <label>Address (optional)<input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} maxLength={200} /></label>
        {branches.length > 0 && <label>Start with<select value={f.copy} onChange={(e) => setF({ ...f, copy: e.target.value })}><option value="">An empty branch</option>{branches.map((b) => <option key={b.id} value={b.id}>The routes of {b.name}</option>)}</select></label>}
        <p className="muted small">Choose who manages it under Team, once it exists.</p>
        {err && <div className="error" role="alert">{err}</div>}
        <div className="row end"><button type="button" className="ghost" onClick={onClose}>Cancel</button><button disabled={busy}>{busy ? 'Creating…' : 'Create branch'}</button></div>
      </form>
    </Modal>
  );
}

/** A code to join, which can be replaced when it is in the wrong hands. */
export function JoinCode({ code, who, onNew }) {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard?.writeText(code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }).catch(() => {});
  return (
    <section className="box setting">
      <div><h3>Code to join</h3><p>{who}</p></div>
      <div className="row wrap"><strong className="code big-code">{code}</strong><button className="ghost" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>{onNew && <button className="ghost" onClick={onNew}>New code</button>}</div>
    </section>
  );
}

const SECTIONS = [['Configuration', [['general', 'General'], ['holidays', 'Holidays'], ['shifts', 'Shifts']]], ['Access', [['members', 'Members'], ['join', 'Code to join']]], ['Operations', [['vendors', 'Vendors'], ['types', 'Transport types']]], ['Lifecycle', [['lifecycle', 'Pause or delete']]]];
export function BranchSettings({ sub, go, reload, leave }) {
  const { branch, company } = usePlace();
  const { list } = useLiveBuses();
  const at = SECTIONS.some(([, items]) => items.some(([id]) => id === sub)) ? sub : 'general', nav = useOpenInSight(at);
  const [f, setF] = useState({ name: branch.name, code: branch.code, address: branch.address });
  const team = useGet(company && at === 'members' ? '/admin/team' : null).data, fleet = useGet(at === 'vendors' ? '/admin/fleet' : null).data;
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState(false);
  const [ask, setAsk] = useState(null);
  const patch = async (body) => { setErr(''); setSaved(false); try { await api(`/admin/branches/${branch.id}`, { method: 'PATCH', body }); await reload(); return true; } catch (e) { setErr(e.message); return false; } };
  const confirm = (message, confirmText, fn, danger = true) => setAsk({ title: 'Are you sure?', message, confirmText, danger, onConfirm: async () => { await fn(); setAsk(null); } });
  const paused = branch.status === 'paused';
  const set = (k) => (e) => { setSaved(false); setF({ ...f, [k]: e.target.value }); };
  const members = team?.filter((p) => p.level === 'company' || p.branchIds.includes(branch.id));
  const hired = Map.groupBy((fleet ?? []).filter((x) => x.vendorId && list.some((b) => b.busId === x.id)), (x) => x.vendor);

  return (
    <div className="page wide-page">
      <header className="head"><div><h1>Branch settings</h1><p>{branch.name}</p></div></header>
      <div className="settings">
        <nav ref={nav} aria-label="Settings">{SECTIONS.map(([title, items]) => <div key={title}><h3>{title}</h3>{items.map(([id, text]) => <button key={id} className={at === id ? 'on' : ''} aria-current={at === id ? 'page' : undefined} onClick={() => go(`settings/${id}`)}>{text}</button>)}</div>)}</nav>
        <div className="settings-body">
          {err && <div className="error" role="alert">{err}</div>}
          {at === 'general' && <form className="box builder" onSubmit={async (e) => { e.preventDefault(); setSaved(await patch(f)); }}>
            <h2>General</h2>
            <label>Branch name<input value={f.name} onChange={set('name')} required minLength={2} maxLength={80} /></label>
            <label>Branch code<input className="code" value={f.code} onChange={set('code')} required minLength={2} maxLength={12} /></label>
            <label>Address<input value={f.address} onChange={set('address')} maxLength={200} /></label>
            <div className="row"><button>Save changes</button>{saved && <span className="muted" role="status">Saved</span>}</div>
          </form>}
          {(at === 'holidays' || at === 'shifts') && <Calendar key={at} kind={at} branch={branch.id} />}
          {at === 'join' && <JoinCode code={branch.joinCode} who="Riders of this branch enter it, then wait until somebody lets them in." onNew={() => confirm('The old code stops working at once. People who are in already stay in.', 'Make a new code', () => patch({ new_code: true }), false)} />}
          {at === 'members' && <section className="box">
            <h2>Who works in this branch</h2>
            {members ? members.map((p) => <div className="need" key={p.id}><div><strong>{p.name}{p.me && ' (you)'}</strong><span>{p.email}</span></div><span className="pill plan">{LEVEL[p.level]}</span></div>)
              : <p className="muted">{company ? 'Loading…' : `${branch.managers.length ? `Branch admin: ${branch.managers.join(', ')}. ` : ''}Only a company admin can change this.`}</p>}
            {company && <button className="ghost" onClick={() => go('team')}>Change under Team</button>}
          </section>}
          {at === 'vendors' && <section className="box">
            <h2>Vendors in this branch</h2>
            {fleet && !hired.size && <p className="muted">All buses here are your own. Choose the vendor of a hired bus under Transport, in its details.</p>}
            {[...hired].map(([name, buses]) => <div className="need" key={name}><div><strong>{name}</strong><span>{buses.map((x) => list.find((b) => b.busId === x.id).name).join(', ')}</span></div></div>)}
            <button className="ghost" onClick={() => go('reports/vendors')}>Targets, prices and results</button>
          </section>}
          {at === 'types' && <section className="box"><h2>Transport types</h2><p className="muted">Seats, weight and what a driver must do for a delivery. They are the same in every branch.</p><button className="ghost" onClick={() => go('transport/types')}>Open transport types</button></section>}
          {at === 'lifecycle' && <section className="box danger-zone">
            <h2>Pause or delete</h2>
            <div className="need"><div><strong>{paused ? 'Open this branch again' : 'Pause this branch'}</strong><span>{paused ? 'New trips can start again.' : 'No new trip can start, by hand or by a schedule. Everything is kept, and trips on the road go on.'}</span></div>
              <button className="ghost" onClick={() => (paused ? patch({ status: 'active' }) : confirm(`Pause ${branch.name}? Its drivers cannot start a trip until you open it again.`, 'Pause branch', () => patch({ status: 'paused' })))}>{paused ? 'Open again' : 'Pause branch'}</button></div>
            {company && <div className="need"><div><strong>Delete this branch</strong><span>Only when it has no routes, buses or people. Its trip history stays with the organization.</span></div>
              <button className="danger" onClick={() => confirm(`Delete ${branch.name}?`, 'Delete branch', async () => { try { await api(`/admin/branches/${branch.id}`, { method: 'DELETE' }); leave(); await reload(); } catch (e) { setErr(e.message); } })}>Delete branch</button></div>}
          </section>}
        </div>
      </div>
      <ConfirmModal open={!!ask} {...ask} onCancel={() => setAsk(null)} />
    </div>
  );
}
