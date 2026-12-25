'use client';
import { type KeyboardEvent, useRef, useState } from 'react';
import { MODULES } from '@/content/platform';
import { SCREENS } from '@/content/screens';
import type { Lang } from '@/lib/country';
import { Screen } from './Screen';

/** The visitor walks through the product: one tab for each module, with its real screen. */
export function Explorer({ lang, label, more }: { lang: Lang; label: string; more: string }) {
  const [open, setOpen] = useState(0), list = useRef<HTMLDivElement>(null), modules = MODULES[lang];
  const keys = (e: KeyboardEvent) => {
    const to = { ArrowRight: open + 1, ArrowDown: open + 1, ArrowLeft: open - 1, ArrowUp: open - 1, Home: 0, End: modules.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = (to + modules.length) % modules.length;
    setOpen(next);
    (list.current!.children[next] as HTMLElement).focus();
  };
  return (
    <div className="explorer">
      <div className="tabs" role="tablist" aria-label={label} ref={list} onKeyDown={keys}>
        {modules.map((m, i) => <button key={m.id} type="button" role="tab" id={`tab-${m.id}`} aria-controls={`panel-${m.id}`} aria-selected={i === open} tabIndex={i === open ? 0 : -1} onClick={() => setOpen(i)}>{m.name}</button>)}
      </div>
      {modules.map((m, i) => (
        <div key={m.id} className="tab-panel" role="tabpanel" id={`panel-${m.id}`} aria-labelledby={`tab-${m.id}`} hidden={i !== open}>
          <div><h3>{m.title}</h3><p>{m.text}</p><p><a href={`/platform#${m.id}`}>{more}<span className="sr-only">: {m.name}</span></a></p></div>
          <Screen screen={SCREENS[lang][m.screen]} />
        </div>
      ))}
    </div>
  );
}
