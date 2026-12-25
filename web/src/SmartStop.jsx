import { useEffect, useState } from 'react';
import { api, fmtEta, fmtTime, BUS_STATUS, REPORTS } from './api.js';
import { advice } from './advice.js';
import { timeAt } from './line.js';
import { clearPush, myEndpoint, pushState, turnOn } from './push.js';

const WALKS = [0, 2, 5, 10, 15, 20];
const saved = (key, fallback) => Number(localStorage.getItem(key) ?? fallback);
const ALERT = 'routewell.alert'; // '1': only while this page is open; 'push': also when it is closed; '0': off
/** Tells the server which stop to watch, only when that is news for it. */
async function watchStop(stop, walk, direction) {
  const endpoint = myEndpoint(), key = 'routewell.watched', say = JSON.stringify([endpoint, stop, walk, direction]), had = JSON.parse(localStorage.getItem(key) ?? 'null');
  if (!endpoint || (had?.say === say && Date.now() - had.at < 86_400_000)) return;
  await api('/push/stop', { method: 'PUT', body: { endpoint, stop_id: stop, walk, direction } });
  localStorage.setItem(key, JSON.stringify({ say, at: Date.now() }));
}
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

/** The rider's own stop: the next bus, when to set off, an alert, and "I am waiting". `trip`: a running one that comes here. `beside`: the point of the road where the rider stands. */
export default function SmartStop({ stop, buses, trips, waiting, wait, trip, beside, walkMin, onUnset }) {
  const [chosenWalk, setWalk] = useState(() => saved('routewell.walk', 5));
  const walk = walkMin ?? chosenWalk; // from where the rider is, when that is known
  const [alerts, setAlerts] = useState(() => { const a = localStorage.getItem(ALERT) ?? '0'; return a === 'push' && pushState() !== 'on' ? '0' : a; });
  const [way, setWay] = useState(() => localStorage.getItem('routewell.alertWay') || null); // to the base or from it, as it was when the alert was switched on
  const [error, setError] = useState('');

  // Full or broken buses still come first in the list, but the advice is for one that can take you.
  const coming = buses.filter((b) => b.eta?.seconds != null);
  const bus = coming.find((b) => b.status !== 'full') ?? coming[0];
  const after = coming.find((b) => b !== bus);
  // One that is on its way here, but whose phone has no internet or whose driver has stopped for a while: it may still come.
  const silent = !bus && buses.find((b) => b.trip && !b.online && !b.waiting && b.status !== 'broken' && b.etas?.some((e) => e.stopId === stop.id));
  const planned = trips
    .flatMap((t) => t.stops.filter((s) => s.id === stop.id && s.at > Date.now() && !((t.active && buses.find((b) => b.trip?.id === t.id)) || t).passed?.includes(s.id)).map((s) => ({ at: s.at, route: t.routeName, direction: t.direction })))
    .sort((a, b) => a.at - b.at)[0];
  const tooFar = walkMin > 20; // nobody runs for a bus that far away
  const say = !bus ? null : tooFar ? { tone: 'wait', text: 'This stop is a long walk. See when the bus passes the road near you, below.', go: false } : advice(bus.eta.seconds, walk);

  // Once for each trip, also when the page is opened again.
  const key = say?.go ? `${bus.trip?.id}-${stop.id}` : null;
  useEffect(() => {
    if (alerts === '0' || !key || localStorage.getItem('routewell.told') === key) return;
    localStorage.setItem('routewell.told', key);
    if (document.visibilityState !== 'visible' && alerts === 'push') return; // the notification says it
    const text = `${bus.name} reaches ${stop.name} in ${fmtEta(bus.eta.seconds)}`;
    navigator.vibrate?.([300, 150, 300]);
    beep();
    if (alerts === '1' && window.Notification?.permission === 'granted') try { new Notification(say.text, { body: text, tag: 'stop' }); } catch { /* phones allow it only from a service worker */ }
  }, [alerts, key]); // eslint-disable-line

  // The server counts in steps of five minutes, so that a few metres more or less are no reason to ask it again.
  const steps = Math.ceil(walk / 5) * 5;
  useEffect(() => { if (alerts === 'push') watchStop(stop.id, steps, way).catch(() => {}); }, [alerts, stop.id, steps, way]);
  const [busy, setBusy] = useState(false);
  async function toggleAlerts() {
    const off = alerts !== '0', set = (a) => { setAlerts(a); localStorage.setItem(ALERT, a); };
    setError('');
    if (off) {
      set('0');
      clearPush('stop');
      if (alerts === 'push') watchStop(null, 0, null).catch(() => {});
      return;
    }
    audio ??= window.AudioContext && new AudioContext();
    audio?.resume();
    beep();
    setBusy(true);
    const to = bus?.trip?.direction ?? planned?.direction ?? null;
    setWay(to);
    localStorage.setItem('routewell.alertWay', to ?? '');
    try {
      if ((await turnOn()) === 'on') { await watchStop(stop.id, steps, to); set('push'); } else set('1');
    } catch { set('1'); } // then at least while the page is open
    setBusy(false);
  }
  const chooseWalk = (e) => { setWalk(Number(e.target.value)); localStorage.setItem('routewell.walk', e.target.value); };

  // For somebody at home or at the other end: when the bus gets there, by the phone's own ways of sharing.
  function share() {
    const text = `${bus.name} reaches ${stop.name} at about ${fmtTime(timeAt(bus, bus.eta))}.`;
    if (navigator.share) navigator.share({ text }).catch(() => {});
    else window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  }

  const count = waiting[stop.id] ?? 0;
  return (
    <section className="smart" aria-label="My stop">
      <div className="smart-head"><strong>📍 {stop.name}</strong>{onUnset ? <button className="ghost small" onClick={onUnset} aria-label="Forget my stop">✕</button> : <span className="muted small">near you</span>}</div>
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
      ) : silent ? (
        <p role="status"><strong>{silent.name}</strong> {silent.paused ? 'is on its way, but stands still for a while.' : <>is on its way, but has no signal now. Last seen at <strong>{fmtTime(silent.seenAt)}</strong>.</>}</p>
      ) : (
        <p className="muted">{planned ? <>No bus on the way yet. Next planned: <strong>{fmtTime(planned.at)}</strong> ({planned.route})</> : 'No bus on the way to this stop today.'}</p>
      )}
      <div className="smart-row">
        {walkMin != null ? <span className="muted small">🚶 {walkMin ? `${walkMin} min walk from you` : 'You are at the stop'}</span> : (
          <label>I need
            <select value={walk} onChange={chooseWalk}>{WALKS.map((m) => <option key={m} value={m}>{m ? `${m} min to get there` : 'no time, I am there'}</option>)}</select>
          </label>
        )}
        <button className={alerts !== '0' ? '' : 'ghost'} aria-pressed={alerts !== '0'} disabled={busy} onClick={toggleAlerts}>{alerts !== '0' ? '🔔 Alert on' : '🔕 Alert me'}</button>
      </div>
      {wait.waits ? <button className="big ghost" disabled={wait.busy} onClick={() => wait.go(null)}>✓ You are waiting{wait.mine.spot ? ' on the road' : ''} · tap to cancel</button> : <>
        {beside && <button className="big" disabled={wait.busy} onClick={() => wait.go(beside)}>🙋 I am waiting {beside.name ? `at ${beside.name}` : 'here, on the road'}</button>}
        {trip ? <button className={`big ${beside ? 'ghost' : ''}`} disabled={wait.busy} onClick={() => wait.go(trip)}>🙋 I am waiting at {stop.name}</button>
          : !beside && <p className="muted small">You can say that you are waiting when a trip comes to this stop.</p>}
        {(trip || beside) && <div className="muted small">Or tap the road on the map, between two stops.</div>}
      </>}
      {wait.error && <div className="error">{wait.error}</div>}
      {count > 0 && <div className="muted small">{count} waiting at this stop</div>}
      {alerts === 'push' && <div className="muted small">One notification when it is time to leave for a bus {way === 'outgoing' ? 'from the base' : way ? 'to the base' : 'to your stop'}. You can close this page.</div>}
      {alerts === '1' && <div className="muted small">The alert works while this page is open.{pushState() === 'install' && ' For more, press Share and “Add to Home Screen”, and open the app from there.'}{pushState() === 'denied' && ' For more, allow notifications in the settings of your phone.'}</div>}
      {error && <div className="error">{error}</div>}
    </section>
  );
}
