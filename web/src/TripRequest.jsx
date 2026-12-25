// A rider asks the office for a trip of their own, and sees what became of each.
import { useState } from 'react';
import { api } from './api.js';
import { useGet } from './useGet.js';
import { Field, Form } from './Form.jsx';
import { useLiveSteady } from './useLiveBuses.jsx';
import { STATE, W, fmtDay } from './requestWords.js';

export default function TripRequest() {
  const { routes } = useLiveSteady(), got = useGet('/requests'), [f, setF] = useState({ places: '', when: '', vehicle: '', route: '', note: '' }), [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const send = async () => {
    await api('/requests', { method: 'POST', body: { places: f.places, start_at: new Date(f.when).getTime(), vehicle: f.vehicle, note: f.note, route_id: f.route ? Number(f.route) : null } });
    setF({ places: '', when: '', vehicle: '', route: '', note: '' }); await got.reload();
  };
  const cancel = async (id) => { try { await api(`/requests/${id}`, { method: 'DELETE' }); setError(''); } catch (e) { setError(e.message); } await got.reload(); };
  return (
    <div className="page">
      <h1>{W.title}</h1>
      <section className="box">
        <Form onSave={send} submit={W.send} saving={W.sending} cancel={null}>
          <Field label={W.places}><input value={f.places} onChange={set('places')} required minLength={2} maxLength={300} /></Field>
          <Field label={W.when}><input type="datetime-local" value={f.when} onChange={set('when')} required /></Field>
          <Field label={W.vehicle} optional><input value={f.vehicle} onChange={set('vehicle')} maxLength={60} list="rq-vehicles" /></Field>
          <datalist id="rq-vehicles">{got.data?.vehicles.map((v) => <option key={v} value={v} />)}</datalist>
          <Field label={W.route} optional><select value={f.route} onChange={set('route')}><option value="">{W.noRoute}</option>{routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
          <Field label={W.note} optional><input value={f.note} onChange={set('note')} maxLength={300} /></Field>
        </Form>
      </section>
      {(error || got.error) && <div className="error" role="alert">{error || got.error}</div>}
      {got.data?.requests.map((r) => (
        <section className="box request" key={r.id}>
          <div><strong>{r.places}</strong><span className={`pill ${STATE[r.state][0]}`}>{STATE[r.state][1]}</span></div>
          <p className="muted small">{[fmtDay(r.startAt), r.vehicle, r.route, r.note].filter(Boolean).join(' · ')}</p>
          {r.reason && <p className="small">{r.reason}</p>}
          {r.state === 'waiting' && <button className="ghost small" onClick={() => cancel(r.id)}>{W.cancel}</button>}
        </section>
      ))}
    </div>
  );
}
