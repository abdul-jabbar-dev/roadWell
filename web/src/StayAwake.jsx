// No browser gives a web page the location while the screen is off. So on a ride the screen is not allowed to go off,
// and the driver can make it black instead: it looks off and cannot be pressed by a pocket, and the ride goes on.
// If it goes off anyway, a notification says so, and the page is on its black screen by itself as soon as it is seen again.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { numberIn } from './guestWords.js';
import { noticeState, askNotice, showNotice, clearNotice, openedByNotice } from './rideNotice.js';

const AGAIN_MS = 5000, HOLD_MS = 1000, MOVE_MS = 60_000;
const AWAY_MS = 5000; // shorter than this, nothing was missed
const ERRAND_MS = 3000; // away this soon after pressing a link or a photo: the driver calls, looks at a map or takes a picture

const fill = () => { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.catch(() => {}); };

/** Is there while the phone sends its position. `title`: how the ride is, `good`: whether that is fine. `onBack()`: the page was away and must look for the position again. `onDark(bool)`: the black screen covers the page, or not any more. */
export default function StayAwake({ t, lang, title, good, onBack, onDark }) {
  const [held, setHeld] = useState(true); // the phone promised to keep the screen on
  const [missed, setMissed] = useState(0); // ms the page was away, the last time
  const [dark, setDark] = useState(false);
  const [notice, setNotice] = useState(noticeState);
  useEffect(() => { onDark(dark); return () => onDark(false); }, [dark]); // eslint-disable-line
  const back = useRef(onBack), words = useRef(t);
  useEffect(() => { back.current = onBack; words.current = t; });

  useEffect(() => {
    let worker = null;
    navigator.serviceWorker?.ready.then((r) => { worker = r; clearNotice(r); });
    const pressed = (e) => { if (e.data?.ride === 'dark') setDark(true); };
    navigator.serviceWorker?.addEventListener('message', pressed);
    if (openedByNotice()) setDark(true);
    let errand = 0;
    const goes = (e) => { if (e.target.closest?.('a[href], input[type=file], label:has(input[type=file])')) errand = Date.now(); };
    document.addEventListener('click', goes, true);
    let lock = null, asking = false, over = false, away = document.visibilityState === 'visible' ? null : Date.now();
    const hold = async () => {
      if (over || asking || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      asking = true;
      try {
        const got = await navigator.wakeLock.request('screen');
        if (over) got.release().catch(() => {}); else { lock = got; setHeld(true); }
      } catch { if (!over && document.visibilityState === 'visible') setHeld(false); } // battery saver, or an old browser
      asking = false;
    };
    const seen = () => {
      if (document.visibilityState !== 'visible') {
        if (away == null && Date.now() - errand > ERRAND_MS) { errand = 0; showNotice(worker, words.current.noticeTitle, words.current.noticeText); }
        away ??= Date.now();
        return;
      }
      const ms = away == null ? 0 : Date.now() - away;
      away = null;
      clearNotice(worker);
      hold();
      if (!errand) setDark(true);
      errand = 0;
      if (ms >= AWAY_MS) { setMissed(ms); back.current(); }
    };
    hold();
    const again = setInterval(hold, AGAIN_MS); // the phone may take it back at any time
    document.addEventListener('visibilitychange', seen);
    return () => { over = true; clearInterval(again); document.removeEventListener('visibilitychange', seen); document.removeEventListener('click', goes, true); navigator.serviceWorker?.removeEventListener('message', pressed); clearNotice(worker); lock?.release().catch(() => {}); };
  }, []);

  const open = () => { setDark(false); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); };
  const close = () => { setMissed(0); setDark(true); fill(); };
  useEffect(() => () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }, []);

  return (
    <>
      {missed > 0 && <p className="go-error" role="alert">{t.wasOff} ({missed < 60_000 ? `${numberIn(lang, Math.round(missed / 1000))} ${t.seconds}` : `${numberIn(lang, Math.round(missed / 60_000))} ${t.minutes}`})</p>}
      {!held && <p className="go-error" role="alert">{t.mayGoOff}</p>}
      {notice === 'default' && <button className="dr-no" onClick={() => askNotice().then(() => setNotice(noticeState()))}>🔔 {t.allowNotice}</button>}
      <button className="go-button plain" onClick={close}>🌙 {t.dark}</button>
      <p className="go-hint">{t.screen}</p>
      {dark && createPortal(<Dark t={t} title={title} good={good} onOpen={open} />, document.body)}
    </>
  );
}

/** Pressed and held it opens. A short touch does nothing. */
function Dark({ t, title, good, onOpen }) {
  const [holding, setHolding] = useState(false);
  const [at, setAt] = useState(0); // the words move, so that they do not burn into the screen
  const clock = useRef();
  useEffect(() => {
    const move = setInterval(() => setAt((n) => n + 1), MOVE_MS);
    return () => { clearInterval(move); clearTimeout(clock.current); };
  }, []);
  const press = () => { clearTimeout(clock.current); setHolding(true); clock.current = setTimeout(onOpen, HOLD_MS); };
  const leave = () => { clearTimeout(clock.current); setHolding(false); };
  const lift = () => { leave(); fill(); }; // opened by the notification it could not fill the screen: that takes a touch
  return (
    <button className={`dark-screen${holding ? ' holding' : ''}`} autoFocus onPointerDown={press} onPointerUp={lift} onPointerCancel={leave} onPointerLeave={leave}
      onKeyDown={(e) => { if (e.key === 'Enter' && !e.repeat) onOpen(); }} onContextMenu={(e) => e.preventDefault()}>
      <span style={{ transform: `translateY(${((at % 5) - 2) * 12}vh)` }}><strong className={good ? '' : 'bad'}>{title}</strong>{t.hold}</span>
    </button>
  );
}
