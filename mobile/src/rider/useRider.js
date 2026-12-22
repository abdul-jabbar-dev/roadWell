import { useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { useLive } from '../useLive.js';
import { usePrefs } from './prefs.js';
import { linesOf } from './lines.js';

const SILENT_MS = 60_000;

/** Live buses, and the lines to draw: each running trip as it really drives, and plain routes where none runs. */
export function useRider() {
  const live = useLive();
  usePrefs(); // keeps this screen in step with the saved choices
  const person = live.me?.priority ? 'priority' : 'regular'; // set by an admin, not by the phone
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => { if (AppState.currentState === 'active') setNow(Date.now()); }, 5000); return () => clearInterval(t); }, []);

  // Routes, trips and notices are kept on the phone by useLive (with today's date for the trips), so they show without internet too.
  const { loaded, routes, trips, notices } = live;

  // A trip that ends by itself sends no message about the day's list, so look at the buses too.
  const ids = live.buses.map((b) => b.trip?.id ?? 0).join();
  useEffect(() => { if (loaded) live.reload(); }, [ids]); // eslint-disable-line

  const { lines, lineOf } = useMemo(() => linesOf(routes, trips), [routes, trips]);
  const buses = useMemo(() => live.buses
    .filter((b) => { const t = trips.find((x) => x.id === b.trip?.id); return !t || t.audience === 'all' || t.audience === person; })
    .map((b) => {
      const age = Math.max(0, now - b.seenAt);
      return {
        ...b, online: live.connected && b.online && age < SILENT_MS, path: lineOf(b)?.path,
        etas: (b.etas ?? []).map((e) => ({ ...e, seconds: e.seconds == null ? null : Math.max(0, Math.round(e.seconds - age / 1000)) })), // keeps counting down between messages
      };
    }), [live.buses.map((b) => `${b.busId}:${b.seenAt}:${b.status}:${b.online}`).join(), trips, lineOf, person, now, live.connected]); // eslint-disable-line
  return { ...live, routes, trips, notices, lines, lineOf, buses, now, saved: !loaded && routes.length > 0 };
}
