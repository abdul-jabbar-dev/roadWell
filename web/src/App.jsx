import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { api, auth, session } from './api.js';
import { FIRST } from './firstPage.js';
import { PRODUCT, OrgContext, wear } from './brand.js';
import Timetable from './Timetable.jsx';
import History from './History.jsx';
import Dashboard from './Dashboard.jsx';
import Gate from './Gate.jsx';
import { FromEmail } from './Password.jsx';
import Icon, { Mark } from './icons.jsx';
import { isPhone } from './usePhone.js';
import { MyFace, Pic } from './media.jsx';
import { LiveProvider } from './useLiveBuses.jsx';
import { useLang } from './guestWords.js';
import { DRIVER_WORDS } from './driverWords.js';
import { forgetPhone, keepPhone } from './push.js';
import { forgetLinked, linkedCode } from './routeLink.js';
import { followRoute } from './myRoute.js';

const AdminApp = lazy(FIRST.admin), Driver = lazy(FIRST.driver), RiderMap = lazy(FIRST.rider);
const Login = lazy(() => import('./Login.jsx'));
const VendorApp = lazy(() => import('./VendorApp.jsx'));
const Landing = lazy(() => import('./Landing.jsx'));
const RideByCode = lazy(() => import('./RideByCode.jsx'));
const Customers = lazy(() => import('./Customers.jsx'));
const TripRequest = lazy(() => import('./TripRequest.jsx'));
const Deliveries = lazy(() => import('./Deliveries.jsx'));
const Profile = lazy(() => import('./Profile.jsx'));

/** A rider with the page out of sight needs news only for the alert that the bus is near. */
const noAlert = () => localStorage.getItem('routewell.alert') !== '1';
const isApp = !!window.Capacitor?.isNativePlatform?.() || window.matchMedia?.('(display-mode: standalone)').matches;
const MENU = {
  rider: [['map', 'map', 'Live map'], ['home', 'schedules', 'Bus schedule'], ['timetable', 'routes', 'Routes'], ['request', 'schedules', 'Request a trip'], ['me', 'people', 'My profile']],
  driver: [['map', 'transport', 'My trip'], ['home', 'schedules', 'Bus schedule'], ['history', 'reports', 'My history'], ['timetable', 'routes', 'Routes'], ['me', 'people', 'My profile']],
};

// The marketing site leads here with /#login and /#start. Whoever is logged in already sees their own first page.
const ASKED = { '#login': 'login', '#start': 'register' }[window.location.hash] ?? null;

