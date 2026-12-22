import { useEffect, useRef } from 'react';
import { changes } from './alerts.js';
import { allowAlerts, tell } from './notify.js';

/** Tells the person what changed while the app is open or in the background. The phone shows it like any notification. */
export function useAlerts(snapshot, who, enabled = true) {
  const last = useRef(null);
  useEffect(() => { if (enabled) allowAlerts().catch(() => {}); }, [enabled]);
  const key = JSON.stringify(snapshot);
  useEffect(() => {
    if (!enabled) { last.current = null; return; }
    for (const n of changes(last.current, snapshot, who)) tell(n.title, n.body);
    last.current = snapshot;
  }, [key, enabled]); // eslint-disable-line
}
