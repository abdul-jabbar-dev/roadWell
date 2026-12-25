'use client';
import { type ReactNode, useEffect, useReducer } from 'react';
import { clock, LENGTH, minutesUntil, MY_STOP, nextStop, pointAt, STARTS_AT, STOPS, TRIP_MINUTES } from '@/lib/trip';
import { WORDS } from './heroWords';

const ROAD = 'M170 412V112H272a84 84 0 0 1 0 168H170M258 280L356 412';
const TRIP_MS = 26_000;
const JAM_MS = 3_500;
const JAM_MINUTES = 6;
/** Where each name stands beside the road. */
const NAMES = [
  { x: 170, y: 478, anchor: 'middle' }, { x: 118, y: 248, anchor: 'end' }, { x: 210, y: 58, anchor: 'middle' },
  { x: 408, y: 202, anchor: 'start' }, { x: 372, y: 478, anchor: 'middle' },
] as const;

type State = {
  phase: 'ready' | 'driving' | 'jam' | 'arrived';
  d: number;          // how far the bus really is
  seen: number;       // how far the office and the riders see it
  online: boolean;
  saved: number;      // positions that wait on the phone
  sent: number;       // positions that were sent late, after the last gap
  lost: number;       // minutes lost in jams until now
  ahead: number;      // minutes of the present jam that are still to come
};
type Action = { type: 'start' | 'jam' | 'net' } | { type: 'tick'; ms: number };

const READY: State = { phase: 'ready', d: 0, seen: 0, online: true, saved: 0, sent: 0, lost: 0, ahead: 0 };

function step(s: State, a: Action): State {
  switch (a.type) {
    case 'start':
      return { ...READY, phase: 'driving' };
    case 'jam':
      return s.phase === 'driving' ? { ...s, phase: 'jam', ahead: JAM_MINUTES } : s;
    case 'net':
      return s.online ? { ...s, online: false, saved: 0, sent: 0 } : { ...s, online: true, seen: s.d, sent: Math.floor(s.saved), saved: 0 };
    case 'tick': {
      const saved = s.online ? 0 : s.saved + a.ms / 90;
      if (s.phase === 'jam') {
        const passed = Math.min((a.ms / JAM_MS) * JAM_MINUTES, s.ahead);
        const ahead = s.ahead - passed;
        return { ...s, saved, lost: s.lost + passed, ahead, phase: ahead > 0.001 ? 'jam' : 'driving' };
      }
      if (s.phase !== 'driving') return s;
      const d = Math.min(s.d + (a.ms / TRIP_MS) * LENGTH, LENGTH);
      if (d >= LENGTH) return { ...s, d, seen: d, online: true, sent: s.online ? s.sent : Math.floor(saved), saved: 0, phase: 'arrived' };
      return { ...s, d, saved, seen: s.online ? d : s.seen };
    }
  }
}

const Bus = ({ at, ghost }: { at: number; ghost?: boolean }) => {
  const p = pointAt(at);
  return (
    <g transform={`translate(${p.x} ${p.y}) rotate(${p.angle})`} className={ghost ? 'ghost' : undefined}>
      <rect x="-34" y="-19" width="68" height="38" rx="8" fill="#c22d1b" stroke="#fff" strokeWidth="4" />
      <rect x="16" y="-13" width="9" height="26" rx="3" fill="#ffe3b0" />
      <path d="M-22 -7H8M-22 7H8" stroke="#8d1d10" strokeWidth="3" strokeLinecap="round" />
    </g>
  );
};

