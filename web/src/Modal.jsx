import { useEffect, useRef } from 'react';

/** A dialog. The browser keeps the keyboard inside it and closes it with Escape. `focus`: false where the keyboard of a phone would only be in the way. */
export default function Modal({ title, children, onClose, wide, focus = true }) {
  const ref = useRef(null);
  useEffect(() => { const d = ref.current; if (!d.open) d.showModal(); /* showModal focuses the close button, and React's autoFocus came too early */ if (focus) d.querySelector('input:not([type=radio], [type=checkbox])')?.focus(); }, []); // eslint-disable-line
  return (
    <dialog ref={ref} className={`modal${wide ? ' wide' : ''}`} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onMouseDown={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="modal-body">
        <header><h2>{title}</h2><button type="button" className="ghost small" aria-label="Close" onClick={onClose}>✕</button></header>
        {children}
      </div>
    </dialog>
  );
}
