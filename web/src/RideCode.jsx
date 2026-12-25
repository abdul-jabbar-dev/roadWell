// The code of a running trip, for the driver and the office to hand out.
import { useState } from 'react';
import { api } from './api.js';
import Modal from './Modal.jsx';
import { RIDE_WORDS } from './rideWords.js';

/** `canSwitch`: the office may switch the code off and on. */
export default function RideCode({ tripId, canSwitch, lang = 'en', className = 'ghost small' }) {
  const t = RIDE_WORDS[lang] ?? RIDE_WORDS.en, [shown, setShown] = useState(null), [err, setErr] = useState('');
  const ask = async (on) => {
    setErr('');
    try { setShown(await api(`/trips/${tripId}/code`, on === undefined ? {} : { method: 'PUT', body: { on } })); } catch (e) { setErr(e.message); }
  };
  return (
    <>
      <button type="button" className={className} onClick={() => ask()}>{t.button}</button>
      {(shown || err) && <Modal title={t.button} onClose={() => { setShown(null); setErr(''); }}>
        {err && <div className="error" role="alert">{err}</div>}
        {shown && (shown.off ? <p>{t.off}</p> : <><strong className="ride-code">{shown.code}</strong><p className="muted">{t.say}</p></>)}
        {shown && canSwitch && <button type="button" className="ghost" onClick={() => ask(!!shown.off)}>{shown.off ? t.switchOn : t.switchOff}</button>}
      </Modal>}
    </>
  );
}
