import type { ReactNode, Ref } from 'react';
import night from '@/images/city-night.svg';
import day from '@/images/city.svg';
import { along, HEIGHT, LEFT, pathOf, type Place, ROUTE, STOPS, type StopId, TOP, WIDTH } from '@/lib/city';

const VIEW = `${LEFT} ${TOP} ${WIDTH} ${HEIGHT}`;

/**
 * The street map, filling its parent. `view` is a class that sets which part shows (--cx, --cy, --vw, --vh in globals.css).
 * Inside it 1 unit of the map is var(--u).
 */
export function City({ view, dark, first, children }: { view: string; dark?: boolean; first?: boolean; children?: ReactNode }) {
  return (
    <div className={`city-box ${view}`}>
      <div className="city">
        <img src={(dark ? night : day).src} width={WIDTH} height={HEIGHT} alt="" draggable={false} fetchPriority={first ? 'high' : 'low'} />
        {children}
      </div>
    </div>
  );
}

/** Drawn over the streets, in the units of the map. */
export const Layer = ({ children, label }: { children: ReactNode; label?: string }) => (
  <svg viewBox={VIEW} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>{children}</svg>
);

/** The route of the story with its stops. */
export function RouteLayer({ names, label }: { names?: Record<StopId, string>; label?: string }) {
  return (
    <Layer {...(label && { label })}>
      <path d={pathOf(ROUTE)} fill="none" stroke="#0d443e" strokeWidth="13" strokeLinejoin="round" strokeLinecap="round" />
      {STOPS.map((s) => {
        const p = along(ROUTE, s.at), mine = s.id === 'gabtoli', x = Math.round(p.x), y = Math.round(p.y);
        return (
          <g key={s.id}>
            <circle cx={x} cy={y} r={mine ? 15 : 11} fill={mine ? '#f5a623' : '#fff'} stroke="#0d443e" strokeWidth="6" />
            {names && <text x={x + (s.right ? 24 : -24)} y={y - 18} textAnchor={s.right ? 'start' : 'end'}>{names[s.id]}</text>}
          </g>
        );
      })}
    </Layer>
  );
}

/** Moves only by transform, so the streets are never painted again. */
export const spot = ({ x, y, angle }: Place) =>
  `translate(calc(var(--u) * ${(x - LEFT).toFixed(1)}), calc(var(--u) * ${(y - TOP).toFixed(1)})) rotate(${angle.toFixed(1)}deg)`;

export function Bus({ place, tone = '', ref }: { place: Place; tone?: string; ref?: Ref<HTMLSpanElement> }) {
  return (
    <span className={`bus ${tone}`} style={{ transform: spot(place) }} ref={ref} aria-hidden="true">
      <svg viewBox="-44 -44 88 88">
        <circle r="44" className="halo" />
        <rect x="-27" y="-14" width="54" height="28" rx="8" stroke="#fff" strokeWidth="4" className="body" />
        <rect x="12" y="-9" width="8" height="18" rx="2" fill="#ffd98c" />
      </svg>
    </span>
  );
}
