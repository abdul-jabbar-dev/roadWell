// The office duty on the driver's page: check in, check out. Only where the office has turned it on; a trip never waits for it.
import { useState } from 'react';
import { api } from './api.js';
import { say, timeIn, troubleOf } from './driverWords.js';

export default function DriverDuty({ duty, t, lang, onChange }) {
  const [asking, setAsking] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), w = t.duty;
  const tell = async (on) => { setBusy(true); setError(''); try { await api('/driver/duty', { method: 'POST', body: { on } }); await onChange(); setAsking(false); } catch (e) { setError(troubleOf(e)); } setBusy(false); };
  return (
    <section className="dr-duty">
      {duty.since == null ? <><strong>{w.ask}</strong><p className="go-hint">{w.askMore}</p><button className="go-button" disabled={busy} onClick={() => tell(true)}>{w.on}</button></>
        : asking ? <div className="go-sure" role="group" aria-label={w.sure}><strong>{w.sure}</strong><p className="go-hint">{w.sureMore}</p><div><button className="go-button" disabled={busy} onClick={() => tell(false)}>{w.yes}</button><button className="go-button plain" autoFocus onClick={() => setAsking(false)}>{w.no}</button></div></div>
          : <div className="dr-duty-on"><span><strong>{w.since} {timeIn(lang, duty.since)}</strong>{duty.shift && <small>{duty.shift}, {timeIn(lang, duty.from)} – {timeIn(lang, duty.to)}</small>}</span><button className="go-button plain small" onClick={() => setAsking(true)}>{w.off}</button></div>}
      {error && <p className="go-error" role="alert">{say(t, lang, error)}</p>}
    </section>
  );
}
