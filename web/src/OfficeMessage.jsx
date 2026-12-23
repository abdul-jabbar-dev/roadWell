// What the office wants to tell a driver on the road: over everything else, with a sound, and one button.
import { useEffect } from 'react';
import { ring } from './ring.js';

const RINGS = 6, EVERY_MS = 4000; // then it only stays on the screen

/** `list`: messages that wait, oldest first. `onRead(message)`: the driver has seen it. */
export default function OfficeMessage({ list, t, onRead }) {
  const m = list[0], id = m?.id;
  useEffect(() => {
    if (!id) return undefined;
    let left = RINGS - 1;
    ring();
    const again = setInterval(() => { if (left-- > 0) ring(); else clearInterval(again); }, EVERY_MS);
    return () => clearInterval(again);
  }, [id]);
  if (!m) return null;
  return (
    <div className="office-call">
      <div role="alertdialog" aria-modal="true" aria-labelledby="office-text">
        <span aria-hidden="true">{m.kind === 'poke' ? '🔔' : m.kind === 'sos' ? '✅' : '💬'}</span>
        {m.kind === 'text' && <small>{t.fromOffice}</small>}
        <strong id="office-text">{m.kind === 'sos' ? t.sosSeen : m.text ?? t.poke}</strong>
        {m.kind === 'poke' && <p>{t.pokeMore}</p>}
        <button className="go-button" autoFocus onClick={() => onRead(m)}>{t.gotIt}</button>
      </div>
    </div>
  );
}
