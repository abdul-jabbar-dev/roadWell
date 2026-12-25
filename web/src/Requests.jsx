// The office answers the trip requests of riders, and sees all that were asked.
import { useState } from 'react';
import { api } from './api.js';
import { useGet } from './useGet.js';
import { useLiveBuses } from './useLiveBuses.jsx';
import Modal from './Modal.jsx';
import { Field, Form } from './Form.jsx';
import { STATE, W, fmtDay } from './requestWords.js';

export default function Requests({ drivers }) {
  const got = useGet('/admin/requests', 60_000), [answer, setAnswer] = useState(null); // { r, yes }
  if (got.error) return <div className="error" role="alert">{got.error}</div>;
  if (!got.data?.length) return null;
  const done = async () => { setAnswer(null); await got.reload(); };
  return (
    <details className="box requests" open={got.data.some((r) => r.state === 'waiting')}>
      <summary><strong>{W.office}</strong> <span className="pill">{got.data.filter((r) => r.state === 'waiting').length}</span></summary>
      {got.data.map((r) => (
        <div className="request" key={r.id}>
          <div><strong>{r.places}</strong><span className={`pill ${STATE[r.state][0]}`}>{STATE[r.state][1]}</span></div>
          <p className="muted small">{[fmtDay(r.startAt), r.vehicle, r.route, r.note, r.reason].filter(Boolean).join(' · ')}</p>
          <p className="muted small">{W.history(r)}</p>
          {r.state === 'waiting' && <div className="row"><button className="small" onClick={() => setAnswer({ r, yes: true })}>{W.yes}</button><button className="ghost small" onClick={() => setAnswer({ r, yes: false })}>{W.no}</button></div>}
        </div>
      ))}
      {answer && <Answer {...answer} drivers={drivers} onDone={done} onClose={() => setAnswer(null)} />}
    </details>
  );
}

function Answer({ r, yes, drivers, onDone, onClose }) {
  const { routes, fleet } = useLiveBuses(), [f, setF] = useState({ route: r.routeId ?? '', bus: '', driver: '', direction: 'incoming', reason: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    await api(`/admin/requests/${r.id}/${yes ? 'yes' : 'no'}`, { method: 'POST', body: yes ? { bus_id: Number(f.bus), driver_id: Number(f.driver), route_id: Number(f.route), direction: f.direction } : { reason: f.reason } });
    await onDone();
  };
  const pick = (key, label, rows) => <Field label={label}><select value={f[key]} onChange={set(key)} required><option value="">{W.choose}</option>{rows.map((x) => <option key={x.id ?? x.busId} value={x.id ?? x.busId}>{x.name}</option>)}</select></Field>;
  return (
    <Modal title={r.places} lead={`${r.rider} · ${fmtDay(r.startAt)}`} onClose={onClose}>
      <Form onSave={save} submit={yes ? W.make : W.refuse}>
        {yes ? <>
          {pick('route', W.route, routes)}
          <Field label={W.direction}><select value={f.direction} onChange={set('direction')}><option value="incoming">{W.incoming}</option><option value="outgoing">{W.outgoing}</option></select></Field>
          {pick('bus', W.bus, fleet)}
          {pick('driver', W.driver, drivers)}
        </> : <Field label={W.reason} optional><input value={f.reason} onChange={set('reason')} maxLength={200} /></Field>}
      </Form>
    </Modal>
  );
}
