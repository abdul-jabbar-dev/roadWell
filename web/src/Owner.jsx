// The panel of the one who owns the product. It has its own login (the server's settings), kept for this tab only.
import { useCallback, useEffect, useState } from 'react';
import { SERVER } from './api.js';
import { Field, Form } from './Form.jsx';
import Modal from './Modal.jsx';
import { day, lastDay } from './money.js';
import { W } from './ownerWords.js';

const KEPT = 'routewell.owner';
async function ask(path, { token, method = 'GET', body } = {}) {
  const res = await fetch(`${SERVER}/api/owner${path}`, { method, headers: { ...(body && { 'content-type': 'application/json' }), ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  if (path.endsWith('/file') && res.ok) return res.blob();
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'No answer from the server'), { status: res.status });
  return data;
}

export default function Owner() {
  const [token, setToken] = useState(() => sessionStorage.getItem(KEPT)), [f, setF] = useState({ email: '', password: '' });
  const enter = (t) => { if (t) sessionStorage.setItem(KEPT, t); else sessionStorage.removeItem(KEPT); setToken(t); };
  if (token) return <Panel token={token} leave={() => enter(null)} />;
  return (
    <div className="login"><div className="card">
      <strong>{W.title}</strong>
      <Form onSave={async () => enter((await ask('/login', { method: 'POST', body: f })).token)} submit={W.enter} cancel={null}>
        <Field label={W.email}><input type="email" autoComplete="username" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></Field>
        <Field label={W.password}><input type="password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></Field>
      </Form>
    </div></div>
  );
}

function Panel({ token, leave }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [open, setOpen] = useState(null); // { org, request, reject, endTrial }
  const load = useCallback(() => ask('/overview', { token }).then((d) => { setData(d); setError(''); }).catch((e) => (e.status === 401 ? leave() : setError(e.message))), [token, leave]);
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!data) return <main className="owner">{error ? <div className="error">{error}</div> : <p className="muted">Loading…</p>}</main>;
  const waiting = data.requests.filter((r) => r.state === 'new'), done = () => { setOpen(null); load(); };
  return (
    <main className="owner">
      <header className="head"><h1>{W.title}</h1><button className="ghost small" onClick={leave}>{W.out}</button></header>
      {error && <div className="error">{error}</div>}
      <div className="figures">
        <div><span>{W.customers}</span><strong>{data.totals.customers}</strong><small>{Object.entries(data.totals.states).map(([k, n]) => `${W.state[k]} ${n}`).join(' · ')}</small></div>
        <div><span>{W.plan}</span><strong>{data.totals.customers - (data.totals.plans.none ?? 0)}</strong><small>{Object.entries(data.totals.plans).map(([k, n]) => `${W.plans[k]} ${n}`).join(' · ')}</small></div>
        <div><span>{W.buses}</span><strong>{data.totals.buses}</strong></div>
      </div>
      <section className="box"><h2>{W.requests}</h2>
        {!waiting.length && <p className="muted">{W.none}</p>}
        {waiting.map((r) => (
          <div className="request" key={r.id}>
            <div><strong>{r.name}</strong><span className="muted small">{day(r.at)}</span></div>
            <p>{W.reference}: <strong>{r.transaction}</strong></p>
            {r.wish && <p className="small">{W.paidFor(r.wish)}{r.amount != null && <> · <strong>{W.amount(r.amount)}</strong></>}</p>}
            {r.vehicles?.length > 0 && <p className="small">{W.turnOn}: {r.vehicles.join(', ')}</p>}
            {r.problem && <p className="error">{r.problem}</p>}
            <div className="row">
              <button className="ghost small" onClick={() => ask(`/requests/${r.id}/file`, { token }).then((b) => window.location.assign(URL.createObjectURL(b))).catch((e) => setError(e.message))}>{W.see}</button>
              <button className="small" onClick={() => setOpen({ org: data.customers.find((c) => c.id === r.orgId), request: r })}>{W.approve}</button>
              <button className="ghost small" onClick={() => setOpen({ request: r, reject: true })}>{W.reject}</button>
            </div>
          </div>
        ))}
      </section>
      <section className="box"><h2>{W.customers}</h2>
        {data.customers.map((c) => (
          <div className="request" key={c.id}>
            <div><strong>{c.name}</strong><span className="pill">{W.state[c.state]}</span></div>
            <p className="muted small">{`${W.plans[c.plan ?? 'none']} · ${lastDay(c.until)}`}</p>
            <p className="muted small">{W.uses(c)}</p>
            <button className="ghost small" onClick={() => setOpen({ org: c })}>{W.activate}</button>
            {c.freeLeft && <button className="ghost small" onClick={() => setOpen({ org: c, endTrial: true })}>{W.endTrial}</button>}
          </div>
        ))}
      </section>
      {!!data.log.length && <details className="box"><summary><strong>{W.activity}</strong></summary>{data.log.map((e) => <p className="muted small" key={e.at}>{[day(e.at), e.what, e.name, e.detail].filter(Boolean).join(' · ')}</p>)}</details>}
      {open?.reject && <Reject token={token} r={open.request} onDone={done} onClose={() => setOpen(null)} />}
      {open?.endTrial && <EndTrial token={token} org={open.org} onDone={done} onClose={() => setOpen(null)} />}
      {open && !open.reject && !open.endTrial && <Activate token={token} {...open} plans={data.plans} onDone={done} onClose={() => setOpen(null)} />}
    </main>
  );
}

