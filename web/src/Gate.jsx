import { lazy, Suspense, useEffect, useState } from 'react';
import { api } from './api.js';
import { PRODUCT } from './brand.js';
import { forgetLinked, linkedCode } from './routeLink.js';
import { followRoute } from './myRoute.js';

const Billing = lazy(() => import('./Billing.jsx'));
const StartOrg = lazy(() => import('./StartOrg.jsx')); // has a map, which someone who only joins need not load

/** For someone who has an account but may not see any bus: no organization yet, waiting for its admin, or the service stopped. */
export default function Gate({ user, refresh, onLogout, start }) {
  const { code, error } = user.blocked;
  const [text, setText] = useState(() => linkedCode() ?? ''); // came with the link of a route
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [other, setOther] = useState(false); // waiting at the wrong organization
  const [starting, setStarting] = useState(!!start && code === 'join_required');

  // Opens by itself when the admin lets them in.
  useEffect(() => {
    if (code === 'join_required') return;
    const t = setInterval(() => refresh().catch(() => {}), 15_000);
    return () => clearInterval(t);
  }, [code, refresh]);

  async function join(e) {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      const { route } = await api('/join', { method: 'POST', body: { code: text } });
      forgetLinked();
      if (route) followRoute(route.id); // on their map as soon as they are let in
      await refresh();
      setOther(false);
    } catch (e2) { setErr(e2.message); }
    setBusy(false);
  }

  // The admin of a customer whose time is over sees what to pay.
  if (code === 'expired' && user.can?.includes('company')) {
    return (
      <div className="page wide-page">
        <h2 className="page-title">{user.org.name}: Plan &amp; Billing</h2>
        <Suspense fallback={<p className="muted">Loading…</p>}><Billing /></Suspense>
        <div className="row"><button className="ghost" onClick={onLogout}>Logout</button></div>
      </div>
    );
  }

  if (starting) return <Suspense fallback={<p className="muted page">Loading…</p>}><StartOrg onDone={refresh} onCancel={() => setStarting(false)} /></Suspense>;

  const form = code === 'join_required' || other;
  return (
    <div className="login">
      <form className="card" onSubmit={join}>
        <div className="login-head"><img className="logo" src="/icon.svg" alt="" /><h2>{PRODUCT}</h2><p className="muted">{user.name}</p></div>
        {form ? (
          <>
            <label htmlFor="code">Enter the code of your company, academy, school or organization. Its admin has it.</label>
            <input id="code" className="code" placeholder="ABCD2345" value={text} onChange={(e) => setText(e.target.value.toUpperCase())} required minLength={4} maxLength={20} autoComplete="off" autoFocus />
            {err && <div className="error">{err}</div>}
            <button disabled={busy}>{busy ? 'Please wait…' : 'Join'}</button>
            <button type="button" className="ghost" onClick={() => setStarting(true)}>No code? Start your own organization</button>
          </>
        ) : (
          <>
            <div className="summary" role="status">{error}</div>
            {code === 'pending' && <button type="button" className="ghost" onClick={() => setOther(true)}>I entered the wrong code</button>}
          </>
        )}
        <button type="button" className="ghost" onClick={onLogout}>Logout</button>
      </form>
    </div>
  );
}
