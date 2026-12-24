// The switch for notifications: shown where they are about, and asked for only by a press.
import { useState } from 'react';
import { pushState, usePush } from './push.js';

const NO = 'routewell.noRemind';
/** A card until it is on, or not wanted; the menu keeps the switch. `w`: its words. */
export function RemindCard({ w, lang }) {
  const { state, busy, error, flip } = usePush(lang);
  const [no, setNo] = useState(() => !!localStorage.getItem(NO) || pushState() === 'denied'); // they said no to the phone itself: that is an answer
  if (no || state === 'on' || state === 'none') return null;
  return (
    <section className="remind">
      <span aria-hidden="true">🔔</span>
      <div><strong>{w.title}</strong><p>{state === 'denied' ? w.denied : state === 'install' ? w.install : w.text}</p>{error && <p className="low" role="alert">{error}</p>}</div>
      <div className="remind-acts">{state === 'off' && <button disabled={busy} onClick={() => flip(true)}>{w.on}</button>}<button className="link" onClick={() => { localStorage.setItem(NO, '1'); setNo(true); }}>{w.no}</button></div>
    </section>
  );
}
/** The same as one line of the menu, where it can be switched off again. */
export function RemindItem({ w, lang }) {
  const { state, busy, flip } = usePush(lang);
  if (state !== 'on' && state !== 'off') return null;
  return <button className="item" aria-pressed={state === 'on'} disabled={busy} onClick={() => flip(state !== 'on')}><span className="item-mark" aria-hidden="true">{state === 'on' ? '🔔' : '🔕'}</span> {state === 'on' ? w.isOn : w.isOff}</button>;
}
