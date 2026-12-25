'use client';
import { useEffect, useReducer, useRef } from 'react';
import { advance, arrivesAt, decide, isOver, type Morning, MORNING, needsYou, OFFICE, placeOf, SHIFT, type Status, statusOf, TRIPS, type XY } from '@/lib/fleet';
import { FLEET_WORDS } from './fleetWords';

const MS_A_MINUTE = 420;
const TONE: Record<Status, string> = { noDriver: 'bad', broken: 'bad', jam: 'wait', late: 'wait', changing: 'wait', planned: 'idle', onTime: 'ok', arrived: 'ok' };
const LABEL = { narayanganj: { x: 536, y: 424, anchor: 'end' }, motijheel: { x: 506, y: 310, anchor: 'start' }, uttara: { x: 470, y: 50, anchor: 'start' }, mirpur: { x: 350, y: 128, anchor: 'start' } } as const;
const line = (road: readonly XY[]) => `M${road.map((p) => p.join(' ')).join('L')}`;

type Action = { type: 'decide'; trip: number } | { type: 'again' } | { type: 'tick'; ms: number };
const step = (m: Morning, a: Action): Morning => (a.type === 'decide' ? decide(m, a.trip) : a.type === 'again' ? MORNING : advance(m, a.ms / MS_A_MINUTE));

/** A morning with four buses. The visitor is the office and makes the two decisions that nobody else can make. */
export function FleetDemo({ bn = false }: { bn?: boolean }) {
  const w = FLEET_WORDS[bn ? 'bn' : 'en'];
  const [m, send] = useReducer(step, MORNING);
  const panel = useRef<HTMLDivElement>(null);
  const waits = needsYou(m), over = isOver(m), runs = waits < 0 && !over;

  useEffect(() => {
    if (!runs) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const t = setInterval(() => send({ type: 'tick', ms: 1200 }), 1200);
      return () => clearInterval(t);
    }
    let frame = 0, last = performance.now();
    const go = (now: number) => { send({ type: 'tick', ms: Math.min(now - last, 100) }); last = now; frame = requestAnimationFrame(go); };
    frame = requestAnimationFrame(go);
    return () => cancelAnimationFrame(frame);
  }, [runs]);

  // The pressed button goes away. Without this, people who use a keyboard would start again at the top of the page.
  const act = (a: Action) => { send(a); panel.current?.focus({ preventScroll: true }); };
  const driverMissing = waits >= 0 && !m.rides[waits]!.driver;
  const inTime = TRIPS.filter((_, i) => (arrivesAt(m, i) ?? Infinity) <= SHIFT).length;

  return (
    <div className="fleet">
      <svg viewBox="0 0 640 440" role="img" aria-label={w.map}>
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          {TRIPS.map((t) => <path key={t.id} d={line(t.road)} stroke="#b4c6c1" strokeWidth="22" />)}
          {TRIPS.map((t) => <path key={t.id} d={line(t.road)} stroke="#fff" strokeWidth="16" />)}
        </g>
        <rect x={OFFICE[0] - 26} y={OFFICE[1] - 26} width="52" height="52" rx="10" fill="#0d443e" />
        <path d={`M${OFFICE[0] - 12} ${OFFICE[1] + 12}V${OFFICE[1] - 10}H${OFFICE[0] + 12}V${OFFICE[1] + 12}M${OFFICE[0]} ${OFFICE[1] + 12}V${OFFICE[1] + 2}`} fill="none" stroke="#fff" strokeWidth="5" />
        <text x="24" y="56">{w.office}</text>
        {TRIPS.map((t, i) => {
          const s = statusOf(m, i), [x, y] = placeOf(m, i), l = LABEL[t.id];
          return (
            <g key={t.id}>
              <text x={l.x} y={l.y} textAnchor={l.anchor}>{w.trips[t.id]}</text>
              {s !== 'arrived' && (
                <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
                  {TONE[s] === 'bad' && <circle r="27" fill="#b02a2033" stroke="#b02a20" strokeWidth="3" />}
                  <rect x="-17" y="-13" width="34" height="26" rx="6" fill={s === 'noDriver' ? '#7d8f8a' : '#c22d1b'} stroke="#fff" strokeWidth="3" />
                  <path d="M-10 -4H10M-10 4H10" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
                </g>
              )}
            </g>
          );
        })}
      </svg>
      <div className="desk">
        <p className="desk-time">{w.time(m.now)}</p>
        <div className={`decide ${waits >= 0 ? 'wait' : ''}`} ref={panel} tabIndex={-1}>
          <div role="status">
            <strong>{waits >= 0 ? w.needsYou : over ? w.over : w.moving}</strong>
            <p>{waits >= 0 ? (driverMissing ? w.noDriver : w.broken) : over ? w.result(inTime) : w.watch}</p>
          </div>
          {waits >= 0 && <button type="button" className="button" onClick={() => act({ type: 'decide', trip: waits })}>{driverMissing ? w.giveDriver : w.giveBus}</button>}
          {over && <button type="button" className="button" onClick={() => act({ type: 'again' })}>{w.again}</button>}
        </div>
        <ul>
          {TRIPS.map((t, i) => {
            const s = statusOf(m, i), at = arrivesAt(m, i), lost = m.rides[i]!.lost;
            return (
              <li key={t.id}>
                <strong>{w.trips[t.id]}</strong>
                <span className={`pill ${TONE[s]}`}>{s === 'late' ? w.late(lost) : w.status[s]}</span>
                <span className="at">{at === null ? w.unknown : w.arrives(w.time(at))}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
