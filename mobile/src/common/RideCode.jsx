// The code of a running trip, for the driver and the office to hand out.
import { useState } from 'react';
import { Btn, Hint, Sheet, T, Trouble, useWords } from './ui.jsx';
import { api } from './api.js';
import { troubleOf } from './words.js';

/** `canSwitch`: the office may switch the code off and on. */
export default function RideCode({ tripId, canSwitch }) {
  const t = useWords(), [shown, setShown] = useState(null), [open, setOpen] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const ask = async (on) => {
    setOpen(true); setError(''); setBusy(true);
    try { setShown(await api(`/trips/${tripId}/code`, on === undefined ? {} : { method: 'PUT', body: { on } })); } catch (e) { setError(troubleOf(e)); }
    setBusy(false);
  };
  return (
    <>
      <Btn small kind="plain" icon="key-variant" label={t.rcButton} onPress={() => ask()} />
      {open && <Sheet title={t.rcButton} onClose={() => setOpen(false)}>
        <Trouble text={error} />
        {shown && (shown.off ? <T>{t.rcOff}</T> : <><T size={44} w={800} selectable style={{ textAlign: 'center', letterSpacing: 8 }}>{shown.code}</T><Hint>{t.rcSay}</Hint></>)}
        {shown && canSwitch && <Btn kind="plain" label={shown.off ? t.rcOn : t.rcSwitchOff} busy={busy} onPress={() => ask(!!shown.off)} />}
      </Sheet>}
    </>
  );
}
