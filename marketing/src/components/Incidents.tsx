'use client';
import { useEffect, useRef, useState } from 'react';
import { along, ROUTE } from '@/lib/city';
import { Bus, City, RouteLayer, spot } from './City';

export type Incident = { title: string; text: string; tag: string; tone: 'ok' | 'wait' | 'bad'; what: string; note: string; at: number };

/** Problems of a morning. Choose one, and the bus drives to the place where it happens. */
export function Incidents({ items }: { items: Incident[] }) {
  const [chosen, choose] = useState(0);
  const bus = useRef<HTMLSpanElement>(null), was = useRef(items[0]!.at);
  const now = items[chosen]!;

  useEffect(() => {
    const from = was.current, start = performance.now();
    const ms = from === now.at || matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 900;
    let frame = 0;
    const go = (time: number) => {
      if (!bus.current) return;
      const k = ms ? Math.min((time - start) / ms, 1) : 1;
      was.current = from + (now.at - from) * (1 - (1 - k) ** 3);
      bus.current.style.transform = spot(along(ROUTE, was.current));
      if (k < 1) frame = requestAnimationFrame(go);
    };
    frame = requestAnimationFrame(go);
    return () => cancelAnimationFrame(frame);
  }, [now.at]);

  return (
    <div className="incidents">
      <ul>
        {items.map((x, i) => (
          <li key={x.title} className={i === chosen ? 'on' : undefined}>
            <h3><button type="button" aria-expanded={i === chosen} onClick={() => choose(i)}>{x.title}</button></h3>
            <p>{x.text}</p>
          </li>
        ))}
      </ul>
      <div className="view">
        <City view="at-incident"><RouteLayer /><Bus place={along(ROUTE, items[0]!.at)} tone={now.tone} ref={bus} /></City>
        <div className="panel" role="status">
          <span className={`pill ${now.tone}`}>{now.tag}</span>
          <strong>{now.what}</strong>
          <p>{now.note}</p>
        </div>
      </div>
    </div>
  );
}
