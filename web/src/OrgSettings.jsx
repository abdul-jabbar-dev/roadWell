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
import { useOpenInSight } from './Tabs.jsx';
import { usePush } from './push.js';
import { OFFICE_REMIND } from './officeWords.js';

// One page for each kind of setting: side tabs on a wide screen, a row of tabs on top on a phone.
const PAGES = [['company', 'Company'], ['trips', 'Routes and trips'], ['duty', 'Duty'], ['rules', 'Rules and speed'], ['notifications', 'Notifications']];

/** Notifications of this browser: the organization keeps none of its own. */
function Notifications() {
  const { state, busy, error, flip } = usePush();
  const w = OFFICE_REMIND;
  return (
    <section className="box setting">
      <div><h2>Notifications on this device</h2>
        <p>{state === 'denied' ? w.denied : state === 'install' ? w.install : state === 'none' ? 'This browser cannot show notifications.' : w.text} Each phone and computer is switched on by itself.</p>
        {error && <p className="low" role="alert">{error}</p>}</div>
      {(state === 'on' || state === 'off') && <label className="check"><input type="checkbox" checked={state === 'on'} disabled={busy} onChange={(e) => flip(e.target.checked)} />{state === 'on' ? w.isOn : w.isOff}</label>}
    </section>
  );
}

export default function OrgSettings({ user, refresh, sub, open }) {
  const org = useOrg();
  const at = PAGES.some(([id]) => id === sub) ? sub : 'company', nav = useOpenInSight(at);
  const [d, setD] = useState(null);
  const [name, setName] = useState(org.name);
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState(false);
  const [ask, setAsk] = useState(false);
  const load = () => api('/admin/org').then(setD).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  useEffect(() => { setErr(''); setSaved(false); }, [at]);
  const patch = async (body) => { setErr(''); setSaved(false); try { await api('/admin/org', { method: 'PATCH', body }); await Promise.all([load(), refresh()]); return true; } catch (e) { setErr(e.message); return false; } };
  return (
    <div className="page wide-page">
      <header className="head"><div><h1>Settings</h1><p className="hint">For the whole organization</p></div></header>
      <div className="settings">
        <nav ref={nav} aria-label="Settings"><div>{PAGES.map(([id, text]) => <button key={id} className={at === id ? 'on' : ''} aria-current={at === id ? 'page' : undefined} onClick={() => open(id)}>{text}</button>)}</div></nav>
        <div className="settings-body">
          {err && <div className="error" role="alert">{err}</div>}
          {at === 'company' && <>
            <form className="box builder" onSubmit={async (e) => { e.preventDefault(); setSaved(await patch({ name })); }}>
              <h2>Company</h2>
              <label>Name<input value={name} onChange={(e) => { setSaved(false); setName(e.target.value); }} required minLength={2} maxLength={80} /></label>
              <div className="need"><div><strong>Main location: {org.base.name}</strong><span>Every route starts or ends here, so it cannot move once there are routes. Ask us if it must.</span></div></div>
              <div className="row"><button>Save changes</button>{saved && <span className="muted" role="status">Saved</span>}</div>
            </form>
            <section className="box"><h2>Logo</h2><p className="muted">Your riders, drivers and team see it at the top of the app.</p><PickPicture kind="logo" id={user.logo} label="Logo" onChange={refresh} /></section>
            {d?.joinCode && <JoinCode code={d.joinCode} who="Riders who belong to no branch enter it, then wait until somebody lets them in. Each branch has its own code too." onNew={() => setAsk(true)} />}
            <section className="box setting"><div><h2>Money</h2><p>Off: Routewell is about transport and tracking only. On: also what trips cost, fuel, vendor prices and penalties, and cash on delivery. Drivers get buttons for fuel, tolls, traffic cases and repairs on their page. Turning it off deletes nothing.</p></div><label className="check"><input type="checkbox" checked={!!org.costs} onChange={(e) => patch({ costs: e.target.checked })} />Show costs</label></section>
          </>}
          {at === 'trips' && <>
            <RoutesSeen />
            <section className="box setting"><div><h2>Secure parcels (OTP)</h2><p>On: a new parcel gets a code that only its receiver knows, and the driver must type it to hand it over. Off: the driver just writes the amount. You can choose differently for each parcel.</p></div><label className="check"><input type="checkbox" checked={!!org.secureParcels} onChange={(e) => patch({ secure_parcels: e.target.checked })} />Ask for the code</label></section>
            <Calendar kind="holidays" /><Calendar kind="shifts" />
          </>}
          {at === 'duty' && (d?.duty ? <DutySettings duty={d.duty} save={patch} /> : <p className="muted">{d ? 'Duty is not offered here.' : 'Loading…'}</p>)}
          {at === 'rules' && <OrgRules />}
          {at === 'notifications' && <Notifications />}
        </div>
      </div>
      <ConfirmModal open={ask} title="Make a new code?" danger={false} confirmText="Make a new code" message="The old code stops working at once. People who are in already stay in." onCancel={() => setAsk(false)} onConfirm={async () => { await patch({ new_code: true }); setAsk(false); }} />
    </div>
  );
}
