import { useEffect, useState } from 'react';
import { api } from './api.js';
import { useOrg } from './brand.js';
import { JoinCode } from './Branches.jsx';
import { PickPicture } from './media.jsx';
import Calendar from './Calendar.jsx';
import { DutySettings } from './Duty.jsx';
import { OrgRules } from './Rules.jsx';
import { RoutesSeen } from './Sight.jsx';
import ConfirmModal from './ConfirmModal.jsx';

export default function OrgSettings({ user, refresh }) {
  const org = useOrg();
  const [d, setD] = useState(null);
  const [name, setName] = useState(org.name);
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState(false);
  const [ask, setAsk] = useState(false);
  const load = () => api('/admin/org').then(setD).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const patch = async (body) => { setErr(''); setSaved(false); try { await api('/admin/org', { method: 'PATCH', body }); await Promise.all([load(), refresh()]); return true; } catch (e) { setErr(e.message); return false; } };
  return (
    <div className="page wide-page narrow">
      <header className="head"><div><h1>Settings</h1><p className="hint">For the whole organization</p></div></header>
      {err && <div className="error" role="alert">{err}</div>}
      <form className="box builder" onSubmit={async (e) => { e.preventDefault(); setSaved(await patch({ name })); }}>
        <h2>General</h2>
        <label>Name<input value={name} onChange={(e) => { setSaved(false); setName(e.target.value); }} required minLength={2} maxLength={80} /></label>
        <div className="need"><div><strong>Main location: {org.base.name}</strong><span>Every route starts or ends here, so it cannot move once there are routes. Ask us if it must.</span></div></div>
        <div className="row"><button>Save changes</button>{saved && <span className="muted" role="status">Saved</span>}</div>
      </form>
      <section className="box"><h2>Logo</h2><p className="muted">Your riders, drivers and team see it at the top of the app.</p><PickPicture kind="logo" id={user.logo} label="Logo" onChange={refresh} /></section>
      {d?.joinCode && <JoinCode code={d.joinCode} who="Riders who belong to no branch enter it, then wait until somebody lets them in. Each branch has its own code too." onNew={() => setAsk(true)} />}
      <RoutesSeen />
      <section className="box setting"><div><h2>Money</h2><p>Off: Routewell is about transport and tracking only. On: also what trips cost, fuel, vendor prices and penalties, and cash on delivery. Drivers get buttons for fuel, tolls, traffic cases and repairs on their page. Turning it off deletes nothing.</p></div><label className="check"><input type="checkbox" checked={!!org.costs} onChange={(e) => patch({ costs: e.target.checked })} />Show costs</label></section>
      <section className="box setting"><div><h2>Secure parcels (OTP)</h2><p>On: a new parcel gets a code that only its receiver knows, and the driver must type it to hand it over. Off: the driver just writes the amount. You can choose differently for each parcel.</p></div><label className="check"><input type="checkbox" checked={!!org.secureParcels} onChange={(e) => patch({ secure_parcels: e.target.checked })} />Ask for the code</label></section>
      {d?.duty && <DutySettings duty={d.duty} save={patch} />}
      <OrgRules />
      <Calendar kind="holidays" /><Calendar kind="shifts" />
      <ConfirmModal open={ask} title="Make a new code?" danger={false} confirmText="Make a new code" message="The old code stops working at once. People who are in already stay in." onCancel={() => setAsk(false)} onConfirm={async () => { await patch({ new_code: true }); setAsk(false); }} />
    </div>
  );
}
