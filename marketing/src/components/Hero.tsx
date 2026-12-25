'use client';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { along, advise, before, bothBuses, GAP, minutesLeft, ROUTE, type StopId, WALK } from '@/lib/city';
import { Bus, City, RouteLayer, spot } from './City';
import { useSway } from './useSway';

const ROUND_MS = 130_000;
const FIRST = before(6);

type Words = { map: string; names: Record<StopId, string>; stop: string; bus: readonly [string, string]; min: (n: number) => ReactNode; now: string; wait: (n: number) => string; go: string; close: string; here: string };
const WORDS: Record<'en' | 'bn', Words> = {
  en: {
    map: 'A street map with a bus route from Mirpur 10 to the Savar office, and two buses on it',
    names: { mirpur: 'Mirpur 10', technical: 'Technical', gabtoli: 'Gabtoli', savar: 'Savar office' },
    stop: 'Your stop: Gabtoli', bus: ['Bus 3', 'Bus 4'],
    min: (n) => <><b>{n}</b> min away</>, now: 'It’s here',
    wait: (n) => `Leave in ${n} min`, go: `Leave now, it is a ${WALK} minute walk`, close: 'The bus is close', here: 'The bus is at your stop',
  },
  bn: {
    map: 'মিরপুর ১০ থেকে সাভার অফিস পর্যন্ত একটি রুট, তার উপর দুটি বাস',
    names: { mirpur: 'মিরপুর ১০', technical: 'টেকনিক্যাল', gabtoli: 'গাবতলী', savar: 'সাভার অফিস' },
    stop: 'আপনার স্টপ: গাবতলী', bus: ['৩ নম্বর বাস', '৪ নম্বর বাস'],
    min: (n) => <><b>{n.toLocaleString('bn-BD')}</b> মিনিট বাকি</>, now: 'এসে গেছে',
    wait: (n) => `${n.toLocaleString('bn-BD')} মিনিট পরে বের হোন`, go: `এখনই বের হোন, হেঁটে ${WALK.toLocaleString('bn-BD')} মিনিট`, close: 'বাস খুব কাছে', here: 'বাস আপনার স্টপে',
  },
};

/** The whole first screen is the map. `children` is the headline panel. */
export function Hero({ bn = false, children }: { bn?: boolean; children: ReactNode }) {
  const w = WORDS[bn ? 'bn' : 'en'];
  const area = useRef<HTMLElement>(null);
  const one = useRef<HTMLSpanElement>(null), two = useRef<HTMLSpanElement>(null);
  const [view, setView] = useState({ left: 6, second: false });
  useSway(area);

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let t = FIRST, last = 0, frame = 0;
    const go = (now: number) => {
      if (last) t = (t + Math.min(now - last, 100) / ROUND_MS) % 1;
      last = now;
      const [a, b] = bothBuses(t), left = minutesLeft(t);
      if (!one.current || !two.current) return; // the page is going away
      one.current.style.transform = spot(along(ROUTE, a));
      two.current.style.transform = spot(along(ROUTE, b));
      // The nearer bus is the one that comes next: the second, once the first has passed the stop.
      const second = Math.abs(before(left) - b) < Math.abs(before(left) - a);
      setView((v) => (v.left === left && v.second === second ? v : { left, second }));
      frame = requestAnimationFrame(go);
    };
    const watch = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(frame);
      last = 0;
      if (e!.isIntersecting) frame = requestAnimationFrame(go);
    });
    watch.observe(area.current!);
    return () => { watch.disconnect(); cancelAnimationFrame(frame); };
  }, []);

  const told = advise(view.left);
  return (
    <section className="hero" ref={area}>
      <City view="at-hero" first>
        <RouteLayer names={w.names} label={w.map} />
        <Bus place={along(ROUTE, FIRST)} ref={one} />
        <Bus place={along(ROUTE, (FIRST + GAP) % 1)} ref={two} />
      </City>
      <div className="say panel">{children}</div>
      <div className="eta panel">
        <p className="eta-top"><span>{w.stop}</span><span>{w.bus[view.second ? 1 : 0]}</span></p>
        <p className="eta-min">{view.left ? w.min(view.left) : <b className="here">{w.now}</b>}</p>
        <div className="eta-line"><i style={{ transform: `scaleX(${1 - view.left / 20})` }} /></div>
        <p className={`eta-do ${told.say}`}>{told.say === 'wait' ? w.wait(told.inMinutes) : w[told.say]}</p>
      </div>
    </section>
  );
}
