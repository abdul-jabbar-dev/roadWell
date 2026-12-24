import { useEffect, useRef } from 'react';
import { isPhone } from './usePhone.js';

/**
 * The window itself: a box in the middle of a wide screen, a sheet from below on a phone. The browser keeps the keyboard inside it.
 * `lead`: a line below the title. `focus`: start in the first box; a phone would cover half of the window with its keyboard, so there it is off.
 */
export default function Sheet({ title, lead, children, onClose, wide, focus = !isPhone(), role }) {
  const ref = useRef(null);
  useEffect(() => { const d = ref.current; if (!d.open) d.showModal(); /* showModal focuses the close button, and React's autoFocus came too early */ if (focus) d.querySelector('.modal-body :is(input:not([type=radio], [type=checkbox], [type=file]), select)')?.focus(); }, []); // eslint-disable-line
  // A browser may close a window at the second Escape without asking us: then it is opened again, so that `onClose` decides.
  // Closing the choice of a picture also says "cancel", and so does a window that was opened from this one.
  const mine = (fn) => (e) => { if (e.target === ref.current) fn(e); };
  return (
    <dialog ref={ref} role={role} className={`modal${wide ? ' wide' : ''}`} aria-label={title} onCancel={mine((e) => { e.preventDefault(); onClose(); })} onClose={mine(() => { ref.current.showModal(); onClose(); })} onMouseDown={mine(onClose)}>
      <header><div><h2>{title}</h2>{lead && <p>{lead}</p>}</div><button type="button" className="ghost close" aria-label="Close" onClick={onClose}>✕</button></header>
      <div className="modal-body">{children}</div>
    </dialog>
  );
}
