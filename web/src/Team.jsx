// The people with admin rights, and what each may open.
import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { usePlace } from './place.jsx';
import { useLiveBuses } from './useLiveBuses.jsx';
import { useGet } from './useGet.js';
import Table from './Table.jsx';
import { Face, useFiles } from './media.jsx';
import Modal from './Modal.jsx';
import ConfirmModal from './ConfirmModal.jsx';
import { usePhone } from './usePhone.js';
import { LEVEL, ABOUT, MATRIX, COLUMNS } from './roles.js';

export default function Team({ go }) {
  const faces = useFiles('avatar');
  const { branches } = usePlace();
  const { version } = useLiveBuses();
  const [team, setTeam] = useState(null);
  const [err, setErr] = useState('');
  const [form, setForm] = useState(null); // {} for a new person, else who is changed
  const [branch, setBranch] = useState('');
  const [ask, setAsk] = useState(null);
  const [done, setDone] = useState('');
  const load = useCallback(() => api('/admin/team').then(setTeam).catch((e) => setErr(e.message)), []);
  useEffect(() => { load(); }, [load, version]);
  const vendors = useGet('/admin/vendors').data ?? [];
  const nameOf = (id) => branches.find((b) => b.id === id)?.name;
  const access = (p) => p.level === 'vendor' ? `Vendor: ${vendors.find((v) => v.id === p.vendorId)?.name ?? '…'}` : (p.level === 'company' ? 'All branches' : p.branchIds.map(nameOf).filter(Boolean).join(', ') || 'No branch') + (p.trackAll ? ' · follows all buses' : '');
  const shown = (team ?? []).filter((p) => !branch || p.level === 'company' || p.branchIds.includes(Number(branch)));

  return (
    <div className="page wide-page">
      <header className="head"><div><h1>Team and roles</h1><p>{team ? `${team.length} ${team.length === 1 ? 'person' : 'people'}. ` : ''}<span className="hint">A company admin works in every branch, the others only in theirs, a vendor only sees its own buses. </span><button className="link" onClick={() => go('permissions')}>See permissions</button></p></div><button onClick={() => { setDone(''); setForm({}); }}>Add person</button></header>
      {err && <div className="error" role="alert">{err}</div>}
      {done && <div className="summary" role="status">{done}</div>}
      <Table rows={shown} rowKey={(p) => p.id} phone={{ title: 'name', end: 'level', line: [(p) => p.email], pic: (p) => <Face name={p.name} id={faces.of(p.id)} /> }} search="Search name or email" empty={team ? 'Nobody here.' : 'Loading…'}
        tools={branches.length > 0 && <select aria-label="Branch" value={branch} onChange={(e) => setBranch(e.target.value)}><option value="">All branches</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>}
        columns={[
          { key: 'name', label: 'Person', wide: true, short: (p) => `${p.name}${p.me ? ' (you)' : ''}`, value: (p) => `${p.name} ${p.email}`, cell: (p) => <span className="person"><Face name={p.name} id={faces.of(p.id)} /><span><strong>{p.name}{p.me && ' (you)'}</strong><small className="block muted">{p.email}</small></span></span> },
          { key: 'level', label: 'Role', value: (p) => LEVEL[p.level] },
          { key: 'access', label: 'Branch access', value: access },
          { key: 'x', label: '', cell: (p) => !p.me && <span className="pills"><button className="ghost small" onClick={() => { setDone(''); setForm(p); }}>Change access</button><button className="ghost small" aria-label={`Remove ${p.name}`} onClick={() => setAsk(p)}>Remove</button></span> },
        ]} />
      <p className="muted small">Drivers and riders are not in this list. They are under People, in their branch.</p>
      {form && <AccessForm person={form.id ? form : null} onClose={() => setForm(null)} onDone={(text) => { setForm(null); setDone(text); load(); }} />}
      <ConfirmModal open={!!ask} title="Remove from the team" confirmText="Remove" message={`${ask?.name} loses this account and can no longer log in here.`} onCancel={() => setAsk(null)}
        onConfirm={async () => { try { await api(`/admin/users/${ask.id}`, { method: 'DELETE' }); await load(); } catch (e) { setErr(e.message); } setAsk(null); }} />
    </div>
  );
}

