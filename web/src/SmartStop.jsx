import { useEffect, useRef, useState } from 'react';
import { api, fmtEta, fmtTime, BUS_STATUS, REPORTS } from './api.js';
import { advice } from './advice.js';

const WALKS = [0, 2, 5, 10, 15, 20];
const saved = (key, fallback) => Number(localStorage.getItem(key) ?? fallback);
let audio; // made on a tap: browsers allow no sound otherwise

function beep() {
  if (!audio) return;
  const tone = audio.createOscillator(), volume = audio.createGain();
  tone.frequency.value = 880;
  volume.gain.value = 0.15;
  tone.connect(volume).connect(audio.destination);
  tone.start();
  tone.stop(audio.currentTime + 0.35);
}

/** The rider's own stop: the next bus, when to set off, an alert, and "I am waiting". */
export default function SmartStop({ stop, buses, trips, waiting, walkMin, onUnset }) {
  const [chosenWalk, setWalk] = useState(() => saved('routewell.walk', 5));
  const walk = walkMin ?? chosenWalk; // from where the rider is, when that is known
  const [alerts, setAlerts] = useState(() => saved('routewell.alert', 0) === 1);
  const [mine, setMine] = useState(null); // the stop I said I am waiting at
  const [error, setError] = useState('');

  useEffect(() => { api('/waiting').then((w) => setMine(w.stopId)).catch(() => {}); }, [waiting]);

  // Full or broken buses still come first in the list, but the advice is for one that can take you.
  const coming = buses.filter((b) => b.eta?.seconds != null);
  const bus = coming.find((b) => b.status !== 'full') ?? coming[0];
  const after = coming.find((b) => b !== bus);
  const planned = trips
    .flatMap((t) => t.stops.filter((s) => s.id === stop.id && s.at > Date.now()).map((s) => ({ at: s.at, route: t.routeName })))
    .sort((a, b) => a.at - b.at)[0];
  const tooFar = walkMin > 20; // nobody runs for a bus that far away
  const say = !bus ? null : tooFar ? { tone: 'wait', text: 'This stop is a long walk. See when the bus passes the road near you, below.', go: false } : advice(bus.eta.seconds, walk);

  // Once for each trip.
  const told = useRef(null);
  const key = say?.go ? `${bus.busId}-${bus.trip?.id}-${stop.id}` : null;
  useEffect(() => {
    if (!alerts || !key || told.current === key) return;
    told.current = key;
    const text = `${bus.name} reaches ${stop.name} in ${fmtEta(bus.eta.seconds)}`;
    navigator.vibrate?.([300, 150, 300]);
    beep();
    if (window.Notification?.permission === 'granted') try { new Notification(say.text, { body: text, tag: key }); } catch { /* phones allow it only from a service worker */ }
  }, [alerts, key]); // eslint-disable-line

  function toggleAlerts() {
    const on = !alerts;
    if (on) {
      audio ??= window.AudioContext && new AudioContext();
      audio?.resume();
      beep();
      window.Notification?.requestPermission?.();
    }
    setAlerts(on);
    localStorage.setItem('routewell.alert', on ? 1 : 0);
  }
  const chooseWalk = (e) => { setWalk(Number(e.target.value)); localStorage.setItem('routewell.walk', e.target.value); };

  async function toggleWaiting() {
    setError('');
    try {
      const stopId = mine === stop.id ? null : stop.id;
      await api('/waiting', { method: 'POST', body: { stopId } });
      setMine(stopId);
    } catch (e) { setError(e.message); }
  }

  // For somebody at home or at the other end: when the bus gets there, by the phone's own ways of sharing.
  function share() {
    const text = `${bus.name} reaches ${stop.name} at about ${fmtTime(Date.now() + bus.eta.seconds * 1000)}.`;
    if (navigator.share) navigator.share({ text }).catch(() => {});
    else window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  }

  const count = waiting[stop.id] ?? 0;
  return (
    <section className="smart" aria-label="My stop">
      <div className="smart-head"><strong>📍 {stop.name}</strong>{onUnset ? <button className="ghost small" onClick={onUnset} aria-label="Forget my stop">✕</button> : <span className="muted small">nearest to you</span>}</div>
      {bus ? (
        <>
          <div className="smart-eta">
            <b>{fmtEta(bus.eta.seconds)}</b>
            <span>{bus.name}{bus.eta.meters != null && ` · ${bus.eta.meters < 1000 ? `${bus.eta.meters} m` : `${(bus.eta.meters / 1000).toFixed(1)} km`} away`}</span>
          </div>
          <div className={`smart-say ${say.tone}`} role="status">{say.text}</div>
          {bus.report && <div className="report-note">{REPORTS[bus.report.kind]}: it may take longer</div>}
          {bus.status && <div className={`pill ${BUS_STATUS[bus.status][0]}`}>{BUS_STATUS[bus.status][1]}</div>}
          {after && <div className="muted small">After that: {after.name} in {fmtEta(after.eta.seconds)}</div>}
          <button className="ghost small" onClick={share}>📤 Share arrival time</button>
        </>
      ) : (
        <p className="muted">{planned ? <>No bus on the way yet. Next planned: <strong>{fmtTime(planned.at)}</strong> ({planned.route})</> : 'No bus on the way to this stop today.'}</p>
      )}
      <div className="smart-row">
        {walkMin != null ? <span className="muted small">🚶 {walkMin ? `${walkMin} min walk from you` : 'You are at the stop'}</span> : (
          <label>I need
            <select value={walk} onChange={chooseWalk}>{WALKS.map((m) => <option key={m} value={m}>{m ? `${m} min to get there` : 'no time, I am there'}</option>)}</select>
          </label>
        )}
        <button className={alerts ? '' : 'ghost'} aria-pressed={alerts} onClick={toggleAlerts}>{alerts ? '🔔 Alert on' : '🔕 Alert me'}</button>
      </div>
      <button className={`big ${mine === stop.id ? 'ghost' : ''}`} onClick={toggleWaiting}>{mine === stop.id ? '✓ Counted as waiting · tap to cancel' : '🙋 I am waiting here'}</button>
      {count > 0 && <div className="muted small">{count} waiting at this stop</div>}
      {alerts && <div className="muted small">The alert works while this page is open.</div>}
      {error && <div className="error">{error}</div>}
    </section>
  );
}
