// The seat map of a trip. What the driver presses shows at once; the answer of the server is the whole map, so a guess that was
// wrong is corrected. The same rules as web/src/load.jsx.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { troubleOf } from './words.js';

/** Loaded again when `rev` says that something on board changed, unless we have that one already. Changes go one after the other. */
export function useSeats(tripId, rev) {
  const [map, setMap] = useState(null), [error, setError] = useState('');
  const sure = useRef(null), newest = useRef(rev), open = useRef(0), queue = useRef(Promise.resolve());
  const load = useCallback(() => (tripId ? api(`/trips/${tripId}/seats`).then((m) => { sure.current = m; if (!open.current) setMap(m); setError(''); }) : Promise.resolve()).catch((e) => setError(troubleOf(e))), [tripId]);
  useEffect(() => { newest.current = rev; if (!open.current && (rev == null || sure.current?.rev !== rev)) load(); }, [load, rev]);
  const change = useCallback((guess, path, method, body) => {
    open.current++;
    setError('');
    setMap((m) => (m ? guess(m) : m));
    queue.current = queue.current.then(async () => {
      let failed = null;
      try { sure.current = await api(`/trips/${tripId}/${path}`, { method, body }); } catch (e) { failed = e; }
      open.current--;
      if (!open.current) setMap(sure.current);
      if (failed || (!open.current && newest.current > sure.current.rev)) await load(); // somebody else changed something meanwhile
      if (failed) setError(troubleOf(failed));
    });
    return queue.current;
  }, [tripId, load]);
  return { map, error, load, change };
}
