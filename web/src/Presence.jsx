// Who of the drivers on a ride is there, live.
import { useEffect, useState } from 'react';
import { presenceOf } from './presence.js';
import { useLiveBuses } from './useLiveBuses.jsx';

const ago = (at) => { const s = Math.max(0, Math.round((Date.now() - at) / 1000)); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min`; };
/** Draws again now and then, so that "2 min ago" keeps counting. */
function useClock(on) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!on) return undefined;
    const t = setInterval(() => tick((n) => n + 1), 5000);
    return () => clearInterval(t);
  }, [on]);
}

export default function Presence({ bus }) {
  const { tone, label, since } = presenceOf(bus);
  useClock(since != null);
  return <span className={`presence ${tone}`}><i />{label}{since != null && <span className="muted"> · {ago(since)}</span>}</span>;
}

/** In the top bar of the office, on every page. */
export function OnlineCount({ onClick }) {
  const { list, connected } = useLiveBuses();
  const keys = list.filter((b) => b.trip).map((b) => presenceOf(b).key);
  if (!connected || !keys.length) return null;
  const on = keys.filter((k) => k === 'online').length, off = keys.filter((k) => k === 'offline' || k === 'nogps').length;
  return (
    <button className="ghost online-count" onClick={onClick} title="Drivers on a ride" aria-label={`${on} drivers online, ${off} not`}>
      <span className="presence ok"><i />{on}<span className="words"> online</span></span>
      {off > 0 && <span className="presence bad"><i />{off}<span className="words"> offline</span></span>}
    </button>
  );
}

/** What the drivers did since this page was opened, newest first. */
export function DriverActivity({ onMap }) {
  const { activity: events, list } = useLiveBuses();
  useClock(events.length > 0);
  return (
    <section className="box">
      <h2>Driver activity</h2>
      {!events.length && <p className="muted">A ride that starts, stops or loses its connection shows here at once.</p>}
      {events.slice(0, 8).map((e) => {
        const bus = list.find((b) => b.busId === e.busId);
        return (
          <button key={`${e.busId}-${e.at}-${e.text}`} className="happened" disabled={!bus} onClick={() => onMap(bus)}>
            <span className={`presence ${e.tone}`}><i /></span><span><strong>{e.driver || e.name}</strong> {e.text} <span className="muted">· {e.name}</span></span><span className="muted small">{ago(e.at)} ago</span>
          </button>
        );
      })}
    </section>
  );
}
