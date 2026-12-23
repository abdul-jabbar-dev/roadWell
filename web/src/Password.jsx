// Choosing a password: after the link in an email, or by someone who is logged in.
import { useEffect, useState } from 'react';
import { auth } from './api.js';
import { PRODUCT } from './brand.js';
import Icon from './icons.jsx';
import Modal from './Modal.jsx';

function Fields({ children, onDone }) {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    if (a !== b) return setErr('The two passwords are not the same');
    setErr(''); setBusy(true);
    try { await auth.setPassword(a); await onDone(); } catch (e2) { setErr(e2.message); }
    setBusy(false);
  }
  return (
    <form className="builder" onSubmit={submit}>
      <label>New password (8 or more)<input type="password" value={a} onChange={(e) => setA(e.target.value)} required minLength={8} maxLength={72} autoComplete="new-password" /></label>
      <label>The same again<input type="password" value={b} onChange={(e) => setB(e.target.value)} required autoComplete="new-password" /></label>
      {err && <div className="error" role="alert">{err}</div>}
      <div className="row end">{children}<button disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button></div>
    </form>
  );
}

/** The page that a link from one of our emails opens. */
export function FromEmail({ onLogin, onCancel }) {
  const [state, setState] = useState(auth.link === 'recovery' ? 'loading' : 'enter');
  const [err, setErr] = useState('');
  useEffect(() => {
    auth.fromLink().then((s) => (auth.link === 'recovery' ? setState('choose') : onLogin(s)), (e) => { setErr(e.message); setState('bad'); });
    // once: the link works one time
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="login">
      <div className="card">
        <div className="login-head"><img className="logo" src="/icon.svg" alt="" /><h2>{PRODUCT}</h2></div>
        {state === 'choose' && <><h3>Choose a new password</h3><Fields onDone={async () => onLogin(await auth.fromLink())} /></>}
        {state === 'bad' && <><div className="error" role="alert">{err}</div><button onClick={onCancel}>Go to login</button></>}
        {(state === 'loading' || state === 'enter') && <p className="muted">Please wait…</p>}
      </div>
    </div>
  );
}

/** For the menu. Only with Supabase: the server's own login, for trying out, has no way to change it. */
export function ChangePassword({ className = 'item' }) {
  const [on, setOn] = useState(false);
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => { auth.usesSupabase().then(setOn, () => {}); }, []);
  if (!on) return null;
  const close = () => { setOpen(false); setDone(false); };
  return (
    <>
      <button className={className} onClick={() => setOpen(true)}><Icon name="lock" /> Password</button>
      {open && <Modal title="Change password" onClose={close}>{done
        ? <><p>Your new password is saved.</p><div className="row end"><button onClick={close}>Close</button></div></>
        : <Fields onDone={() => setDone(true)}><button type="button" className="ghost" onClick={close}>Cancel</button></Fields>}</Modal>}
    </>
  );
}