function Reject({ token, r, onDone, onClose }) {
  const [note, setNote] = useState('');
  return (
    <Modal title={r.name} lead={r.transaction} onClose={onClose}>
      <Form onSave={async () => { await ask(`/requests/${r.id}/reject`, { token, method: 'POST', body: { note } }); onDone(); }} submit={W.reject}>
        <Field label={W.why} optional><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} /></Field>
      </Form>
    </Modal>
  );
}

function EndTrial({ token, org, onDone, onClose }) {
  return (
    <Modal title={org.name} lead={W.endTrialSure} onClose={onClose}>
      <Form onSave={async () => { await ask(`/orgs/${org.id}/end-trial`, { token, method: 'POST' }); onDone(); }} submit={W.endTrial}><></></Form>
    </Modal>
  );
}

function Activate({ token, org, request, plans, onDone, onClose }) {
  const asked = request?.wish, adding = asked?.kind === 'add';
  // What they paid for stands fixed; changing it takes a tap on Edit.
  const [fixed, setFixed] = useState(!!asked);
  const [f, setF] = useState({ plan: asked?.plan ?? org.plan ?? 'monthly', buses: asked?.buses ?? org.maxBuses, days: asked?.days ?? 7, method: 'bkash', reference: request?.transaction ?? '' }), [q, setQ] = useState(null), [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const wish = adding ? `kind=add&buses=${f.buses}` : `plan=${f.plan}&buses=${f.buses}${f.plan === 'monthly' ? '' : `&days=${f.days}`}`;
  useEffect(() => { let mine = true; setQ(null); ask(`/orgs/${org.id}/quote?${wish}`, { token }).then((d) => mine && (setQ(d), setError(''))).catch((e) => mine && setError(e.message)); return () => { mine = false; }; }, [org.id, token, wish]);
  const save = async () => {
    if (!q) throw new Error(error || 'Wait for the price');
    await ask(`/orgs/${org.id}/activate`, { token, method: 'POST', body: { ...(adding ? { kind: 'add' } : { plan: f.plan, ...(f.plan !== 'monthly' && { days: Number(f.days) }) }), buses: Number(f.buses), method: f.method, reference: f.reference || undefined, after: q.after, have: q.have, request: request?.id } });
    onDone();
  };
  return (
    <Modal title={org.name} lead={W.activate} onClose={onClose}>
      <Form onSave={save} submit={W.approve}>
        {request && <p className="muted small">{asked ? W.filled : W.notSaid}{fixed && <button type="button" className="ghost small" onClick={() => setFixed(false)}>{W.edit}</button>}</p>}
        {!adding && <Field label={W.plan}><select value={f.plan} onChange={set('plan')} disabled={fixed}>{plans.map((p) => <option key={p} value={p}>{W.plans[p]}</option>)}</select></Field>}
        <Field label={adding ? W.more : W.vehicles}><input type="number" min="1" value={f.buses} onChange={set('buses')} disabled={fixed} required /></Field>
        {!adding && f.plan !== 'monthly' && <Field label={W.days}><input type="number" min="1" max="366" value={f.days} onChange={set('days')} disabled={fixed} required /></Field>}
        <Field label={W.method}><select value={f.method} onChange={set('method')}>{['bkash', 'nagad', 'bank', 'cash', 'free'].map((m) => <option key={m} value={m}>{m}</option>)}</select></Field>
        <Field label={W.reference} optional><input value={f.reference} onChange={set('reference')} maxLength={80} /></Field>
        {q && <p className="summary">{W.amount(f.method === 'free' ? 0 : q.amount)}</p>}
        {error && <div className="error" role="alert">{error}</div>}
      </Form>
    </Modal>
  );
}