export default function App() {
  const [user, setUser] = useState(() => session.get()?.user || null);
  useLayoutEffect(() => wear(user?.role), [user?.role]);
  const [page, setPage] = useState(null);
  const [focus, setFocus] = useState(null); // trip to show on the map, from the schedule
  const [door, setDoor] = useState(window.location.hash === '#ride' ? 'ride' : ASKED ?? (isApp || linkedCode() ? 'login' : null)); // the installed app has no use for the public page
  const [link, setLink] = useState(!!auth.link); // opened from an email
  const [trial, setTrial] = useState(ASKED === 'register'); // came to start an organization, not to join one
  const [open, setOpen] = useState(() => !isPhone());
  const [lang, otherLang] = useLang(), words = user?.role === 'driver' ? DRIVER_WORDS[lang] : null; // only drivers read Bangla here

  // What was saved at login can be old: the role, the organization and whether it is paid are asked again.
  const signedIn = !!user && !link;
  const refresh = useCallback(async () => {
    const me = await api('/me');
    const s = session.get();
    if (!s) return;
    session.set({ ...s, user: me });
    setUser(me);
  }, []);
  useEffect(() => {
    if (!signedIn) return;
    const again = () => refresh().catch(() => {}); // offline: go on with what we have
    again();
    window.addEventListener('membership', again);
    return () => window.removeEventListener('membership', again);
  }, [signedIn, refresh]);

  useEffect(() => { if (signedIn) keepPhone(user.role === 'driver' ? lang : 'en'); }, [signedIn, user?.id]); // eslint-disable-line
  const [opened, setOpened] = useState(null); // what became of the link of a route
  const mayOpen = signedIn && user.role === 'rider' && !!user.org && !user.blocked;
  useEffect(() => {
    const code = mayOpen && linkedCode();
    if (!code) return;
    api('/join', { method: 'POST', body: { code } }).then(({ route }) => { forgetLinked(); if (route) { followRoute(route.id); setPage('map'); setOpened({ ok: `${route.name} is open for you now.` }); } }, (e) => {
      if (!e.status || e.status >= 500 || e.status === 429) return setOpened({ no: 'The link of the route could not be opened. Load the page again.' });
      forgetLinked();
      setOpened({ no: e.status === 403 ? e.message : 'This link does not work any more. Ask the office for the new one.' });
    });
  }, [mayOpen, user?.id]);
  useEffect(() => { // somebody pressed a notification, and it is about another page
    const open = (e) => { if (e.data?.go) window.location.hash = e.data.go; };
    navigator.serviceWorker?.addEventListener('message', open);
    return () => navigator.serviceWorker?.removeEventListener('message', open);
  }, []);

  const enter = (s) => { session.set(s); setUser(s.user); setPage(null); };
  if (link) {
    const leave = () => { window.history.replaceState(null, '', window.location.pathname); setLink(false); };
    return <FromEmail onLogin={(s) => { leave(); enter(s); }} onCancel={() => { leave(); setDoor('login'); }} />;
  }
  if (!user) {
    if (door === 'ride') return <Suspense fallback={null}><RideByCode onBack={() => { window.history.replaceState(null, '', window.location.pathname); setDoor(isApp ? 'login' : null); }} /></Suspense>;
    if (!door) return <Suspense fallback={null}><Landing onRide={() => setDoor('ride')} onLogin={() => { setTrial(false); setDoor('login'); }} onStart={() => { setTrial(true); setDoor('register'); }} /></Suspense>;
    return <Suspense fallback={null}><Login onRide={() => setDoor('ride')} first={door} trial={trial} onBack={isApp ? null : () => setDoor(null)} onLogin={enter} /></Suspense>;
  }
  const logout = async () => { await forgetPhone(); auth.logout(); setUser(null); setDoor('login'); setTrial(false); if (window.location.hash) window.history.replaceState(null, '', window.location.pathname); };
  if (user.role === 'superadmin') return <Suspense fallback={<p className="muted page">Loading…</p>}><Customers user={user} onLogout={logout} /></Suspense>;
  if (user.blocked) return <Gate user={user} refresh={refresh} onLogout={logout} start={trial} />;
  if (!user.org) return <p className="muted page">Loading…</p>;
  if (user.role === 'admin' && user.level === 'vendor') return <OrgContext.Provider value={user.org}><Suspense fallback={<p className="muted page">Loading…</p>}><VendorApp user={user} refresh={refresh} onLogout={logout} /></Suspense></OrgContext.Provider>;
  if (user.role === 'admin') return <OrgContext.Provider value={user.org}><Suspense fallback={<p className="muted page">Loading…</p>}><AdminApp user={user} refresh={refresh} onLogout={logout} /></Suspense></OrgContext.Provider>;
  const menu = MENU[user.role] ?? [];
  const current = page ?? menu[0]?.[0];
  const go = (p) => {
    setPage(p);
    if (isPhone()) setOpen(false);
  };

  const showOnMap = (trip) => { setFocus({ busId: trip.active ? trip.busId : null, routeId: trip.routeId }); go('map'); };

  return (
    <OrgContext.Provider value={user.org}>
    <LiveProvider key={user.role} rests={user.role === 'rider' ? noAlert : undefined} driver={user.role === 'driver'}>
    <div className="app">
      <header className="topbar">
        <button className="ghost burger" onClick={() => setOpen(!open)} aria-label="Menu" aria-expanded={open}><Icon name="menu" /></button>
        <span className="mark"><Pic id={user.logo} alt=""><Mark /></Pic></span>
        <div className="brand"><strong>{user.org.name}</strong><span>{PRODUCT}</span></div>
        {words && <button className="ghost go-lang" onClick={otherLang}>{words.other}</button>}
        <div className="user">
          <MyFace user={user} refresh={refresh} onOpen={() => go('me')} />
          <div><strong>{user.name}</strong><span>{user.role}</span></div>
        </div>
      </header>
      <div className="body">
        {open && (
          <nav className="sidebar">
            {menu.map(([id, icon, label]) => (
              <button key={id} className={current === id ? 'item active' : 'item'} onClick={() => go(id)}>
                <Icon name={icon} /> {words?.menu[id] ?? label}
              </button>
            ))}
            <button className="item" onClick={logout}><Icon name="logout" /> {words?.menu.logout ?? 'Logout'}</button>
          </nav>
        )}
        <main>
          {opened && <div className={`link-note ${opened.no ? 'error' : 'summary'}`} role="status"><span>{opened.ok ?? opened.no}</span><button className="ghost small" aria-label="Close" onClick={() => setOpened(null)}>✕</button></div>}
          {/* The map stays mounted under the timetable, so a driver's trip keeps running. */}
          <Suspense fallback={<p className="muted page">Loading…</p>}>
            {user.role === 'driver' && <Driver focus={focus} covered={current !== 'map'} />}
            {user.role === 'rider' && <RiderMap focus={focus} covered={current !== 'map'} onSchedule={() => go('home')} />}
          </Suspense>
          {current === 'home' && <div className="overlay"><Dashboard onMap={showOnMap} />{user.role === 'rider' && <Suspense fallback={null}><Deliveries /></Suspense>}</div>}
          {current === 'history' && <div className="overlay"><History /></div>}
          {current === 'timetable' && <div className="overlay"><Timetable /></div>}
          {current === 'request' && <div className="overlay"><Suspense fallback={<p className="muted page">Loading…</p>}><TripRequest /></Suspense></div>}
          {current === 'me' && <div className="overlay"><Suspense fallback={<p className="muted page">Loading…</p>}><div className="page"><Profile user={user} refresh={refresh} onLogout={logout} /></div></Suspense></div>}
        </main>
        {open && <div className="scrim" onClick={() => setOpen(false)} />}
      </div>
    </div>
    </LiveProvider>
    </OrgContext.Provider>
  );
}
