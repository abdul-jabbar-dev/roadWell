import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { useLiveSteady } from './useLiveBuses.jsx';

/** What the server says at this address: asked again when an admin changes something, and every `every` ms if given. No address: nothing is asked. */
export function useGet(path, every) {
  const version = useLiveSteady()?.version;
  const [got, setGot] = useState({});
  const [error, setError] = useState('');
  const wanted = useRef(path); // a slow answer to an earlier question is dropped
  useEffect(() => { wanted.current = path; }, [path]);
  const reload = useCallback(async () => {
    if (!path) return;
    try { const data = await api(path); if (wanted.current === path) { setGot({ path, data }); setError(''); } } catch (e) { if (wanted.current === path) setError(e.message); }
  }, [path]);
  useEffect(() => { reload(); }, [reload, version]);
  useEffect(() => { if (!every) return; const t = setInterval(reload, every); return () => clearInterval(t); }, [reload, every]);
  return { data: got.path === path ? got.data ?? null : null, error, setError, reload };
}
