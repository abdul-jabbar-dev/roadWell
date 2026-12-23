// The driver calls for help. Two presses, so that a pocket or a bump on the road does not call the office.
import { useEffect, useRef, useState } from 'react';

const ARMED_MS = 4000, AGAIN_MS = 5000, SHOWN_MS = 60_000;

/** `tile`: one of a row of small buttons (in a grid), and what happens is told on a line under the row. `send()` tells the office. Without internet it is tried again until it gets there, and the driver is told to call. */
export default function Sos({ t, send, tile }) {
  const [state, setState] = useState('idle'); // idle, armed, sending, waiting, sent, failed
  const call = useRef(send);
  call.current = send;

  async function go() {
    setState('sending');
    try { await call.current(); setState('sent'); } catch (e) { setState(e.status && e.status < 500 && e.status !== 429 ? 'failed' : 'waiting'); }
  }
  useEffect(() => {
    const [next, after] = state === 'armed' ? [() => setState('idle'), ARMED_MS] : state === 'waiting' ? [go, AGAIN_MS] : state === 'sent' || state === 'failed' ? [() => setState('idle'), SHOWN_MS] : [];
    if (!next) return undefined;
    const clock = setTimeout(next, after);
    return () => clearTimeout(clock);
  }, [state]); // eslint-disable-line

  const words = { idle: t.sos, armed: t.sosSure, sending: t.finding, waiting: t.sosWaiting, sent: t.sosSent, failed: t.failed }[state];
  const button = { disabled: state === 'sending' || state === 'waiting' || state === 'sent', onClick: () => (state === 'armed' ? go() : setState('armed')) };
  if (tile) return (
    <>
      <button className={`go-tell sos-tile ${state}`} {...button}>{t.sosShort}</button>
      <p className={`sos-note ${state}`} role="status">{state !== 'idle' && words}</p>
    </>
  );
  return <button className={`sos ${state}`} {...button}><span aria-hidden="true">🆘</span><span role="status">{words}</span></button>;
}
