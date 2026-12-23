// The page of a driver with an account. It looks at the trip and shows only what that trip needs: riders, parcels, both or neither.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { api, auth, SERVER } from './api.js';
import { useLiveBuses } from './useLiveBuses.jsx';
import { useOrg } from './brand.js';
import { isGoodFix, speedBetween, smoothParked, MAX_ERROR_M } from './accuracy.js';
import { HEARTBEAT_MS, ROUGH_MS, shouldResend } from './heartbeat.js';
import { pathOf } from './line.js';
import DriverPassengers from './DriverPassengers.jsx';
import DriverParcels, { useMyParcels } from './DriverParcels.jsx';
import { useLang, numberIn, distanceIn, clockIn, plainDigits } from './guestWords.js';
import { DRIVER_WORDS, troubleOf, say } from './driverWords.js';
import OfficeMessage from './OfficeMessage.jsx';
import Sos from './Sos.jsx';
import Tester from './Tester.jsx';
import { tester, useTester } from './tester.js';

const BusMap = lazy(() => import('./BusMap.jsx')); // big, and a trip can start without it
const EVERY_MS = 2000;  // one position in this time is enough for a smooth map
const BATCH = 200;      // what the server takes at once
const MOST = 3000;      // positions kept while there is no internet
// The trip this phone drives, and what is not sent yet: a phone that closed the page goes on by itself.
const KEY = 'routewell.drives';
const saved = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } };
const save = (trip, box = []) => { try { if (trip) localStorage.setItem(KEY, JSON.stringify({ trip, box })); else localStorage.removeItem(KEY); } catch { /* full or forbidden: it stays in memory */ } };
const native = Capacitor.isNativePlatform();
const BackgroundGeolocation = native ? registerPlugin('BackgroundGeolocation') : null;

