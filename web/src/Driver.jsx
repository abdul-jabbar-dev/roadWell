import { useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { api, auth, SERVER, fmtDelay, BUS_STATUS } from './api.js';
import BusMap from './BusMap.jsx';
import NextStops from './NextStops.jsx';
import TripCard from './TripCard.jsx';
import { useLiveBuses } from './useLiveBuses.jsx';
import { useOrg } from './brand.js';
import { isGoodFix, speedBetween, smoothParked, MAX_ERROR_M } from './accuracy.js';
import { HEARTBEAT_MS, shouldResend } from './heartbeat.js';
import { pathOf } from './line.js';
import { OnBoard, MyParcels } from './DriverLoad.jsx';
import Tester from './Tester.jsx';
import { tester, useTester } from './tester.js';

const native = Capacitor.isNativePlatform();
const BackgroundGeolocation = native ? registerPlugin('BackgroundGeolocation') : null;

export default function Driver({ focus }) {
  const [me, setMe] = useState(null);
  const [sharing, setSharing] = useState(false);
  const [status, setStatus] = useState('');
  const [fix, setFix] = useState(null);
  const [sent, setSent] = useState(0);
  const { lines, lineOf, list, connected, socket, version } = useLiveBuses();
  const tt = useTester(), { costs } = useOrg();
  const watch = useRef(null);
  const wake = useRef(null);
  const last = useRef(null); // { fix, at, sentAt }
  const beat = useRef(null);
  const hasTrip = useRef(false);
  const [finished, setFinished] = useState(false);
  const rough = useRef(null); // { since, count } while the GPS only gives rough readings
  const [weak, setWeak] = useState(null); // error radius (m) of the latest rejected reading

  useEffect(() => { api('/me').then(setMe).catch((e) => setStatus(e.message)); }, [version]);
  useEffect(() => () => stop(!hasTrip.current), []); // eslint-disable-line

  // The browser drops the wake lock whenever the tab is hidden, so take it again on return.
  useEffect(() => {
    const relock = async () => {
      if (native || document.visibilityState !== 'visible' || watch.current == null) return;
      try { wake.current = await navigator.wakeLock?.request('screen'); } catch { /* optional */ }
    };
    document.addEventListener('visibilitychange', relock);
    return () => document.removeEventListener('visibilitychange', relock);
  }, []);

  // New position from the GPS.
  function onFix(raw, send) {
    const prev = last.current;
    if (raw.accuracy > MAX_ERROR_M) {
      rough.current = { since: rough.current?.since ?? Date.now(), count: (rough.current?.count ?? 0) + 1 };
      setWeak(raw.accuracy);
      return;
    }
    rough.current = null;
    setWeak(null);
    if (!isGoodFix(raw, prev)) return;
    const speed = raw.speed ?? speedBetween(raw, prev);
    const f = smoothParked({ ...raw, speed }, prev);
    last.current = { fix: f, at: Date.now(), sentAt: Date.now() };
    setFix(f);
    send(f);
  }

  function startHeartbeat(send) {
    clearInterval(beat.current);
    beat.current = setInterval(() => {
      const l = last.current;
      if (!l || Date.now() - l.sentAt < HEARTBEAT_MS - 500 || !shouldResend(Date.now() - l.at)) return;
      // Rough readings for a while: the bus may have moved, so do not keep repeating the old spot.
      const r = rough.current;
      if (r && r.count >= 3 && Date.now() - r.since > 30_000) return;
      l.sentAt = Date.now();
      send({ ...l.fix, speed: 0 }); // no new position means the bus has not moved
    }, HEARTBEAT_MS);
  }

  // Android app: foreground service keeps GPS alive when the screen is off / app is in background.
  // Fixes go over plain HTTPS POST (the socket may be suspended in background).
  async function sendNative(f) {
    try {
      const res = await fetch(`${SERVER}/api/driver/location`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${await auth.token()}` },
        body: JSON.stringify(f),
      });
      if (res.ok) { setSent((n) => n + 1); setStatus(''); }
      else if (res.status !== 429) setStatus((await res.json().catch(() => ({}))).error || `Server error ${res.status}`);
    } catch { setStatus('No internet. Will keep trying.'); }
  }

  async function startNative() {
    startHeartbeat(sendNative);
    watch.current = await BackgroundGeolocation.addWatcher(
      {
        backgroundTitle: 'Routewell trip in progress',
        backgroundMessage: 'Sharing the bus location with riders.',
        requestPermissions: true,
        stale: false,
        distanceFilter: 5,
      },
      (loc, error) => {
        if (error) {
          last.current = null;
          if (error.code === 'NOT_AUTHORIZED') setStatus('Location permission needed. Choose "Allow all the time" in Settings.');
          else setStatus(error.message || 'GPS error');
          return;
        }
        onFix({ lat: loc.latitude, lng: loc.longitude, speed: loc.speed ?? null, heading: loc.bearing ?? null, accuracy: loc.accuracy ?? null, ts: loc.time }, sendNative);
      },
    );
  }

  // volatile: while offline, drop fixes instead of queueing a burst of old ones.
  const sendWeb = (f) => socket.current?.volatile.emit('driver:location', f, (r) => {
    if (r?.ok) { setSent((n) => n + 1); setStatus(''); }
    else if (r?.error && r.error !== 'too fast') setStatus(r.error);
  });

  // Send the current position again as soon as the connection is back.
  useEffect(() => {
    if (connected && !native && last.current) sendWeb(last.current.fix);
  }, [connected]); // eslint-disable-line

  async function startWeb() {
    if (!navigator.geolocation) return setStatus('This device has no GPS support.');
    startHeartbeat(sendWeb);
    try { wake.current = await navigator.wakeLock?.request('screen'); } catch { /* optional */ }
    watch.current = navigator.geolocation.watchPosition(
      (p) => onFix({ lat: p.coords.latitude, lng: p.coords.longitude, speed: p.coords.speed ?? null, heading: p.coords.heading ?? null, accuracy: p.coords.accuracy ?? null, ts: p.timestamp }, sendWeb),
      (err) => {
        // A timeout after a good position only means "nothing new", which is normal when parked.
        if (err.code === 3 && last.current) return;
        last.current = null;
        setStatus(err.code === 1 ? 'Location permission denied. Allow it in browser settings.' : `GPS error: ${err.message}`);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
    );
  }

  // Tester mode: the made-up positions go the same way as real ones. watch.current = 'fake' so that stop() knows we are sharing.
  function startFake() {
    startHeartbeat(sendWeb);
    tester.attach((raw, jump) => { if (jump) last.current = null; onFix(raw, sendWeb); });
    tester.run(true);
    watch.current = 'fake';
  }

  async function start() {
    setStatus('');
    setFinished(false);
    try { await (tt.on && me?.developer ? startFake() : native ? startNative() : startWeb()); setSharing(true); }
    catch (e) { setStatus(e.message || 'Could not start tracking'); }
  }

  // `tell` ends the trip on the server too. Leaving the screen must not end a trip the admin started.
  function stop(tell = true) {
    clearInterval(beat.current);
    last.current = null;
    rough.current = null;
    setWeak(null);
    tester.run(false);
    if (watch.current != null) {
      if (tell) api('/driver/stop', { method: 'POST' }).then(() => api('/me')).then(setMe).catch((e) => setStatus(`Could not end the trip: ${e.message}`));
      if (watch.current === 'fake') { /* nothing to release */ }
      else if (native) BackgroundGeolocation.removeWatcher({ id: watch.current });
      else navigator.geolocation.clearWatch(watch.current);
    }
    watch.current = null;
    wake.current?.release?.();
    setSharing(false);
    setFix(null);
  }

  // Draw our own bus from the phone's GPS while driving: it is newer than the server's echo.
  const myBusId = me?.bus?.id;
  const buses = list.map((b) => (b.busId === myBusId && fix
    ? { ...b, heading: fix.heading ?? b.heading, speed: fix.speed, seenAt: Date.now(), lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy, online: true, waiting: false }
    : b));
  const mine = buses.find((b) => b.busId === myBusId);
  const tripId = mine?.trip?.id ?? null;

  // The server ends a trip on arrival, or the admin does: then stop sharing as well.
  const lastTrip = useRef(null);
  useEffect(() => {
    if (lastTrip.current && !tripId) {
      if (watch.current != null) stop(false);
      setStatus('');
      setFinished(true);
    } else if (tripId) setFinished(false);
    lastTrip.current = tripId;
    hasTrip.current = tripId != null;
  }, [tripId]); // eslint-disable-line

  async function setBusStatus(value) {
    if (value === 'broken' && !confirm('Tell everyone that this bus is broken?')) return;
    try { await api('/driver/status', { method: 'POST', body: { status: value } }); setStatus(''); } catch (e) { setStatus(e.message); }
  }
  async function resumeTrip() {
    try { await api('/driver/resume', { method: 'POST' }); setMe(await api('/me')); await start(); } catch (e) { setStatus(e.message); }
  }
  const endTrip = () => { if (!tripId || confirm('End this trip for everyone?')) stop(); };
  const others = buses.filter((b) => b.busId !== myBusId);
  const tripLine = useMemo(() => pathOf(lineOf(mine)) ?? [], [lineOf(mine)?.key ?? mine?.trip?.id, version]); // eslint-disable-line
  const tripStops = lineOf(mine)?.stops;
  const delay = fmtDelay(mine?.delaySec);

  return (
    <div className="split">
      <aside className="panel">
        <div className={`pill ${connected ? 'ok' : 'bad'}`}>{connected ? 'Live' : 'Reconnecting…'}</div>
        <h2 className="wide-only">Driver</h2>
        {me?.developer && <Tester line={tripLine} stops={tripStops} buses={list} tripId={tripId} onStarted={() => api('/me').then(setMe).catch(() => {})} />}
        {me && !me.bus && !me.developer && <div className="error">No ride is assigned to you. Choose one in the Routewell Driver app, or ask the admin.</div>}
        {me?.bus && <p className="wide-only">Bus: <strong>{me.bus.name}</strong> <span className="muted">({me.bus.plate})</span></p>}
        {tripId && <NextStops bus={mine} />}
        {tripId && <TripCard bus={mine} route={lineOf(mine)} />}
        {tripId && <OnBoard key={tripId} trip={mine.trip} />}
        <MyParcels tripId={tripId} />
        {(sharing || tripId) && mine && (
          <div className="status-pick" role="group" aria-label="Bus status">
            {Object.entries(BUS_STATUS).map(([key, [tone, text]]) => (
              <button key={key} className={`ghost ${mine.status === key ? `pill ${tone}` : ''}`} aria-pressed={mine.status === key} onClick={() => setBusStatus(mine.status === key ? null : key)}>{text}</button>
            ))}
          </div>
        )}
        {costs && me?.bus && <Fuel bus={me.bus} />}
        {!tripId && me?.resume && <button className="big" onClick={resumeTrip}>↻ Go on with {me.resume.routeName}</button>}
        {finished && <div className="summary">✓ Trip finished. Location sharing is off.</div>}
        <button className={sharing ? 'danger big' : 'big'} disabled={!me?.bus} onClick={sharing ? endTrip : start}>
          {sharing ? '■ End trip' : tripId ? '▶ Start this trip' : '▶ Start trip'}
        </button>
        {sharing && (
          <div className="muted">
            <p>{sent ? `● Sharing live location · ${sent} updates sent` : 'Waiting for the first GPS position…'}</p>
            {delay && !tripId && <p><strong>Timetable: {delay}</strong></p>}
            {fix && <p className="small">{fix.lat.toFixed(5)}, {fix.lng.toFixed(5)} · {Math.round((fix.speed ?? 0) * 3.6)} km/h{fix.accuracy != null && ` · ±${Math.round(fix.accuracy)} m`}</p>}
            {weak != null && (weak > 1000
              ? <p className="error"><strong>Your bus is not live yet.</strong> The browser only gives an approximate place (±{Math.round(weak / 1000)} km), so nothing is sent.
                {' '}On a phone: allow <strong>Precise</strong> location for this browser (Android: Settings → Apps → Chrome → Permissions → Location → turn on “Use precise location”), and in the browser’s site settings for this page. A laptop has no GPS: use the Routewell Driver app on a phone.</p>
              : <p className="error"><strong>Your bus is not live yet.</strong> Position is ±{Math.round(weak)} m, need {MAX_ERROR_M} m or better. Turn on GPS and go outside.</p>)}
            {!native && <p className="small">Keep this screen open: browsers stop tracking when the screen turns off. Use the Android app for background tracking.</p>}
          </div>
        )}
        {status && <div className="error">{status}</div>}

        <h3>Other buses</h3>
        {others.length === 0 && <p className="muted">No other buses yet.</p>}
        {others.map((b) => (
          <div key={b.busId} className="bus-row">
            <div><strong>{b.name}</strong> <span className="muted small">{b.plate}</span></div>
            <span className="muted small">{b.waiting ? 'Waiting for driver' : b.online ? `${Math.round((b.speed ?? 0) * 3.6)} km/h` : 'Offline'}</span>
          </div>
        ))}
      </aside>

      <BusMap lines={lines} lineOf={lineOf} buses={buses} focus={focus} mainRoute={mine?.routeId} myBusId={myBusId} autoFollow={sharing ? myBusId : null} labels
        draw={me?.developer && tt.on && tt.mode === 'drawn' ? { on: tt.drawing, points: tt.drawn.points, onAdd: tester.addPoint } : null} />
    </div>
  );
}

/** The driver writes down what went into the tank. */
function Fuel({ bus }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ litres: '', cost: '', odometer: '' });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function submit(e) {
    e.preventDefault(); setBusy(true); setText('');
    try {
      await api('/driver/fuel', { method: 'POST', body: { litres: Number(f.litres), cost: Number(f.cost), odometer: f.odometer ? Number(f.odometer) : null } });
      setText(`✓ ${f.litres} litres written down for ${bus.name}.`); setF({ litres: '', cost: '', odometer: '' }); setOpen(false);
    } catch (e2) { setText(e2.message); }
    setBusy(false);
  }
  return (
    <>
      {!open && <button className="ghost" onClick={() => { setText(''); setOpen(true); }}>Write down fuel</button>}
      {open && <form className="summary builder" onSubmit={submit}><strong>Fuel for {bus.name}</strong>
        <div className="pair"><label>Litres<input type="number" inputMode="decimal" step="0.1" min="0.1" max="2000" value={f.litres} onChange={set('litres')} required /></label><label>Paid (৳)<input type="number" inputMode="numeric" min="0" value={f.cost} onChange={set('cost')} required /></label></div>
        <label>Odometer, km (optional)<input type="number" inputMode="numeric" min="0" value={f.odometer} onChange={set('odometer')} /></label>
        <div className="row end"><button type="button" className="ghost" onClick={() => setOpen(false)}>Cancel</button><button disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div></form>}
      {text && <p className="small" role="status">{text}</p>}
    </>
  );
}
