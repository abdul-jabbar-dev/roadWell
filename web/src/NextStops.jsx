import { useEffect, useRef, useState } from 'react';
import { api, fmtEta, REPORTS } from './api.js';
import { useLiveBuses } from './useLiveBuses.jsx';

const distance = (m) => (m == null ? '' : m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`);

/** For the driver: the next station and who waits there, the ones after it, and one-tap reports. */
export default function NextStops({ bus }) {
  const { waiting } = useLiveBuses();
  const [error, setError] = useState('');
  const ahead = bus.etas ?? [];
  const [next, ...later] = ahead;
  const total = ahead.reduce((n, e) => n + (waiting[e.stopId] ?? 0), 0);

  // A short buzz when someone new starts waiting further on.
  const before = useRef(total);
  useEffect(() => { if (total > before.current) navigator.vibrate?.(400); before.current = total; }, [total]);

  const report = async (kind) => {
    setError('');
    try { await api('/driver/report', { method: 'POST', body: { kind: bus.report?.kind === kind ? null : kind } }); } catch (e) { setError(e.message); }
  };

  return (
    <section className="next-stop" aria-label="Next station">
      {next ? (
        <>
          <div className="smart-head"><span className="muted small">NEXT STATION</span><span className="muted small">{total} waiting ahead</span></div>
          <div className="next-main">
            <div><strong>{next.name}</strong><div className="muted small">{distance(next.meters)}{next.seconds != null && ` · ${fmtEta(next.seconds)}`}</div></div>
            <div className={`waiting-badge${waiting[next.stopId] ? ' on' : ''}`}><b>{waiting[next.stopId] ?? 0}</b><span>waiting</span></div>
          </div>
          {later.slice(0, 3).map((e) => (
            <div key={e.stopId} className="next-row"><span>{e.name}</span><span className="muted small">{e.seconds != null && fmtEta(e.seconds)}</span><b>{waiting[e.stopId] ? `🙋 ${waiting[e.stopId]}` : ''}</b></div>
          ))}
        </>
      ) : <p className="muted">Waiting for the bus position…</p>}
      <div className="report-row" role="group" aria-label="Tell the students">
        {Object.entries(REPORTS).map(([key, text]) => <button key={key} className={bus.report?.kind === key ? '' : 'ghost'} aria-pressed={bus.report?.kind === key} onClick={() => report(key)}>{text}</button>)}
      </div>
      {error && <div className="error">{error}</div>}
    </section>
  );
}
