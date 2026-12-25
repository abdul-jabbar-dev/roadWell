// Follow one ride with its code, without an account: where the vehicle is and its stops, nothing more.
import { lazy, Suspense, useEffect, useState } from 'react';
import { SERVER } from './api.js';
import { RIDE_WORDS } from './rideWords.js';
import { useLang } from './guestWords.js';
import { Mark } from './icons.jsx';

const RideMap = lazy(() => import('./RideMap.jsx'));
const PASS = 'bahonix.ride'; // only for this tab: closing it forgets the ride
const EVERY_MS = 5000;

async function ask(path, options) {
  const res = await fetch(`${SERVER}/api/ride${path}`, { ...options, signal: AbortSignal.timeout?.(20_000) });
  const data = await res.json().catch(() => null);
  if (res.ok && data) return data;
  throw Object.assign(new Error(data?.error ?? ''), { status: res.status, code: data?.code });
}

export default function RideByCode({ onBack }) {
  const [lang, otherLang] = useLang(), t = RIDE_WORDS[lang];
  const [token, setToken] = useState(() => sessionStorage.getItem(PASS)), [code, setCode] = useState(''), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false);
  const [ride, setRide] = useState(null), [line, setLine] = useState(null);
  const leave = () => { sessionStorage.removeItem(PASS); setToken(null); setRide(null); setLine(null); setCode(''); };

  useEffect(() => {
    if (!token) return undefined;
    let timer, stopped = false, drawn = false;
    const look = async () => {
      if (document.visibilityState === 'visible') {
        try {
          const now = await ask(drawn ? '' : '?line=1', { headers: { authorization: `Bearer ${token}` } });
          if (stopped) return;
          if (now.line) { setLine(now.line); drawn = true; }
          setRide(now); setProblem('');
        } catch (e) {
          if (stopped) return;
          if (e.status === 410) { leave(); setProblem(t.over); return; }
          setProblem(t.offline);
        }
      }
      timer = setTimeout(look, EVERY_MS);
    };
    look();
    return () => { stopped = true; clearTimeout(timer); };
  }, [token]); // eslint-disable-line

  const enter = async (e) => {
    e.preventDefault(); setBusy(true); setProblem('');
    try {
      const { token: pass } = await ask('', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) });
      sessionStorage.setItem(PASS, pass); setToken(pass);
    } catch (err) { setProblem(t[err.code] ?? t.offline); }
    setBusy(false);
  };

  if (!token) return (
    <div className="login">
      <form className="card" onSubmit={enter}>
        <div className="login-head"><Mark size={56} /><h2>{t.enter}</h2></div>
        <input className="ride-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="\d{6}" required autoFocus aria-label={t.enter} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
        {problem && <div className="error" role="alert">{problem}</div>}
        <button disabled={busy || code.length !== 6}>{t.see}</button>
        <button type="button" className="link" onClick={onBack}>{t.back}</button>
        <button type="button" className="link" onClick={otherLang}>{lang === 'bn' ? 'English' : 'বাংলা'}</button>
      </form>
    </div>
  );
  if (!ride) return <p className="muted page">{problem || '…'}</p>;
  const at = ride.lat == null ? null : [ride.lat, ride.lng];
  return (
    <div className="ride">
      <header><div><strong>{ride.title ?? ride.vehicle}</strong><span className="muted small">{ride.company} · {ride.vehicle} {ride.plate}</span></div><button className="ghost small" onClick={leave}>{t.leave}</button></header>
      <div className="ride-map"><Suspense fallback={null}><RideMap at={at} line={line} stops={ride.stops} /></Suspense></div>
      {(problem || ride.paused || !at || !ride.online) && <p className="summary" role="status">{problem || (ride.paused ? t.paused : !at ? t.waiting : t.old)}</p>}
      <ol className="ride-stops">{ride.stops.map((s, i) => (
        <li key={i} className={s.passed ? 'passed' : ''}><span>{s.name}</span><strong>{s.passed ? t.passed : s.seconds == null ? '' : t.min(Math.ceil(s.seconds / 60))}</strong></li>
      ))}</ol>
    </div>
  );
}
