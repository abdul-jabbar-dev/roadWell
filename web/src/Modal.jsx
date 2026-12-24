import { useMemo, useRef, useState } from 'react';
import Sheet from './Sheet.jsx';
import ConfirmModal from './ConfirmModal.jsx';
import { WindowContext } from './Form.jsx';

/** A window over the page. A press beside it closes it, but what somebody wrote in its form is not lost without asking. The rest: see Sheet. */
export default function Modal({ onClose, children, ...rest }) {
  const changed = useRef(false), close = useRef(onClose);
  close.current = onClose;
  const [ask, setAsk] = useState(false);
  const here = useMemo(() => ({ changed, leave: () => (changed.current ? setAsk(true) : close.current()) }), []);
  return (
    <WindowContext.Provider value={here}>
      <Sheet {...rest} onClose={here.leave}>{children}</Sheet>
      <ConfirmModal open={ask} title="Leave without saving?" message="What you wrote here will be lost." confirmText="Leave" cancelText="Keep writing" onCancel={() => setAsk(false)} onConfirm={() => close.current()} />
    </WindowContext.Provider>
  );
}
