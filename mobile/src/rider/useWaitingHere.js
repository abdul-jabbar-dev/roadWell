import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

const EVERY_MS = 5000;   // a bus is close: getting on it must be noticed
const QUIET_MS = 45_000; // no bus close: only "still here" (the server forgets a phone after 3 minutes of silence)

/**
 * Two things share one position feed:
 *  - "I'm waiting here" (`active`): the person asks to be counted as waiting, at the stop and for the driver.
 *  - Watching (`auto`): while a bus runs, the phone sends its place without that, so that getting on a bus is noticed by itself.
 *    The server shows nobody as waiting then, only people who are on a bus.
 * The server decides from the distance to a running bus: within 100 ft for 10 s is on the bus, and then nobody is "waiting" any more.
 * Live only: stopping, logging out or closing the app removes the person.
 */
export function useWaitingHere({ here, name, studentId, faculty, getStop, auto = false, canRide = false, busNear = false }) {
  const [active, setActive] = useState(false);
  const [ride, setRide] = useState(null); // { state: 'waiting' | 'onboard', busId, busName }
  const [error, setError] = useState('');
  const latest = useRef({});
  latest.current = { here, name, studentId, faculty, active };
  const posting = active || (auto && canRide);
  const sent = useRef(false);

  const send = useCallback(async () => {
    const { here: at, name: n, studentId: id, faculty: f, active: wants } = latest.current;
    if (!at) return;
    try {
      const out = await api('/here', { method: 'POST', body: { lat: at.lat, lng: at.lng, waiting: wants, profile: { name: n, studentId: id || undefined, faculty: !!f } } });
      sent.current = true;
      setRide({ state: out.state, busId: out.busId, busName: out.busName });
      setError('');
      if (out.state === 'onboard' && wants) setActive(false); // arrived on the bus: no longer waiting
    } catch (e) { setError(e.message); }
  }, []);

  useEffect(() => {
    if (!posting) {
      if (sent.current) { sent.current = false; setRide(null); api('/here', { method: 'DELETE' }).catch(() => {}); } // nothing to watch for any more
      return undefined;
    }
    send();
    // Often only when it matters: a bus within a few hundred metres. Otherwise rarely, which saves data and battery.
    const timer = setInterval(send, busNear ? EVERY_MS : QUIET_MS);
    return () => clearInterval(timer);
  }, [posting, busNear, send]);
  useEffect(() => { if (posting && here) send(); }, [!!here, active]); // eslint-disable-line -- the first position, and the tap itself, go out at once

  // One button does both: share the position, and be counted at the stop so the driver sees the number ahead.
  const start = useCallback(() => {
    setActive(true);
    const stopId = getStop?.();
    if (stopId) api('/waiting', { method: 'POST', body: { stopId } }).catch(() => {});
  }, [getStop]);
  const stop = useCallback(() => {
    setActive(false); setError('');
    api('/waiting', { method: 'POST', body: { stopId: null } }).catch(() => {});
    if (!(auto && canRide)) { setRide(null); sent.current = false; return api('/here', { method: 'DELETE' }).catch(() => {}); }
    return Promise.resolve();
  }, [auto, canRide]);
  /** Counted on a bus you are not on: the server takes you off and does not count you on it again for 5 minutes. */
  const missed = useCallback(async () => {
    try { await api('/here/missed', { method: 'POST' }); setRide((r) => (r ? { ...r, state: 'waiting', busId: null, busName: null } : r)); setError(''); } catch (e) { setError(e.message); }
  }, []);
  // Waiting is private until you ask for it: only a ride is shown, or your own waiting.
  const state = ride && (active || ride.state === 'onboard') ? ride : null;
  return { active, state, error, start, stop, missed };
}
