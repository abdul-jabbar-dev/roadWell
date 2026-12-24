import { useState } from 'react';
import Sheet from './Sheet.jsx';
import { Foot } from './Form.jsx';

/** A question before something that cannot be undone. `title`: the question. `message`: what happens then. `confirmText`: the same verb as in the question. */
export default function ConfirmModal({ open, title, message, confirmText = 'Delete', cancelText = 'Go back', danger = true, onConfirm, onCancel, children }) {
  const [busy, setBusy] = useState(false);
  if (!open) return null;
  const go = async () => { setBusy(true); try { await onConfirm(); } finally { setBusy(false); } };
  return (
    <Sheet title={title} role="alertdialog" focus={false} onClose={() => !busy && onCancel()}>
      {message && <p>{message}</p>}
      {children}
      <Foot><button type="button" className="ghost" disabled={busy} onClick={onCancel}>{cancelText}</button><button type="button" className={danger ? 'danger' : ''} disabled={busy} onClick={go}>{busy ? 'Please wait…' : confirmText}</button></Foot>
    </Sheet>
  );
}
