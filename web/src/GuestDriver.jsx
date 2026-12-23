// The page of a driver from outside, opened with a private link. No account: the link is good for this one trip.
// It is made for someone who reads little: few words, Bangla first, one thing to press, and a colour that says if all is well.
import { useCallback, useEffect, useRef, useState } from 'react';
import { MapContainer, TileLayer, Polyline, CircleMarker, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import { ask } from './guestLink.js';
import { tileProps, Resize } from './BusMap.jsx';
import { isGoodFix, speedBetween, smoothParked, MAX_ERROR_M } from './accuracy.js';
import OfficeMessage from './OfficeMessage.jsx';
import { HEARTBEAT_MS, ROUGH_MS, shouldResend } from './heartbeat.js';
import { PRODUCT, wear } from './brand.js';
import { WORDS, useLang, distanceIn, clockIn, plainDigits } from './guestWords.js';
import { Mark } from './icons.jsx';

const EVERY_MS = 3000;        // one position in this time is enough for a smooth map
const PRESENT_MS = 4000;      // a parked vehicle still asks this often if the office wants something
const SLOWER_MS = 10_000;     // with a long backlog
const BATCH = 200;            // what the server takes at once
const MOST = 5000;            // positions kept while there is no internet
const ROUGH_M = 1000;         // worse than this is no GPS at all, only a guess from the network
/** An error with the key of the words that tell the driver what to do. */
const trouble = (word) => Object.assign(new Error(word), { word });

// What this phone has not sent yet. Being in here also means that this phone, and no other one with the link, is the one that drives.
const KEY = 'routewell.go.';
const saved = (id) => { try { return JSON.parse(localStorage.getItem(KEY + id)); } catch { return null; } };
const save = (id, queue) => { try { localStorage.setItem(KEY + id, JSON.stringify(queue)); } catch { /* full or forbidden: it stays in memory */ } };

const positionNow = () => new Promise((resolve, reject) => {
  if (!navigator.geolocation) return reject(trouble('failed'));
  navigator.geolocation.getCurrentPosition((p) => resolve(p.coords), (e) => reject(trouble(e.code === 1 ? 'denied' : 'noGpsMore')), { enableHighAccuracy: true, timeout: 20_000, maximumAge: 10_000 });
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

function Shell({ org, lang, onLang, children }) {
  return (
    <div className="app guest">
      <header className="topbar"><span className="mark"><Mark /></span><div className="brand"><strong>{org ?? PRODUCT}</strong></div><button className="ghost go-lang" onClick={onLang}>{WORDS[lang].other}</button></header>
      <main>{children}</main>
    </div>
  );
}

const Message = ({ mark, good, title, text, children }) => <div className="go go-message"><span className={good ? 'go-mark good' : 'go-mark'} aria-hidden="true">{mark}</span><h1>{title}</h1>{text && <p>{text}</p>}{children}</div>;

export default function GuestDriver({ token }) {
  const [page, setPage] = useState(null); // what the server says about this trip
  const [dead, setDead] = useState('');   // 'dead' or 'paused': nothing more to do here
  const [error, setError] = useState(''); // a key of WORDS
  const [offline, setOffline] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [fix, setFix] = useState(null);
  const [weak, setWeak] = useState(false); // no position that is good enough
  const [left, setLeft] = useState(0); // items not sent yet
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false); // "End the trip?" is on the screen
  const [lang, other] = useLang(), t = WORDS[lang];
  const queue = useRef([]), trip = useRef(null), id = useRef(null);
  const sending = useRef(false), watch = useRef(null), wake = useRef(null);
  const [messages, setMessages] = useState([]); // from the office, not confirmed yet
  const read = useRef([]), asked = useRef(0), noPlace = useRef(false); // ids confirmed but not told yet; when the server last answered; the phone may not say where it is
  const last = useRef(null), queued = useRef(0), rough = useRef(null);
  useEffect(() => wear(), []); // light, to be read in the sun
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  const keep = () => { save(id.current, queue.current); setLeft(queue.current.length); };
  const stopGps = useCallback(() => {
    if (watch.current != null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null; last.current = null; rough.current = null;
    wake.current?.release?.().catch(() => {});
    wake.current = null;
    setSharing(false); setFix(null); setWeak(false);
  }, []);

  /** True when the failure is only the internet, so it is worth trying again. */
  const failed = useCallback((e) => {
    if ([401, 403, 404].includes(e.status)) { stopGps(); setDead(e.status === 403 ? 'paused' : 'dead'); return false; }
    if (e.status && e.status < 500 && e.status !== 429) { if (e.status !== 409) setError('failed'); return false; }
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
    // With nothing to send it still says that it is there, and hears what the office wants.
    const present = (watch.current != null || noPlace.current) && Date.now() - asked.current >= PRESENT_MS;
    if (sending.current || !(queue.current.length || present || read.current.length)) return;
    sending.current = true;
    const seen = [...read.current], lost = noPlace.current || (rough.current && Date.now() - rough.current > ROUGH_MS);
    const batch = queue.current.slice(0, BATCH), gone = new Set(batch);
    try {
      const r = await ask(token, '/sync', { sentAt: Date.now(), items: batch, gps: !lost, seen });
      asked.current = Date.now();
      read.current = read.current.filter((x) => !seen.includes(x));
      setMessages((r.messages ?? []).filter((m) => !read.current.includes(m.id)));
      queue.current = queue.current.filter((x) => !gone.has(x)); // more may have come in the meantime
      keep(); setOffline(false); if (!noPlace.current) setError('');
      if (r.trip == null) { noPlace.current = false; stopGps(); await load(); } else setPage((p) => ({ ...p, live: r.live }));
    } catch (e) {
      if (!failed(e) && e.status === 409) { noPlace.current = false; stopGps(); load().catch(() => {}); }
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
    if (!navigator.geolocation) return setError('failed');
    noPlace.current = false;
    setSharing(true);
    lock();
    watch.current = navigator.geolocation.watchPosition((p) => {
      const c = p.coords, raw = { lat: c.latitude, lng: c.longitude, speed: c.speed ?? null, heading: Number.isFinite(c.heading) ? c.heading : null, accuracy: c.accuracy ?? null };
      if (raw.accuracy > MAX_ERROR_M) { rough.current ??= Date.now(); return setWeak(true); }
      rough.current = null; setWeak(false);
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
      if (e.code === 1) { stopGps(); setError('denied'); noPlace.current = true; asked.current = 0; flush(); } else { rough.current ??= Date.now() - ROUGH_MS; setWeak(true); }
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
      if (l && now - queued.current >= HEARTBEAT_MS && shouldResend(now - l.at) && !(rough.current && now - rough.current > ROUGH_MS)) {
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

  const act = async (fn) => {
    setBusy(true); setError('');
    try { await fn(); } catch (e) {
      if (e.word) setError(e.word);
      else if (!e.status) setError('offline');
      else if ([401, 403, 404].includes(e.status)) failed(e);
      else { setError('failed'); if (e.status === 409) load().catch(() => {}); } // something changed at the office
    }
    setBusy(false);
  };
  const start = (phone) => act(async () => {
    if (!page.driverPhone && phone.replace(/\D/g, '').length < 6) throw trouble('badPhone');
    const at = await positionNow();
    if (at.accuracy > ROUGH_M) throw trouble('rough');
    try { await ask(token, '/start', { phone, position: { lat: at.latitude, lng: at.longitude } }); } catch (e) { throw e.status === 400 && !page.driverPhone ? trouble('badPhone') : e; }
    const p = await load();
    save(p.id, queue.current);
    share();
  });
  const goOn = () => act(async () => { if (page.state === 'ended') await ask(token, '/resume', {}); const p = await load(); save(p.id, queue.current); share(); });
  const status = (value) => {
    push({ k: 'status', value });
    setPage({ ...page, live: { ...page.live, status: value } });
    flush();
  };
  /** Pressed once it tells the office, pressed again it is over. */
  const report = (kind) => act(async () => { const value = page.live?.report === kind ? null : kind; await ask(token, '/report', { kind: value }); setPage((p) => ({ ...p, live: { ...p.live, report: value } })); });
  const end = () => { setAsking(false); push({ k: 'end' }); noPlace.current = false; stopGps(); flush(); };

  const confirm = (m) => { read.current.push(m.id); setMessages((l) => l.filter((x) => x.id !== m.id)); flush(); };

  const screen = { lang, onLang: other, org: page?.org };
  const office = <OfficeMessage list={messages} t={t} onRead={confirm} />;
  if (dead) return <Shell {...screen}><Message mark="✕" title={t[dead]} text={t[`${dead}More`]} /></Shell>;
  if (!page) return <Shell {...screen}><Message mark="…" title={offline ? t.noNet : t.loading} /></Shell>;
  if (page.state === 'expired') return <Shell {...screen}><Message mark="✕" title={t.dead} text={t.deadMore} /></Shell>;
  const problem = error && <p className="go-error" role="alert">{t[error]}</p>;
  if (page.state === 'ready') return <Shell {...screen}><Start page={page} t={t} busy={busy} problem={problem} onStart={start} /></Shell>;
  if (over || queue.current.some((x) => x.k === 'end')) return (
    <Shell {...screen}>
      <Message good={!left} mark={left ? '…' : '✓'} title={t.over} text={left ? t.sending : t.overMore}>
        {problem}
        {page.canResume && !left && <div className="go-again"><p>{t.mistake}</p><button className="go-button plain" disabled={busy} onClick={goOn}>{t.resume}</button></div>}
      </Message>
    </Shell>
  );
  if (!sharing) return (
    <Shell {...screen}>{office}<Message mark="!" title={t.elsewhere}>{problem}<button className="go-button" onClick={goOn} disabled={busy}>{busy ? t.finding : t.here}</button></Message></Shell>
  );

  const { live, to } = page, at = fix && [fix.lat, fix.lng], mapped = to?.lat != null;
  const state = offline ? 'noNet' : weak ? 'noGps' : fix ? 'live' : 'finding';
  const broken = live?.status === 'broken';
  const told = (key, icon, on, press) => <button key={key} className="go-tell" aria-pressed={on} disabled={busy} onClick={press}><span aria-hidden="true">{icon}</span>{t[key]}</button>;
  return (
    <Shell {...screen}>
      {office}
      <div className="go">
        <div className={`go-state ${state}`} role="status"><strong>{t[state]}</strong>{t[`${state}More`] && <span>{t[`${state}More`]}</span>}</div>
        {to && <p className="go-to">{t.goTo}: <strong>{to.name}</strong></p>}
        {page.note && <p className="go-note">{page.note}</p>}
        {mapped && <div className="go-map">
          <MapContainer center={at ?? page.trip.path?.[0] ?? [to.lat, to.lng]} zoom={13} className="map">
            <TileLayer {...tileProps} /><Resize /><Follow at={at} />
            {page.trip.path && <Polyline positions={page.trip.path} interactive={false} pathOptions={{ color: '#5666b0', weight: 6, opacity: 0.85 }} />}
            <CircleMarker center={[to.lat, to.lng]} radius={9} pathOptions={{ color: '#fff', weight: 2, fillColor: '#b02a20', fillOpacity: 1 }}><Tooltip permanent direction="top">{to.name}</Tooltip></CircleMarker>
            {at && <CircleMarker center={at} radius={9} interactive={false} pathOptions={{ color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }} />}
          </MapContainer>
        </div>}
        {mapped && live?.meters != null && <div className="go-figures">
          <div><span>{t.left}</span><strong>{distanceIn(lang, live.meters)}</strong></div>
          {live.arrival && <div><span>{t.arrives}</span><strong>{clockIn(lang, live.arrival)}</strong></div>}
        </div>}
        <div className="go-tells" role="group">
          {told('jam', '🚦', live?.report === 'jam', () => report('jam'))}
          {told('broken', '🔧', broken, () => status(broken ? null : 'broken'))}
          {told('accident', '⚠️', live?.report === 'accident', () => report('accident'))}
        </div>
        {(broken || live?.report) && <p className="go-hint">{t.told}</p>}
        {problem}
        {asking
          ? <div className="go-sure" role="group" aria-label={t.sure}><strong>{t.sure}</strong><div><button className="go-button stop" onClick={end}>{t.yes}</button><button className="go-button plain" autoFocus onClick={() => setAsking(false)}>{t.no}</button></div></div>
          : <><p className="go-hint">{t.screen}</p><button className="go-button stop" onClick={() => setAsking(true)}>{t.end}</button></>}
      </div>
    </Shell>
  );
}

function Start({ page, t, busy, problem, onStart }) {
  const [phone, setPhone] = useState('');
  return (
    <form className="go go-start" noValidate onSubmit={(e) => { e.preventDefault(); onStart(phone); }}>
      {page.to ? <h1><span>{t.goTo}</span>{page.to.name}</h1> : <h1>{t.ownWay}</h1>}
      {page.note && <p className="go-note">{page.note}</p>}
      {!page.driverPhone && <label>{t.phone}<input type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(plainDigits(e.target.value))} placeholder="01700000000" /></label>}
      {problem}
      <button className="go-button" disabled={busy}>{busy ? t.finding : t.start}</button>
      <p className="go-hint">{t.allow}</p>
      <p className="go-small">{t.consent(page.org)}{page.riders && ` ${t.riders}`}</p>
    </form>
  );
}