/** One trip on three screens. The visitor drives; `children` is the headline beside the road. */
export function HeroDemo({ bn = false, children }: { bn?: boolean; children: ReactNode }) {
  const w = WORDS[bn ? 'bn' : 'en'];
  const [s, send] = useReducer(step, READY);
  const moving = s.phase === 'driving' || s.phase === 'jam';

  useEffect(() => {
    if (!moving) return;
    // Who asked for less motion sees the bus jump from place to place.
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const t = setInterval(() => send({ type: 'tick', ms: 1500 }), 1500);
      return () => clearInterval(t);
    }
    let frame = 0, last = performance.now();
    const go = (now: number) => {
      send({ type: 'tick', ms: Math.min(now - last, 100) });
      last = now;
      frame = requestAnimationFrame(go);
    };
    frame = requestAnimationFrame(go);
    return () => cancelAnimationFrame(frame);
  }, [moving]);

  const total = s.lost + s.ahead;
  const now = STARTS_AT + (s.d / LENGTH) * TRIP_MINUTES + s.lost;
  const time = (m: number) => w.time(clock(m));
  const left = minutesUntil(MY_STOP, s.seen, Math.ceil(s.ahead));
  const next = nextStop(s.seen);
  const nextName = w.stops[next]!;
  const passed = w.stops[Math.max(next - 1, 0)]!;

  const rider = s.phase === 'ready' ? { big: time(STARTS_AT), small: w.leaves }
    : !s.online ? { big: w.waiting, small: w.lastSeen(passed) }
    : left === null ? { big: w.onBoard, small: w.toOffice(time(STARTS_AT + TRIP_MINUTES + total)) }
    : left <= 1 ? { big: w.here, small: w.atStop }
    : { big: w.minutes(left), small: s.phase === 'jam' ? w.jamRider : w.untilStop };
  const status = s.phase === 'ready' ? { text: w.notStarted, tone: 'wait' }
    : s.phase === 'arrived' ? { text: total ? w.arrivedLate(Math.round(total)) : w.arrived, tone: total ? 'wait' : 'ok' }
    : !s.online ? { text: w.disconnected, tone: 'bad' }
    : total ? { text: w.late(Math.round(total)), tone: 'wait' }
    : { text: w.onTime, tone: 'ok' };
  const driver = s.phase === 'ready' ? { text: w.ready, tone: 'idle' }
    : s.phase === 'arrived' ? { text: s.sent ? w.sentAll(s.sent) : w.tripOver, tone: 'idle' }
    : !s.online ? { text: w.saving(Math.floor(s.saved)), tone: 'wait' }
    : s.phase === 'jam' ? { text: w.jamSent, tone: 'wait' }
    : { text: s.sent ? w.sentAll(s.sent) : w.driving, tone: 'ok' };

  return (
    <section className="hero">
      <div className="wrap hero-grid">
        <div className="hero-words">{children}</div>
        <svg className="hero-road" viewBox="-10 24 540 470" role="img" aria-label={w.map}>
          <g fill="none" strokeLinecap="round" strokeLinejoin="round">
            <path d={ROAD} stroke="#fff" strokeWidth="72" />
            <path d={ROAD} stroke="#f5a623" strokeWidth="8" strokeDasharray="24 30" />
          </g>
          {STOPS.map((stop, i) => {
            const p = pointAt(stop.at), n = NAMES[i]!;
            return (
              <g key={stop.name} className={i === MY_STOP ? 'mine' : undefined}>
                <circle cx={p.x} cy={p.y} r="13" fill={s.seen >= stop.at && s.phase !== 'ready' ? '#0d443e' : '#fff'} stroke="#0d443e" strokeWidth="6" />
                <text x={n.x} y={n.y} textAnchor={n.anchor}>{w.stops[i]}</text>
                {i === MY_STOP && <text x={n.x} y={n.y + 25} textAnchor={n.anchor} className="yours">{w.yourStop}</text>}
              </g>
            );
          })}
          {!s.online && <Bus at={s.seen} ghost />}
          <Bus at={s.d} />
        </svg>

        <div className="screens">
          <div className="screen driver">
            <h2>{w.driver}</h2>
            <p className={`say ${driver.tone}`}>{driver.text}</p>
            {moving ? (
              <div className="keys">
                <button type="button" onClick={() => send({ type: 'jam' })} disabled={s.phase === 'jam' || total >= JAM_MINUTES * 3}>{w.jam}</button>
                <button type="button" onClick={() => send({ type: 'net' })}>{s.online ? w.cut : w.connect}</button>
              </div>
            ) : (
              <button type="button" className="start" onClick={() => send({ type: 'start' })}>{s.phase === 'ready' ? w.start : w.again}</button>
            )}
          </div>
          <div className="screen rider">
            <h2>{w.rider}</h2>
            <p className="big">{rider.big}</p>
            <p>{rider.small}</p>
          </div>
          <div className="screen office">
            <h2>{w.office}</h2>
            <dl>
              <div><dt>{w.status}</dt><dd><span className={`pill ${status.tone}`}>{status.text}</span></dd></div>
              <div><dt>{w.next}</dt><dd>{s.phase === 'arrived' ? w.none : nextName}</dd></div>
              <div><dt>{w.arrives}</dt><dd>{time(STARTS_AT + TRIP_MINUTES + total)}</dd></div>
              <div><dt>{w.now}</dt><dd>{time(now)}</dd></div>
            </dl>
          </div>
          <p className="sr-only" role="status">{s.phase === 'ready' ? '' : `${status.text}. ${driver.tone === 'wait' && !s.online ? '' : driver.text}`}</p>
        </div>
      </div>
    </section>
  );
}
