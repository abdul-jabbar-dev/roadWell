import { lazy, Suspense, useEffect, useState } from 'react';
import { api } from './api.js';
import { PRODUCT } from './brand.js';

const Billing = lazy(() => import('./Billing.jsx'));

/** For someone who has an account but may not see any bus: no organization yet, waiting for its admin, or the service stopped. */
export default function Gate({ user, refresh, onLogout }) {
  const { code, error } = user.blocked;
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [other, setOther] = useState(false); // waiting at the wrong organization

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
      await api('/join', { method: 'POST', body: { code: text } });
      await refresh();
      setOther(false);
    } catch (e2) { setErr(e2.message); }
    setBusy(false);
  }

  // The admin of a customer whose time is over sees what to pay.
  if (code === 'expired' && user.role === 'admin') {
    return (
      <div className="page wide-page">
        <h2 className="page-title">{user.org.name}: Plan &amp; Billing</h2>
        <Suspense fallback={<p className="muted">Loading…</p>}><Billing /></Suspense>
        <div className="row"><button className="ghost" onClick={onLogout}>Logout</button></div>
      </div>
    );
  }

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
