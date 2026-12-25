import { useEffect, useState } from 'react';
import { auth } from './api.js';
import { PRODUCT, MOTTO } from './brand.js';

/** `trial`: they came to start an organization; joining one is offered after the account too. */
export default function Login({ onLogin, first = 'login', trial, onBack, onRide }) {
  const [mode, setMode] = useState(first);
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [canReset, setCanReset] = useState(false);
  useEffect(() => { auth.usesSupabase().then(setCanReset, () => {}); }, []);
  const go = (m) => { setMode(m); setErr(''); setSent(false); };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      if (mode === 'forgot') { await auth.forgot(f); setSent(true); } else onLogin(await auth[mode](f));
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <form className="card" onSubmit={submit}>
        <div className="login-head"><img className="logo" src="/icon.svg" alt="" /><h2>{PRODUCT}</h2><p className="muted">{mode === 'forgot' ? 'We send a link to your email. With it you choose a new password.' : trial && mode === 'register' ? 'First your own account, then your organization.' : MOTTO}</p></div>
        {mode === 'register' && <input placeholder="Full name" value={f.name} onChange={set('name')} required minLength={2} />}
        <input type="email" placeholder="Email" value={f.email} onChange={set('email')} required autoComplete="username" />
        {mode !== 'forgot' && <input type="password" placeholder="Password (min 8 chars)" value={f.password} onChange={set('password')} required minLength={mode === 'register' ? 8 : 1} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />}
        {sent && <div className="summary" role="status">If this email has an account, a link is on its way. Look in the spam folder too.</div>}
        {err && <div className="error">{err}</div>}
        <button disabled={busy}>{busy ? 'Please wait…' : { login: 'Login', register: 'Create account', forgot: sent ? 'Send it again' : 'Send me a link' }[mode]}</button>
        <button type="button" className="ghost" onClick={() => go(mode === 'login' ? 'register' : 'login')}>
          {mode === 'login' ? 'New here? Create an account' : mode === 'forgot' ? 'Back to login' : 'Have an account? Login'}
        </button>
        {mode === 'login' && canReset && <button type="button" className="link" onClick={() => go('forgot')}>Forgot your password?</button>}
        {mode === 'login' && <button type="button" className="link" onClick={onRide}>I have a ride code</button>}
        {onBack && <button type="button" className="link" onClick={onBack}>What is {PRODUCT}?</button>}
      </form>
    </div>
  );
}
