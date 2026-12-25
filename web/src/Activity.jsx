// Who changed what, newest first: of everything, or about one thing.
import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { useLiveSteady } from './useLiveBuses.jsx';
import { usePlace } from './place.jsx';
import { To } from './links.jsx';

const PAGE = 50;
const when = (ms) => new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function Activity({ kind, id }) {
  const place = usePlace(), { version, cargo } = useLiveSteady();
  const [rows, setRows] = useState(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const ask = useCallback((before) => api(`/admin/activity?${new URLSearchParams({ ...(kind && { kind, id }), ...(!kind && place.branch && { branch: place.branch.id }), ...(before && { before }) })}`), [kind, id, place.branch?.id]); // eslint-disable-line
  useEffect(() => {
    let current = true;
    ask().then((l) => { if (current) { setRows(l); setMore(l.length === PAGE); setError(''); } }).catch((e) => current && setError(e.message));
    return () => { current = false; };
  }, [ask, version, cargo]);
  const older = async () => { try { const l = await ask(rows.at(-1).id); setRows([...rows, ...l]); setMore(l.length === PAGE); } catch (e) { setError(e.message); } };
  return (
    <>
      {error && <div className="error" role="alert">{error}</div>}
      {rows && !rows.length && <p className="muted">Nothing was changed yet. Changes are kept for half a year.</p>}
      <ol className="log">
        {rows?.map((r) => (
          <li key={r.id}>
            <span className="muted small">{when(r.at)} · {r.by}</span>
            <p>{r.text}</p>
            <span className="chips">{r.items.filter((x) => x.kind !== kind || x.id !== id).map((x) => <To key={`${x.kind}${x.id}`} kind={x.kind} id={x.id} className="chip">{x.name}</To>)}</span>
          </li>
        ))}
      </ol>
      {more && <button className="ghost" onClick={older}>Show older changes</button>}
    </>
  );
}
