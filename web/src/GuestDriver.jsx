// The page of a driver from outside, opened with a private link. No account: the link is good for this one trip.
import { useCallback, useEffect, useRef, useState } from 'react';
import { MapContainer, TileLayer, Polyline, CircleMarker, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import { fmtTime, BUS_STATUS, REPORTS } from './api.js';
import { ask } from './guestLink.js';
import { tileProps, Resize } from './BusMap.jsx';
import { isGoodFix, speedBetween, smoothParked, MAX_ERROR_M } from './accuracy.js';
import { HEARTBEAT_MS, shouldResend } from './heartbeat.js';
import { PRODUCT, wear } from './brand.js';
import { Mark } from './icons.jsx';

const EVERY_MS = 3000;        // one position in this time is enough for a smooth map
const SLOWER_MS = 10_000;     // with a long backlog
const BATCH = 200;            // what the server takes at once
const MOST = 5000;            // positions kept while there is no internet
const ROUGH_M = 1000;         // worse than this is no GPS at all, only a guess from the network
const distance = (m) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`);

// What this phone has not sent yet. Being in here also means that this phone, and no other one with the link, is the one that drives.
const KEY = 'routewell.go.';
const saved = (id) => { try { return JSON.parse(localStorage.getItem(KEY + id)); } catch { return null; } };
const save = (id, queue) => { try { localStorage.setItem(KEY + id, JSON.stringify(queue)); } catch { /* full or forbidden: it stays in memory */ } };

const positionNow = () => new Promise((resolve, reject) => {
  if (!navigator.geolocation) return reject(new Error('This phone gives no location. The page must be opened with https.'));
  navigator.geolocation.getCurrentPosition((p) => resolve(p.coords), (e) => reject(new Error(e.code === 1 ? 'Location is not allowed. Allow it for this page in the settings of your browser, then press Start again.' : 'Your location was not found. Turn on GPS, go outside and try again.')), { enableHighAccuracy: true, timeout: 20_000, maximumAge: 10_000 });
});

/** Keeps the driver in the middle until they move the map themselves. */
function Follow({ at }) {
  const map = useMap(), free = useRef(false), first = useRef(true);
  useMapEvents({ dragstart: () => { free.current = true; } });
  useEffect(() => {
    if (!at || free.current) return;
    if (first.current) map.setView(at, 15, { animate: false }); else map.panTo(at);
    first.current = false;
  }, [at, map]);
  return null;
}

function Shell({ org, children }) {
  return (
    <div className="app guest">
      <header className="topbar"><span className="mark"><Mark /></span><div className="brand"><strong>{org ?? PRODUCT}</strong><span>{org ? `Instant trip · ${PRODUCT}` : 'Instant trip'}</span></div></header>
      <main>{children}</main>
    </div>
  );
}

export default function GuestDriver({ token }) {
  const [page, setPage] = useState(null); // what the server says about this trip
  const [dead, setDead] = useState('');   // the link does not work: nothing more to do here
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [fix, setFix] = useState(null);
  const [weak, setWeak] = useState(null);
  const [left, setLeft] = useState(0); // items not sent yet
  const [busy, setBusy] = useState(false);
  const queue = useRef([]), trip = useRef(null), id = useRef(null);
  const sending = useRef(false), watch = useRef(null), wake = useRef(null);
  const last = useRef(null), queued = useRef(0), rough = useRef(null);
  useEffect(() => wear('driver'), []);

  const keep = () => { save(id.current, queue.current); setLeft(queue.current.length); };
  const stopGps = useCallback(() => {
    if (watch.current != null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null; last.current = null; rough.current = null;
    wake.current?.release?.().catch(() => {});
    wake.current = null;
    setSharing(false); setFix(null); setWeak(null);
  }, []);

  /** True when the failure is only the internet, so it is worth trying again. */
  const failed = useCallback((e) => {
    if ([401, 403, 404].includes(e.status)) { stopGps(); setDead(e.message); return false; }
    if (e.status && e.status < 500 && e.status !== 429) { setError(e.message); return false; }
    if (!e.status) setOffline(true);
    return true;
  }, [stopGps]);

  const load = useCallback(async () => {
    const p = await ask(token);
    id.current = p.id; trip.current = p.trip?.id ?? null;
    setOffline(false); setPage(p);
    return p;
  }, [token]);

  const flush = useCallback(async () => {
    if (sending.current || !queue.current.length) return;
    sending.current = true;
    const batch = queue.current.slice(0, BATCH), gone = new Set(batch);
    try {
      const r = await ask(token, '/sync', { sentAt: Date.now(), items: batch });
      queue.current = queue.current.filter((x) => !gone.has(x)); // more may have come in the meantime
      keep(); setOffline(false); setError('');
      if (r.trip == null) { stopGps(); await load(); } else setPage((p) => ({ ...p, live: r.live }));
    } catch (e) {
      if (!failed(e) && e.status === 409) { stopGps(); load().catch(() => {}); }
    }
    sending.current = false;
  }, [token, load, failed, stopGps]);

  const push = useCallback((item) => {
    queue.current.push({ trip: trip.current, ts: Date.now(), ...item });
    if (queue.current.length > MOST) queue.current = queue.current.filter((x, i) => x.k !== 'fix' || i % 2); // a rougher line is better than a missing part
    keep();
  }, []);

  const lock = async () => { try { wake.current = await navigator.wakeLock?.request('screen'); } catch { /* optional */ } };
  const share = useCallback(() => {
    if (watch.current != null) return;
    if (!navigator.geolocation) return setError('This phone gives no location. The page must be opened with https.');
    setSharing(true);
    lock();
    watch.current = navigator.geolocation.watchPosition((p) => {
      const c = p.coords, raw = { lat: c.latitude, lng: c.longitude, speed: c.speed ?? null, heading: Number.isFinite(c.heading) ? c.heading : null, accuracy: c.accuracy ?? null };
      if (raw.accuracy > MAX_ERROR_M) { rough.current ??= Date.now(); return setWeak(raw.accuracy); }
      rough.current = null; setWeak(null);
      if (!isGoodFix(raw, last.current)) return;
      const f = smoothParked({ ...raw, speed: raw.speed ?? speedBetween(raw, last.current) }, last.current), now = Date.now();
      last.current = { fix: f, at: now };
      setFix(f); setError('');
      if (now - queued.current < (queue.current.length > 500 ? SLOWER_MS : EVERY_MS)) return;
      queued.current = now;
      push({ k: 'fix', ...f });
      flush();
    }, (e) => {
      if (e.code !== 1 && last.current && (e.code === 3 || Date.now() - last.current.at < 60_000)) return; // nothing new: normal when parked, or a short gap
      if (e.code === 1) { stopGps(); setError('Location is not allowed. Allow it for this page in the settings of your browser.'); } else setError('No GPS signal. Turn on location and go outside.');
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 });
  }, [push, flush, stopGps]);

  // A reload, or a phone that restarted, goes on by itself. Another phone that opens the same link does not: it could be anywhere.
  useEffect(() => {
    let gone = false;
    load().then((p) => {
      if (gone) return;
      const mine = saved(p.id);
      queue.current = mine ?? [];
      setLeft(queue.current.length);
      if (p.state === 'running' && mine && !mine.some((x) => x.k === 'end')) share();
      flush();
    }).catch((e) => { if (!gone) failed(e); });
    return () => { gone = true; stopGps(); };
  }, [load, share, flush, failed, stopGps]);

  // Send what waits, repeat the last position of a parked vehicle, and look after a trip that is not on this phone.
  const known = !!page, over = page?.state === 'ended';
  useEffect(() => {
    if (dead) return;
    const beat = setInterval(() => {
      const l = last.current, now = Date.now();
      if (l && now - queued.current >= HEARTBEAT_MS && shouldResend(now - l.at) && !(rough.current && now - rough.current > 30_000)) {
        queued.current = now;
        push({ k: 'fix', ...l.fix, speed: 0 });
      }
      if (!known) load().catch(failed); else flush();
    }, 5000);
    const look = setInterval(() => { if (known && !over && watch.current == null && !queue.current.length) load().catch(failed); }, 30_000);
    const back = () => { if (document.visibilityState === 'visible') { if (watch.current != null) lock(); flush(); } };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('online', back);
    return () => { clearInterval(beat); clearInterval(look); document.removeEventListener('visibilitychange', back); window.removeEventListener('online', back); };
  }, [known, over, dead, push, flush, load, failed]);

  const act = async (fn) => { setBusy(true); setError(''); try { await fn(); } catch (e) { if (!e.status && e.name !== 'Error') setError('No internet. Try again.'); else if (![401, 403, 404].includes(e.status)) setError(e.message); else failed(e); } setBusy(false); };
  const start = (form) => act(async () => {
    const at = await positionNow();
    if (at.accuracy > ROUGH_M) throw new Error(`This phone gives only a rough place (±${distance(at.accuracy)}). Allow the precise location for your browser, turn on GPS and try again.`);
    await ask(token, '/start', { ...form, position: { lat: at.latitude, lng: at.longitude } });
    const p = await load();
    save(p.id, queue.current);
    share();
  });
  const goOn = () => act(async () => { if (page.state === 'ended') await ask(token, '/resume', {}); const p = await load(); save(p.id, queue.current); share(); });
  const status = (value) => {
    if (value === 'broken' && !confirm('Tell the office that this vehicle is broken?')) return;
    push({ k: 'status', value });
    setPage({ ...page, live: { ...page.live, status: value } });
    flush();
  };
  const report = (kind) => act(async () => { await ask(token, '/report', { kind }); setPage((p) => ({ ...p, live: { ...p.live, report: kind } })); });
  const end = () => { if (confirm('End this trip? Your location is not shared any more.')) { push({ k: 'end' }); stopGps(); flush(); } };

  if (dead) return <Shell org={page?.org}><div className="login"><div className="card"><strong>{dead}</strong><p className="muted">Your location is not shared.</p></div></div></Shell>;
  if (!page) return <Shell><p className="muted page">{offline ? 'No internet. This page tries again by itself.' : 'Loading…'}</p></Shell>;
  const { live, to } = page, ending = queue.current.some((x) => x.k === 'end');
  const at = fix && [fix.lat, fix.lng];

  if (page.state === 'ready') return <Shell org={page.org}><StartForm page={page} busy={busy} error={error} onStart={start} /></Shell>;
  if (page.state === 'expired') return <Shell org={page.org}><div className="login"><div className="card"><strong>This link is too old.</strong><p className="muted">Ask {page.org} for a new one.</p></div></div></Shell>;
  if (over || ending) return (
    <Shell org={page.org}><div className="login"><div className="card">
      <h2>✓ The trip is over</h2>
      <p>Your location is not shared any more.{page.trip.endedAt && ` Ended at ${fmtTime(page.trip.endedAt)}.`}</p>
      {left > 0 && <p className="note" role="status">{offline ? 'No internet yet. Keep this page open until the rest of the trip is sent.' : 'Sending the rest of the trip…'}</p>}
      {error && <div className="error" role="alert">{error}</div>}
      {page.canResume && !left && <><p className="muted">Ended by mistake?</p><button className="ghost" disabled={busy} onClick={goOn}>Go on with this trip</button></>}
    </div></div></Shell>
  );
  return (
    <Shell org={page.org}>
      <div className="guest-drive">
        <div className="guest-map">
          <MapContainer center={at ?? page.trip.path?.[0] ?? (to?.lat != null ? [to.lat, to.lng] : [23.7808, 90.4071])} zoom={13} className="map">
            <TileLayer {...tileProps} /><Resize /><Follow at={at} />
            {page.trip.path && <Polyline positions={page.trip.path} interactive={false} pathOptions={{ color: '#5666b0', weight: 6, opacity: 0.85 }} />}
            {to?.lat != null && <CircleMarker center={[to.lat, to.lng]} radius={9} pathOptions={{ color: '#fff', weight: 2, fillColor: '#b02a20', fillOpacity: 1 }}><Tooltip permanent direction="top">{to.name}</Tooltip></CircleMarker>}
            {at && <CircleMarker center={at} radius={9} interactive={false} pathOptions={{ color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }} />}
          </MapContainer>
        </div>
        <div className="guest-panel">
          {!sharing
            ? <div className="summary"><strong>This trip is running, but this phone does not share its location.</strong><button className="big" onClick={goOn} disabled={busy}>Share from this phone</button></div>
            : <p className="guest-state" role="status"><span className={`pill ${offline || weak || !fix ? 'wait' : 'ok'}`}>{offline ? 'No internet' : fix && !weak ? 'Live' : 'Looking for GPS'}</span> {offline ? `${left} positions are kept and sent later.` : weak ? `Position is ±${distance(weak)}. Go outside, and allow the precise location.` : fix ? `${page.org} sees where you are.` : 'Go outside if this takes long.'}</p>}
          <div className="figures">
            <div><span>Speed</span><strong>{fix ? `${Math.round((fix.speed ?? 0) * 3.6)} km/h` : '—'}</strong></div>
            {to?.lat != null && <div><span>To {to.name}</span><strong>{live?.meters != null ? distance(live.meters) : '—'}</strong></div>}
            {to?.lat != null && <div><span>Arrives</span><strong>{live?.arrival ? fmtTime(live.arrival) : '—'}</strong></div>}
            <div><span>Started</span><strong>{fmtTime(page.trip.startAt)}</strong></div>
          </div>
          {page.note && <p className="note">{page.note}</p>}
          <div className="report-row" role="group" aria-label="Tell the office">{Object.entries(REPORTS).map(([k, text]) => <button key={k} className={live?.report === k ? '' : 'ghost'} aria-pressed={live?.report === k} disabled={busy} onClick={() => report(live?.report === k ? null : k)}>{text}</button>)}</div>
          <button className={live?.status === 'broken' ? 'danger' : 'ghost'} aria-pressed={live?.status === 'broken'} onClick={() => status(live?.status === 'broken' ? null : 'broken')}>{live?.status === 'broken' ? `${BUS_STATUS.broken[1]}. Press when it is repaired` : 'The vehicle broke down'}</button>
          {error && <div className="error" role="alert">{error}</div>}
          <p className="muted small">Keep this page open and the screen on. A browser stops sending when the screen goes off or you open another app.</p>
          <button className="danger big" onClick={end}>End trip</button>
        </div>
      </div>
    </Shell>
  );
}

function StartForm({ page, busy, error, onStart }) {
  const [f, setF] = useState({ name: page.driverName, phone: page.driverPhone, vehicle: page.vehicle, plate: page.plate, to_name: '' });
  const set = (k, rest) => ({ value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }), ...rest });
  return (
    <div className="login">
      <form className="card builder" onSubmit={(e) => { e.preventDefault(); onStart(f); }}>
        <h2>{page.to ? `Trip to ${page.to.name}` : 'Your trip'}</h2>
        <p className="muted">{page.type}{page.to ? '' : `${page.type ? '. ' : ''}You choose the way.`}</p>
        {page.note && <p className="note">{page.note}</p>}
        <label>Your name<input {...set('name')} required minLength={2} maxLength={80} autoComplete="name" /></label>
        <label>Your phone number<input type="tel" {...set('phone')} required autoComplete="tel" placeholder="01700000000" /></label>
        <label>Number plate<input {...set('plate')} required minLength={2} maxLength={30} placeholder="DHAKA-METRO-GA-11-2233" /></label>
        <label>Vehicle (optional)<input {...set('vehicle')} maxLength={60} placeholder="White microbus" /></label>
        {!page.to && <label>Where are you going? (optional)<input {...set('to_name')} maxLength={80} /></label>}
        <p className="small">From Start to End, {page.org} sees your live location, speed, name and phone number.{page.riders && ' Their riders see the vehicle on the map too.'} After End nothing is shared.</p>
        {error && <div className="error" role="alert">{error}</div>}
        <button className="big" disabled={busy}>{busy ? 'Finding your location…' : 'Start and share my location'}</button>
      </form>
    </div>
  );
}
