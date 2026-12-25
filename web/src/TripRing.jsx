// One ring for a trip: its colour says how the trip is doing, how full it is how much is driven, the number how many minutes are left.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { fmtDelay, fmtEta, fmtTime } from './api.js';
import { isLost, linkText } from './TripCard.jsx';

const STOP_M = 60; // as near as this counts as being at a stop, as on the server
const LATE_SEC = 150; // from here on fmtDelay says so
const metres = (a, b) => Math.hypot(a.lat - b.lat, (a.lng - b.lng) * Math.cos((a.lat * Math.PI) / 180)) * 111_320;
/** The stop where this vehicle stands now, or undefined. */
const standsAt = (b, stops) => (b.online && b.lat != null && b.speed != null && b.speed < 1 ? stops.find((s) => metres(b, s) <= STOP_M) : undefined);

/** How a trip on the road is doing: { kind, label, tone, at }. What the office must know first wins. */
export function doing(b, stops = []) {
  if (b.sos) return { kind: 'sos', label: 'SOS', tone: 'bad' };
  if (b.status === 'broken') return { kind: 'broken', label: 'Broke down', tone: 'done' };
  if (b.paused) return { kind: 'break', label: 'On a break', tone: 'wait' };
  if (b.waiting) return { kind: 'ready', label: 'Ready', tone: 'plan' };
  if (isLost(b)) return { kind: 'lost', label: b.link ? linkText(b) : 'No signal', tone: 'wait' };
  const at = standsAt(b, stops);
  if (at) return { kind: 'stop', label: 'At a stop', tone: 'done', at };
  if (b.offRoute) return { kind: 'late', label: 'Off route', tone: 'wait' };
  return b.delaySec >= LATE_SEC ? { kind: 'late', label: fmtDelay(b.delaySec), tone: 'wait' } : { kind: 'going', label: fmtDelay(b.delaySec) ?? 'On the way', tone: 'ok' };
}
const SIGN = { broken: '!', lost: '?', break: 'Ⅱ', arrived: '✓' };

const NEAR = 5; // so many stops are shown whole; of more: the one before, the next two and the last
/** The stops for the box: { id, name, time, past, next }, and null where some are left out. `t`: what the server says of this trip. */
function stopsOf(b, stops, t) {
  const last = stops.findLastIndex((s) => b.passed?.includes(s.id)), ahead = stops.findIndex((s) => s.id === b.etas?.[0]?.stopId);
  const next = b.waiting ? 0 : ahead > last ? ahead : last + 1; // the first stop counts as passed only once the bus has left it
  const all = stops.map((s, i) => {
    const eta = b.etas?.find((e) => e.stopId === s.id)?.seconds, went = t?.passed?.[s.id];
    const past = !b.waiting && i <= last;
    const time = past ? (went ? fmtTime(went) : '✓') : b.waiting ? (s.at ? fmtTime(s.at) : '') : eta == null ? '—' : i === next ? fmtEta(eta) : fmtTime(Date.now() + eta * 1000);
    return { id: s.id, name: s.name, time, past, next: i === next };
  });
  if (all.length <= NEAR) return all;
  const keep = all.map((s, i) => i === next - 1 || i === next || i === next + 1 || i === all.length - 1);
  return all.flatMap((s, i) => (keep[i] ? [s] : i > 0 && !keep[i - 1] ? [] : [null]));
}

/** The small box beside the ring. It is no dialog: the page behind it goes on. */
function Peek({ at, children }) {
  const box = useRef(null), [place, setPlace] = useState(null);
  useLayoutEffect(() => {
    const r = at.getBoundingClientRect(), { offsetWidth: w, offsetHeight: h } = box.current, bar = innerWidth <= 760 ? 76 : 8;
    setPlace({ left: Math.max(8, Math.min(r.right + 10, innerWidth - w - 8)), top: Math.max(8, Math.min(r.top, innerHeight - h - bar)) });
  }, [at]);
  return createPortal(<div className="peek" ref={box} role="tooltip" style={place ?? { visibility: 'hidden' }}>{children}</div>, document.body);
}

/** `share`: 0 to 1, null when nobody knows. `left`: seconds. `children`: what the box beside it says, on hover, click or tap. */
export default function TripRing({ kind, label, share, left, children }) {
  const [open, setOpen] = useState(null); // 'over' while the mouse is there, 'held' after a click
  const ring = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const shut = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : e.type === 'scroll' || !ring.current?.contains(e.target)) setOpen(null); };
    const on = ['pointerdown', 'keydown', 'scroll'];
    on.forEach((n) => window.addEventListener(n, shut, true));
    return () => on.forEach((n) => window.removeEventListener(n, shut, true));
  }, [open]);
  const done = kind === 'arrived' || kind === 'sos' ? 1 : ['ready', 'lost', 'over'].includes(kind) ? 0 : share ?? 0;
  const sign = SIGN[kind] ?? (['ready', 'over'].includes(kind) ? '' : left == null ? (kind === 'sos' ? '!' : '') : String(Math.round(left / 60)));
  return (
    <button type="button" ref={ring} className={`ring is-${kind}`} aria-expanded={!!open} aria-label={`${label}${share != null && done > 0 && done < 1 ? `, ${Math.round(share * 100)}% of the way` : ''}${left != null ? `, ${fmtEta(left)} left` : ''}`}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setOpen((o) => o ?? 'over')} onPointerLeave={(e) => e.pointerType === 'mouse' && setOpen((o) => (o === 'over' ? null : o))}
      onClick={(e) => { e.stopPropagation(); setOpen(open === 'held' ? null : 'held'); }}>
      <svg viewBox="0 0 36 36" aria-hidden="true">
        <circle cx="18" cy="18" r="15" />
        {done > 0 && <circle className="ring-done" cx="18" cy="18" r="15" pathLength="100" strokeDasharray={done === 1 ? undefined : `${done * 100} 100`} transform="rotate(-90 18 18)" />}
      </svg>
      <span className={sign.length > 2 ? 'long' : undefined}>{sign}</span>
      {open && <Peek at={ring.current}>{children}</Peek>}
    </button>
  );
}

/** What the box says of a trip on the road. */
export function RunningDetails({ ends, bus, stops, trip, now }) {
  const sure = trip?.share != null && !['ready', 'lost'].includes(now.kind);
  return <>
    <strong>{ends}</strong>
    <p>{[bus.plate, now.label, trip?.left != null && now.kind !== 'lost' && `${fmtEta(trip.left)} left`].filter(Boolean).join(' · ')}</p>
    {stops.length > 0 && <ol>{stopsOf(bus, stops, trip).map((s, i) => (s ? <li key={s.id} className={s.past ? 'past' : s.next ? 'next' : undefined}><span>{s.name}</span><b>{s.time}</b></li> : <li key={`gap${i}`} className="gap">…</li>))}</ol>}
    {now.at && <p>Now at {now.at.name}</p>}
    {sure && <small>{Math.round(trip.share * 100)}% of the way</small>}
  </>;
}
/** And of one that is over. */
export const OverDetails = ({ ends, trip, label }) => <>
  <strong>{ends}</strong>
  <p>{[trip.plate, label].filter(Boolean).join(' · ')}</p>
  <ol><li className="past"><span>{trip.from ?? 'Start'}</span><b>{fmtTime(trip.startAt)}</b></li><li className={trip.endReason === 'arrived' ? 'past' : undefined}><span>{trip.endReason === 'arrived' ? trip.to ?? 'End' : 'Ended'}</span><b>{fmtTime(trip.endedAt)}</b></li></ol>
</>;
