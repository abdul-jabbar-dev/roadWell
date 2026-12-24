// Choosing a password: after the link in an email, or by someone who is logged in.
import { useEffect, useState } from 'react';
import { auth } from './api.js';
import { PRODUCT } from './brand.js';
import Icon from './icons.jsx';
import Modal from './Modal.jsx';
import { Field, Foot, Form, PasswordInput } from './Form.jsx';

/** `cancel`: the words on the button that leaves; none on the page that a link opens. */
function Fields({ cancel, onDone }) {
  const [a, setA] = useState('');
  const save = async () => { await auth.setPassword(a); await onDone(); };
  return (
    <Form onSave={save} submit="Save password" cancel={cancel}>
      <Field label="New password" hint="8 characters or more. Press Show to check it."><PasswordInput value={a} onChange={(e) => setA(e.target.value)} required minLength={8} maxLength={72} autoComplete="new-password" /></Field>
    </Form>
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
        {state === 'choose' && <><h3>Choose a new password</h3><Fields cancel={null} onDone={async () => onLogin(await auth.fromLink())} /></>}
        {state === 'bad' && <><div className="error" role="alert">{err}</div><button onClick={onCancel}>Go to login</button></>}
        {(state === 'loading' || state === 'enter') && <p className="muted">Please wait…</p>}
      </div>
    </div>
  );
}

/** For the menu. Only with Supabase: the server's own login, for trying out, has no way to change it. */
export function ChangePassword({ className = 'item', label = 'Password' }) {
  const [on, setOn] = useState(false);
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => { auth.usesSupabase().then(setOn, () => {}); }, []);
  if (!on) return null;
  const close = () => { setOpen(false); setDone(false); };
  return (
    <>
      <button className={className} onClick={() => setOpen(true)}><Icon name="lock" /> {label}</button>
      {open && <Modal title="Change password" onClose={close}>{done
        ? <><p>✓ Your new password is saved.</p><Foot><button onClick={close}>Close</button></Foot></>
        : <Fields cancel="Cancel" onDone={() => setDone(true)} />}</Modal>}
    </>
  );
}