export default function Driver({ focus }) {
  const [me, setMe] = useState(null);
  const [sharing, setSharing] = useState(false);
  const [status, setStatus] = useState('');
  const [fix, setFix] = useState(null);
  const [lang] = useLang(), t = DRIVER_WORDS[lang];
  const [tab, setTab] = useState(null); // people or parcels; until one is chosen, the first that the trip has
  const [onMap, setOnMap] = useState(false); // on a phone the map is a tab of its own
  const [asking, setAsking] = useState(false); // "End the trip?" is on the screen
  const { lines, lineOf, list, connected, socket, version, messages, confirm } = useLiveBuses();
  const tt = useTester(), { costs } = useOrg();
  const watch = useRef(null);
  const wake = useRef(null);
  const last = useRef(null); // { fix, at, sentAt }
  const beat = useRef(null);
  const hasTrip = useRef(false);
  const box = useRef([]); // positions the server has not confirmed yet, and the end of the trip
  const behind = useRef(false); // the connection was gone: what is in the box goes first, in its order
  const sending = useRef(false);
  const tripNow = useRef(null);
  const [ending, setEnding] = useState(false); // ended here, and the server does not know yet
  const [finished, setFinished] = useState(false);
  const rough = useRef(null); // { since, count } while the GPS only gives rough readings
  const noPlace = useRef(false); // the phone does not know where it is, or may not say it
  const [weak, setWeak] = useState(null); // error radius (m) while there is no good position

  useEffect(() => { api('/me').then(setMe).catch((e) => setStatus(troubleOf(e))); }, [version]);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  useEffect(() => { if (focus) setOnMap(true); }, [focus]);
  useEffect(() => {
    const { box: left = [] } = saved();
    if (left.length) { box.current = left; behind.current = true; setEnding(left.some((x) => x.k === 'end')); }
    return () => stop(!hasTrip.current);
  }, []); // eslint-disable-line

  // The browser drops the wake lock whenever the tab is hidden, so take it again on return.
  useEffect(() => {
    const relock = async () => {
      if (native || document.visibilityState !== 'visible' || watch.current == null) return;
      try { wake.current = await navigator.wakeLock?.request('screen'); } catch { /* optional */ }
    };
    document.addEventListener('visibilitychange', relock);
    return () => document.removeEventListener('visibilitychange', relock);
  }, []);

  /** The office is told once, when it begins. The next good position says that it is over. */
  function lost(now) {
    if (now && !noPlace.current) socket.current?.volatile.emit('driver:gps_lost');
    noPlace.current = now;
  }

  // New position from the GPS.
  function onFix(raw, send) {
    const prev = last.current;
    if (raw.accuracy > MAX_ERROR_M) {
      rough.current = { since: rough.current?.since ?? Date.now(), count: (rough.current?.count ?? 0) + 1 };
      if (!prev || Date.now() - rough.current.since > ROUGH_MS) { setWeak(raw.accuracy); lost(true); } // one bad reading is nothing to worry a driver with
      return;
    }
    rough.current = null;
    setWeak(null);
    lost(false);
    if (!isGoodFix(raw, prev)) return;
    const speed = raw.speed ?? speedBetween(raw, prev);
    const f = smoothParked({ ...raw, speed }, prev);
    const now = Date.now(), due = now - (prev?.sentAt ?? 0) >= EVERY_MS - 200;
    last.current = { fix: f, at: now, sentAt: due ? now : prev.sentAt };
    setFix(f);
    if (due) send(f);
  }

  function startHeartbeat(send) {
    clearInterval(beat.current);
    beat.current = setInterval(() => {
      const l = last.current;
      if (!l || Date.now() - l.sentAt < HEARTBEAT_MS - 500 || !shouldResend(Date.now() - l.at)) return;
      // Rough readings for a while: the bus may have moved, so do not keep repeating the old spot.
      const r = rough.current;
      if (noPlace.current || (r && r.count >= 3 && Date.now() - r.since > ROUGH_MS)) return;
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
      if (res.ok) { setStatus(''); }
      else if (res.status !== 429) setStatus((await res.json().catch(() => ({}))).error || `Server error ${res.status}`);
    } catch { setStatus('offline'); }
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
          if (error.code === 'NOT_AUTHORIZED') setStatus('denied');
          else setStatus(error.message || 'GPS error');
          return;
        }
        onFix({ lat: loc.latitude, lng: loc.longitude, speed: loc.speed ?? null, heading: loc.bearing ?? null, accuracy: loc.accuracy ?? null, ts: loc.time }, sendNative);
      },
    );
  }

  // volatile: while offline, drop fixes instead of queueing a burst of old ones.
  function sendWeb(f) {
    const { lat, lng, speed, heading, accuracy } = f, item = { k: 'fix', trip: tripNow.current, ts: Date.now(), lat, lng, speed, heading, accuracy };
    if (item.trip) box.current.push(item);
    if (box.current.length > MOST) box.current = box.current.filter((x, i) => x.k !== 'fix' || i % 2); // a rougher line is better than a missing part
    if (behind.current) { save(tripNow.current, box.current); return void catchUp(); }
    socket.current?.volatile.emit('driver:location', { ...f, ts: item.ts }, (r) => {
      if (!behind.current) box.current = box.current.filter((x) => x.ts > item.ts || x.k !== 'fix');
      if (r?.ok) { setStatus(''); }
      else if (r?.error && r.error !== 'too fast') setStatus(r.error);
    });
  }

  /** After a time without internet: what was driven meanwhile, so that the stops and their times are right. */
  async function catchUp() {
    if (sending.current || !socket.current?.connected) return;
    sending.current = true;
    try {
      while (box.current.length) {
        const batch = box.current.slice(0, BATCH), gone = new Set(batch);
        await api('/driver/sync', { method: 'POST', body: { sentAt: Date.now(), items: batch } });
        box.current = box.current.filter((x) => !gone.has(x));
        if (batch.some((x) => x.k === 'end')) { setEnding(false); setMe(await api('/me')); }
      }
      behind.current = false;
      save(watch.current != null && tripNow.current);
    } catch { /* the next position, or the clock below, tries again */ }
    sending.current = false;
  }
  useEffect(() => {
    if (!ending) return undefined;
    const again = setInterval(catchUp, 5000);
    return () => clearInterval(again);
  }, [ending]); // eslint-disable-line

  /** Ends the trip on the server, now or as soon as there is internet. */
  async function finish() {
    save(null);
    setEnding(!!tripNow.current);
    if (!behind.current) {
      try { await api('/driver/stop', { method: 'POST' }); setMe(await api('/me')); return; }
      catch (e) { if (!(e instanceof TypeError) || !tripNow.current) { setEnding(false); return setStatus(troubleOf(e)); } }
    }
    box.current.push({ k: 'end', trip: tripNow.current, ts: Date.now() });
    behind.current = true;
    save(tripNow.current, box.current);
    catchUp();
  }

  // Send the current position again as soon as the connection is back.
  useEffect(() => {
    if (native) return;
    if (!connected) { behind.current = box.current.length > 0 || watch.current != null; return; }
    if (behind.current) catchUp();
    if (noPlace.current) socket.current?.emit('driver:gps_lost'); else if (last.current && !behind.current) sendWeb(last.current.fix);
  }, [connected]); // eslint-disable-line

  async function startWeb() {
    if (!navigator.geolocation) return setStatus('failed');
    startHeartbeat(sendWeb);
    try { wake.current = await navigator.wakeLock?.request('screen'); } catch { /* optional */ }
    watch.current = navigator.geolocation.watchPosition(
      (p) => onFix({ lat: p.coords.latitude, lng: p.coords.longitude, speed: p.coords.speed ?? null, heading: p.coords.heading ?? null, accuracy: p.coords.accuracy ?? null, ts: p.timestamp }, sendWeb),
      (err) => {
        // A timeout after a good position only means "nothing new", which is normal when parked.
        if (err.code === 3 && last.current) return;
        if (err.code === 1) { stop(false); setStatus('denied'); lost(true); return; }
        if (!last.current || Date.now() - last.current.at > 60_000) { last.current = null; setWeak(MAX_ERROR_M); lost(true); }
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
    save(tripNow.current, box.current);
    try { setSharing(true); await (tt.on && me?.developer ? startFake() : native ? startNative() : startWeb()); }
    catch (e) { setSharing(false); setStatus(troubleOf(e)); }
  }

  // `tell` ends the trip on the server too. Leaving the screen must not end a trip the admin started.
  function stop(tell = true) {
    clearInterval(beat.current);
    last.current = null;
    rough.current = null;
    noPlace.current = false;
    setWeak(null);
    tester.run(false);
    if (watch.current != null) {
      if (tell) finish();
      if (watch.current === 'fake') { /* nothing to release */ }
      else if (native) BackgroundGeolocation.removeWatcher({ id: watch.current });
      else navigator.geolocation.clearWatch(watch.current);
    }
    watch.current = null;
    wake.current?.release?.();
    setSharing(false);
    setAsking(false);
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
  tripNow.current = tripId;
  useEffect(() => {
    if (lastTrip.current && !tripId) {
      box.current = [];
      setEnding(false);
      save(null);
      if (watch.current != null) stop(false);
      setStatus('');
      setFinished(true);
    } else if (tripId) {
      setFinished(false);
      if (!native && watch.current == null && !tt.on && saved().trip === tripId && !box.current.some((x) => x.k === 'end')) start();
    }
    lastTrip.current = tripId;
    hasTrip.current = tripId != null;
  }, [tripId]); // eslint-disable-line

  const attempt = async (fn) => { setStatus(''); try { await fn(); } catch (e) { setStatus(troubleOf(e)); } };
  const setBusStatus = (value) => attempt(() => api('/driver/status', { method: 'POST', body: { status: value } }));
  const report = (kind) => attempt(() => api('/driver/report', { method: 'POST', body: { kind: mine.report?.kind === kind ? null : kind } }));
  const resumeTrip = () => attempt(async () => { await api('/driver/resume', { method: 'POST' }); setMe(await api('/me')); await start(); });

  const line = lineOf(mine), trip = mine?.trip, type = trip?.type ?? 'passenger';
  const tripLine = useMemo(() => pathOf(lineOf(mine)) ?? [], [lineOf(mine)?.key ?? mine?.trip?.id, version]); // eslint-disable-line
  const stops = (trip && line?.stops) || [], next = mine?.waiting ? null : mine?.etas?.[0], end = mine?.waiting ? null : mine?.etas?.at(-1);
  const parcels = useMyParcels(tripId, stops), toGive = parcels.left.length;
  // Parcels stay on the page as long as the driver has any, or their money, whatever they drive now.
  const tabs = [
    trip && ['passenger', 'mixed'].includes(type) && ['people', '🧍', trip.seats ? trip.seats.aboard : null],
    ((trip && ['parcel', 'mixed'].includes(type)) || toGive + parcels.failed.length > 0 || parcels.cash > 0) && ['parcels', '📦', toGive],
  ].filter(Boolean);
  const shown = tabs.some(([k]) => k === tab) ? tab : tabs[0]?.[0];
  const n = (x) => numberIn(lang, x);
  const state = ending ? 'sending' : !sharing ? (trip ? 'ready' : finished ? 'over' : connected ? 'noTrip' : navigator.onLine ? 'finding' : 'noNet') : !connected ? 'noNet' : weak != null ? 'noGps' : fix ? 'live' : 'finding';
  const title = state === 'sending' ? t.over : t[state];
  const more = state === 'sending' ? t.sending : state === 'noGps' && weak > 1000 ? t.precise : t[`${state}More`];
  const tell = (key, icon, on, press) => <button key={key} className="go-tell" aria-pressed={on} onClick={press}><span aria-hidden="true">{icon}</span>{t[key]}</button>;
  const broken = mine?.status === 'broken', minutes = next?.seconds == null ? null : Math.round(next.seconds / 60);

  return (
    <div className={`split drive${onMap ? ' on-map' : ''}`}>
      <aside className="panel go">
        <OfficeMessage list={messages.filter((m) => m.trip === tripId)} t={t} onRead={confirm} />
        <div className={`go-state ${{ live: 'live', over: 'live', noTrip: 'finding', ready: 'finding', finding: 'finding' }[state] ?? ''}`} role="status"><strong>{title}</strong>{more && <span>{more}</span>}</div>
        {(tabs.length > 0 || trip) && <div className={`dr-tabs${tabs.length < 2 ? ' phone-only' : ''}`} role="tablist">
          {(tabs.length ? tabs : [['people', '🚐', null]]).map(([k, icon, count]) => <button key={k} role="tab" aria-selected={!onMap && (k === shown || !tabs.length)} onClick={() => { setTab(k); setOnMap(false); }}>{icon} {tabs.length ? t[k] : t[type]}{count > 0 && <b>{n(count)}</b>}</button>)}
          <button role="tab" className="phone-only" aria-selected={onMap} onClick={() => setOnMap(true)}>🗺️ {t.map}</button>
        </div>}

        <div className="dr-body">
          {me?.developer && <Tester line={tripLine} stops={stops} buses={list} tripId={tripId} onStarted={() => api('/me').then(setMe).catch(() => {})} />}
          {trip && <section className="dr-trip">
            <span className="dr-label">{t[type]} · {mine.name}</span>
            <h2>{line?.name ?? trip.title}</h2>
            {!sharing && <p>{t.startsAt}: <strong>{clockIn(lang, trip.startAt)}</strong></p>}
            {line?.note && <p className="go-note">{line.note}</p>}
          </section>}
          {!sharing && !ending && me?.bus && (trip || !(finished || me.resume)) && <button className="go-button" onClick={start}>{trip && !mine.waiting ? t.resume : t.start}</button>}
          {!sharing && !trip && me?.resume && <button className="go-button plain" onClick={resumeTrip}>↻ {t.goOn}<small>{me.resume.routeName}</small></button>}
          {status && <p className="go-error" role="alert">{say(t, lang, status)}</p>}

          {trip && end && <div className="go-figures">
            <div><span>{shown === 'people' && next ? next.name : t.left}</span><strong>{shown === 'people' && next ? (minutes == null ? distanceIn(lang, next.meters) : minutes < 1 ? t.nearly : `${n(minutes)} ${t.minutes}`) : distanceIn(lang, end.meters)}</strong></div>
            {trip.arrival && <div><span>{t.arrives}</span><strong>{clockIn(lang, trip.arrival)}</strong></div>}
          </div>}
          {trip && sharing && <div className="go-tells" role="group">
            {tell('jam', '🚦', mine.report?.kind === 'jam', () => report('jam'))}
            {tell('broken', '🔧', broken, () => setBusStatus(broken ? null : 'broken'))}
            {tell('accident', '⚠️', mine.report?.kind === 'accident', () => report('accident'))}
          </div>}
          {trip && sharing && (broken || ['jam', 'accident'].includes(mine.report?.kind)) && <p className="go-hint">{t.told}</p>}
          {me?.bus && (sharing || trip) && <Sos t={t} send={() => api('/driver/sos', { method: 'POST' })} />}

          {trip && shown === 'people' && <DriverPassengers key={tripId} bus={mine} stops={stops} t={t} lang={lang} onSpace={setBusStatus} />}
          {shown === 'parcels' && <DriverParcels mine={parcels} stops={stops} next={next} t={t} lang={lang} />}
          {costs && me?.bus && <Fuel t={t} lang={lang} />}
          {sharing && !native && <p className="go-hint">{t.screen}</p>}
        </div>

        {sharing && <div className="dr-end">{asking
          ? <div className="go-sure" role="group" aria-label={t.sure}><strong>{t.sure}</strong>{toGive > 0 && <p className="go-hint">📦 {n(toGive)} {t.leftParcels}</p>}<div><button className="go-button stop" onClick={() => stop()}>{t.yes}</button><button className="go-button plain" autoFocus onClick={() => setAsking(false)}>{t.no}</button></div></div>
          : <button className="go-button stop" onClick={() => setAsking(true)}>{t.end}</button>}</div>}
      </aside>

      <Suspense fallback={<div className="mapwrap" />}><BusMap lines={lines} lineOf={lineOf} buses={buses} focus={focus} mainRoute={mine?.routeId} myBusId={myBusId} autoFollow={sharing ? myBusId : null} labels
        draw={me?.developer && tt.on && tt.mode === 'drawn' ? { on: tt.drawing, points: tt.drawn.points, onAdd: tester.addPoint } : null} /></Suspense>
    </div>
  );
}

/** The driver writes down what went into the tank. */
function Fuel({ t, lang }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ litres: '', cost: '', odometer: '' });
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const field = (k) => ({ inputMode: 'decimal', autoComplete: 'off', value: f[k], onChange: (e) => setF({ ...f, [k]: plainDigits(e.target.value).replace(/[^\d.]/g, '') }) });
  async function submit(e) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      await api('/driver/fuel', { method: 'POST', body: { litres: Number(f.litres), cost: Number(f.cost), odometer: f.odometer ? Number(f.odometer) : null } });
      setText(`✓ ${t.saved}: ${numberIn(lang, f.litres)}`); setF({ litres: '', cost: '', odometer: '' }); setOpen(false);
    } catch (e2) { setError(troubleOf(e2)); }
    setBusy(false);
  }
  return (
    <>
      {!open && <button className="dr-no" onClick={() => { setText(''); setOpen(true); }}>⛽ {t.fuel}</button>}
      {open && <form className="dr-card dr-fuel" noValidate onSubmit={submit}>
        <label>{t.litres}<input {...field('litres')} /></label><label>{t.paid}<input {...field('cost')} /></label><label>{t.odometer}<input {...field('odometer')} /></label>
        {error && <p className="go-error" role="alert">{say(t, lang, error)}</p>}
        <button className="go-button" disabled={busy || !(Number(f.litres) > 0) || f.cost === ''}>{busy ? t.saving : t.save}</button><button type="button" className="dr-no" onClick={() => setOpen(false)}>{t.back}</button></form>}
      {text && <p className="go-hint" role="status">{text}</p>}
    </>
  );
}
