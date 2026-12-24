import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import ConfirmModal from './ConfirmModal.jsx';

const SOURCES = ['all', 'server', 'api', 'web', 'driver-app', 'rider-app', 'admin-app'];

export default function DeveloperLog() {
  const [logs, setLogs] = useState([]);
  const [source, setSource] = useState('all');
  const [query, setQuery] = useState('');
  const [auto, setAuto] = useState(true);
  const [busy, setBusy] = useState(false);
  const [askClear, setAskClear] = useState(false);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    try {
      const qs = source === 'all' ? '' : `?source=${encodeURIComponent(source)}`;
      const { logs: rows } = await api(`/super/logs${qs}`);
      setLogs(rows ?? []);
      setErr('');
    } catch (e) { setErr(e.message); }
  }, [source]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!auto) return;
    const id = setInterval(load, 5000);
    return () => clearInterval(id);
  }, [auto, load]);

  const clear = async () => {
    setBusy(true);
    try { await api('/super/logs', { method: 'DELETE' }); setLogs([]); setAskClear(false); }
    catch (e) { setErr(e.message); setAskClear(false); }
    setBusy(false);
  };

  const q = query.trim().toLowerCase();
  const shown = q
    ? logs.filter((l) => [l.message, l.detail, l.route, l.source, l.user].some((v) => v?.toLowerCase().includes(q)))
    : logs;

  return (
    <div className="page" style={{ maxWidth: 1000, margin: '0 auto', display: 'grid', gap: 12 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <h2 style={{ margin: 0 }}>Developer &amp; System Log</h2>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}>
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Auto-refresh (5s)
          </label>
          <button type="button" className="ghost" onClick={load}>Refresh</button>
          <button type="button" className="danger" disabled={busy || logs.length === 0} onClick={() => setAskClear(true)}>Clear</button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        {SOURCES.map((s) => (
          <button key={s} type="button" className={source === s ? '' : 'ghost'} onClick={() => setSource(s)}>
            {s === 'all' ? 'All' : s}
          </button>
        ))}
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter message, route, user…"
          style={{ flex: 1, minWidth: 200 }}
        />
      </div>

      {err && <div className="error">{err}</div>}

      {shown.length === 0 ? (
        <p className="muted">No errors recorded{source !== 'all' ? ` for ${source}` : ''}.</p>
      ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          {shown.map((l) => (
            <div key={l.id} className="card" style={{ padding: 12, display: 'grid', gap: 6 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 12 }}>
                <span className={`pill ${l.level === 'warn' ? '' : 'bad'}`}>{l.source} · {l.level}</span>
                <span className="muted">{new Date(l.ts).toLocaleString()}</span>
                {l.route && <code>{l.route}</code>}
                {l.user && <span className="muted">user: {l.user}</span>}
              </div>
              <div style={{ fontWeight: 600, wordBreak: 'break-word' }}>{l.message}</div>
              {l.detail && (
                <details>
                  <summary className="muted small" style={{ cursor: 'pointer' }}>Details</summary>
                  <pre style={{ margin: '6px 0 0', fontSize: 12, overflowX: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{l.detail}</pre>
                </details>
              )}
            </div>
          ))}
        </div>
      )}
      <ConfirmModal open={askClear} title="Clear the system log?" message="All its lines are deleted, for every organization." confirmText="Clear the log" onConfirm={clear} onCancel={() => setAskClear(false)} />
    </div>
  );
}
