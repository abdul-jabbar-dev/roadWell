import { useState } from 'react';
import { auth } from './api.js';
import { PRODUCT, MOTTO } from './brand.js';

export default function Login({ onLogin }) {
  const [mode, setMode] = useState('login');
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      onLogin(await auth[mode](f));
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <form className="card" onSubmit={submit}>
        <div className="login-head"><img className="logo" src="/icon.svg" alt="" /><h2>{PRODUCT}</h2><p className="muted">{MOTTO}</p></div>
        {mode === 'register' && <input placeholder="Full name" value={f.name} onChange={set('name')} required minLength={2} />}
        <input type="email" placeholder="Email" value={f.email} onChange={set('email')} required autoComplete="username" />
        <input type="password" placeholder="Password (min 8 chars)" value={f.password} onChange={set('password')} required minLength={mode === 'register' ? 8 : 1} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
        {err && <div className="error">{err}</div>}
        <button disabled={busy}>{mode === 'login' ? 'Login' : 'Create student account'}</button>
        <button type="button" className="ghost" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setErr(''); }}>
          {mode === 'login' ? 'New student? Register' : 'Have an account? Login'}
        </button>
      </form>
    </div>
  );
}
