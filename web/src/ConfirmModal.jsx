import { useEffect, useState } from 'react';

/** Reusable confirmation modal for delete / destructive actions. */
export default function ConfirmModal({ open, title = 'Confirm delete', message, confirmText = 'Delete', danger = true, onConfirm, onCancel, children }) {
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) { setBusy(false); return; }
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  async function go() {
    setBusy(true);
    try { await onConfirm(); } finally { setBusy(false); }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => !busy && onCancel()}>
      <div className="modal-card card" onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        <p className="muted">{message}</p>
        {children}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="ghost" disabled={busy} onClick={onCancel}>Cancel</button>
          <button type="button" className={danger ? 'danger' : ''} disabled={busy} onClick={go}>
            {busy ? 'Please wait…' : confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}
