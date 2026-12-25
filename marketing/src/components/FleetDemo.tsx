'use client';
import { useEffect, useReducer, useRef } from 'react';
import { advance, arrivesAt, decide, isOver, type Morning, MORNING, needsYou, OFFICE, placeOf, ROADS, SHIFT, type Status, statusOf, TRIPS } from '@/lib/fleet';
import { pathOf } from '@/lib/city';
import { Bus, City, Layer } from './City';
import { FLEET_WORDS } from './fleetWords';

const MS_A_MINUTE = 420;
const TONE: Record<Status, string> = { noDriver: 'bad', broken: 'bad', jam: 'wait', late: 'wait', changing: 'wait', planned: 'idle', onTime: 'ok', arrived: 'ok' };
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
      <div className="fleet-map">
        <City view="at-fleet">
          <Layer label={w.map}>
            {ROADS.map((r, i) => <path key={TRIPS[i]!.id} d={pathOf(r)} fill="none" stroke="#0d443e" strokeWidth="15" strokeLinejoin="round" strokeLinecap="round" />)}
            <rect x={OFFICE.x - 34} y={OFFICE.y - 34} width="68" height="68" rx="16" fill="#f5a623" stroke="#0d443e" strokeWidth="8" />
            <text x={OFFICE.x} y={OFFICE.y + 86} textAnchor="middle">{w.office}</text>
            {ROADS.map((r, i) => {
              const id = TRIPS[i]!.id, [x, y] = r.points[0]!;
              return <text key={id} x={x} y={y - 62} className="from" textAnchor="middle">{w.trips[id]}</text>;
            })}
          </Layer>
          {TRIPS.map((t, i) => {
            const s = statusOf(m, i);
            return s !== 'arrived' && <Bus key={t.id} place={placeOf(m, i)} tone={s === 'noDriver' ? 'bad off' : TONE[s]} />;
          })}
        </City>
      </div>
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