/** Add a person, change somebody's access, or (with `promote`) take someone who is a rider or driver into the team. */
export function AccessForm({ person, promote, onClose, onDone }) {
  const { branches } = usePlace();
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '' });
  const [level, setLevel] = useState(person?.level ?? (branches.length ? 'branch' : 'company'));
  const [ids, setIds] = useState(person?.branchIds ?? (branches.length === 1 ? [branches[0].id] : []));
  const [trackAll, setTrackAll] = useState(person?.trackAll ?? false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const { data: vendors, reload } = useGet('/admin/vendors');
  const [vendor, setVendor] = useState(person?.vendorId ?? '');
  const [vendorName, setVendorName] = useState('');
  const scoped = level !== 'company' && level !== 'vendor';

  async function submit(e) {
    e.preventDefault();
    if (scoped && !ids.length) return setErr('Choose at least one branch.');
    setErr(''); setBusy(true);
    try {
      let vendorId = level === 'vendor' ? Number(vendor) || null : null;
      if (level === 'vendor' && !vendorId) { // a new one
        vendorId = (await api('/admin/vendors', { method: 'POST', body: { name: vendorName } })).id;
        await reload(); setVendor(vendorId);
      }
      const access = { level, branch_ids: scoped ? ids : [], track_all: scoped && trackAll, vendor_id: vendorId };
      if (promote) await api(`/admin/users/${person.id}`, { method: 'PATCH', body: { role: 'admin', access } });
      else if (person) await api(`/admin/users/${person.id}/access`, { method: 'PUT', body: access });
      else await api('/admin/users', { method: 'POST', body: { ...f, phone: f.phone || undefined, role: 'admin', access } });
      onDone(person ? `The access of ${person.name} is changed.` : `${f.name} is in the team. Tell them to log in with ${f.email} and the password you chose.`);
    } catch (e2) { setErr(e2.message); setBusy(false); }
  }

  return (
    <Modal title={promote ? `Take ${person.name} into the team` : person ? `Access of ${person.name}` : 'Add a person to the team'} onClose={onClose} wide>
      <form className="builder" onSubmit={submit}>
        {!person && <>
          <div className="pair"><label>Full name<input value={f.name} onChange={set('name')} required minLength={2} maxLength={80} autoFocus /></label><label>Phone (optional)<input type="tel" value={f.phone} onChange={set('phone')} /></label></div>
          <div className="pair"><label>Email<input type="email" value={f.email} onChange={set('email')} required autoComplete="off" /></label><label>Password for the first login<input type="password" value={f.password} onChange={set('password')} required minLength={8} autoComplete="new-password" /></label></div>
        </>}
        <fieldset><legend>Role</legend>
          {Object.entries(LEVEL).map(([k, t]) => {
            const off = k !== 'company' && k !== 'vendor' && !branches.length;
            return <label key={k} className={`option${level === k ? ' on' : ''}`}><input type="radio" name="level" value={k} checked={level === k} disabled={off} onChange={() => setLevel(k)} /><span><strong>{t}</strong><small>{off ? 'Make a branch first' : ABOUT[k][0]}</small></span></label>;
          })}
        </fieldset>
        {level === 'vendor' && <>
          <label>Vendor<select value={vendor} onChange={(e) => setVendor(e.target.value)}><option value="">A new vendor…</option>{(vendors ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
          {!vendor && <label>Name of the vendor<input value={vendorName} onChange={(e) => setVendorName(e.target.value)} placeholder="Rahman Travels" required minLength={2} maxLength={80} /></label>}
        </>}
        {scoped && <>
          <fieldset><legend>Branch access</legend>
            {branches.map((b) => <label key={b.id} className="check"><input type="checkbox" checked={ids.includes(b.id)} onChange={(e) => setIds(e.target.checked ? [...ids, b.id] : ids.filter((x) => x !== b.id))} />{b.name}</label>)}
          </fieldset>
          <fieldset><legend>Other branches</legend>
            <label className={`option${trackAll ? '' : ' on'}`}><input type="radio" name="other" checked={!trackAll} onChange={() => setTrackAll(false)} /><span><strong>No access</strong><small>Only the branches chosen above</small></span></label>
            <label className={`option${trackAll ? ' on' : ''}`}><input type="radio" name="other" checked={trackAll} onChange={() => setTrackAll(true)} /><span><strong>May follow the buses</strong><small>Sees them on the live map and can change nothing</small></span></label>
          </fieldset>
        </>}
        <div className="summary"><strong>{LEVEL[level]}</strong><ul>{ABOUT[level].map((t) => <li key={t}>{t}</li>)}</ul></div>
        {err && <div className="error" role="alert">{err}</div>}
        <div className="row end"><button type="button" className="ghost" onClick={onClose}>Cancel</button><button disabled={busy}>{busy ? 'Please wait…' : person ? 'Save access' : 'Add to the team'}</button></div>
      </form>
    </Modal>
  );
}

export function Permissions({ go }) {
  const phone = usePhone(), [role, setRole] = useState(0); // a phone shows one role at a time
  return (
    <div className="page wide-page">
      <header className="head"><div><h1>Roles and permissions</h1><p><button className="link" onClick={() => go('team')}>Team and roles</button><span className="hint"> · The roles are the same for every organization and cannot be changed.</span></p></div></header>
      {phone ? <>
        <select aria-label="Role" value={role} onChange={(e) => setRole(Number(e.target.value))}>{COLUMNS.map((c, i) => <option key={c} value={i}>{c}</option>)}</select>
        <dl className="facts may">{MATRIX.map(([what, ...cells]) => <div key={what} className={cells[role] === 'No' ? 'no' : undefined}><dt>{what}</dt><dd>{cells[role]}</dd></div>)}</dl>
      </> : <div className="table-box"><div className="scroll"><table className="grid matrix">
        <thead><tr><th>May they</th>{COLUMNS.map((c) => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>{MATRIX.map(([what, ...cells]) => <tr key={what}><td>{what}</td>{cells.map((c, i) => <td key={COLUMNS[i]} className={c === 'No' ? 'no' : c === 'Yes' ? 'yes' : ''}>{c}</td>)}</tr>)}</tbody>
      </table></div></div>}
    </div>
  );
}
