import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { api, auth, session } from './api.js';
import { PRODUCT, OrgContext, wear } from './brand.js';
import Login from './Login.jsx';
import RiderMap from './RiderMap.jsx';
import Driver from './Driver.jsx';
import Timetable from './Timetable.jsx';
import History from './History.jsx';
import Dashboard from './Dashboard.jsx';
import Gate from './Gate.jsx';
import { reminder } from './money.js';
import { LiveProvider } from './useLiveBuses.jsx';

// Riders and drivers never need the admin code, so it is downloaded only when used.
const Admin = lazy(() => import('./Admin.jsx'));
const Billing = lazy(() => import('./Billing.jsx'));
const Customers = lazy(() => import('./Customers.jsx'));

const MENU = {
  rider: [['map', '🗺️', 'Live Map'], ['home', '📅', 'Bus Schedule'], ['timetable', '🛣️', 'Routes']],
  driver: [['map', '🚌', 'My Trip'], ['home', '📅', 'Bus Schedule'], ['history', '📋', 'My History'], ['timetable', '🛣️', 'Routes']],
  admin: [['home', '📅', 'Dashboard'], ['trips', '🚦', 'Active Trips'], ['routes', '🛣️', 'Routes & Stops'], ['buses', '🚌', 'Buses'], ['users', '👥', 'Users'], ['history', '📋', 'Trip History'], ['billing', '💳', 'Plan & Billing']],
};

export default function App() {
  const [user, setUser] = useState(() => session.get()?.user || null);
  useLayoutEffect(() => wear(user?.role), [user?.role]);
  const [page, setPage] = useState(null);
  const [focus, setFocus] = useState(null); // trip to show on the map, from the dashboard
  const [newTrip, setNewTrip] = useState(0);
  const [open, setOpen] = useState(() => window.innerWidth > 760);

  // What was saved at login can be old: the role, the organization and whether it is paid are asked again.
  const signedIn = !!user;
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

  if (!user) {
    return <Login onLogin={(s) => { session.set(s); setUser(s.user); setPage(null); }} />;
  }
  const logout = () => { auth.logout(); setUser(null); };
  if (user.role === 'superadmin') return <Suspense fallback={<p className="muted page">Loading…</p>}><Customers user={user} onLogout={logout} /></Suspense>;
  if (user.blocked) return <Gate user={user} refresh={refresh} onLogout={logout} />;
  if (!user.org) return <p className="muted page">Loading…</p>;
  const due = user.billing && reminder(user.billing); // only an admin gets `billing`
  const menu = MENU[user.role] ?? [];
  const current = page ?? menu[0]?.[0];
  const go = (p) => {
    setPage(p);
    if (window.innerWidth <= 760) setOpen(false);
  };

  const showOnMap = (trip) => { setFocus({ busId: trip.active ? trip.busId : null, routeId: trip.routeId }); go(user.role === 'admin' ? 'trips' : 'map'); };

  return (
    <OrgContext.Provider value={user.org}>
    <LiveProvider key={user.role}>
    <div className="app">
      <header className="topbar">
        <button className="ghost burger" onClick={() => setOpen(!open)} aria-label="Menu">☰</button>
        <img className="logo" src="/icon.svg" alt="" />
        <div className="brand"><strong>{user.org.name}</strong><span>{PRODUCT}</span></div>
        <div className="user">
          <span className="avatar">{user.name.slice(0, 1)}</span>
          <div><strong>{user.name}</strong><span>{user.role}</span></div>
        </div>
      </header>
      {due && current !== 'billing' && <button className="due" onClick={() => go('billing')}>{due} <u>Plan &amp; Billing</u></button>}
      <div className="body">
        {open && (
          <nav className="sidebar">
            {menu.map(([id, icon, label]) => (
              <button key={id} className={current === id ? 'item active' : 'item'} onClick={() => go(id)}>
                <span>{icon}</span> {label}
              </button>
            ))}
            <button className="item" onClick={logout}><span>🚪</span> Logout</button>
          </nav>
        )}
        <main>
          {/* The map stays mounted under the timetable, so a driver's trip keeps running. */}
          {user.role === 'driver' && <Driver focus={focus} />}
          {user.role === 'rider' && <RiderMap focus={focus} onSchedule={() => go('home')} />}
          {user.role === 'admin' && <Suspense fallback={<p className="muted page">Loading…</p>}><Admin tab={current} go={setPage} focus={focus} newTrip={newTrip} /></Suspense>}
          {current === 'home' && <div className="overlay"><Dashboard isAdmin={user.role === 'admin'} onMap={showOnMap} onNewTrip={user.role === 'admin' ? () => { setNewTrip((n) => n + 1); go('trips'); } : null} /></div>}
          {current === 'history' && <div className="overlay"><History isAdmin={user.role === 'admin'} /></div>}
          {current === 'billing' && <div className="overlay"><div className="page wide-page"><h2 className="page-title">Plan &amp; Billing</h2><Suspense fallback={<p className="muted">Loading…</p>}><Billing key={user.billing?.until} /></Suspense></div></div>}
          {current === 'timetable' && <div className="overlay"><Timetable /></div>}
        </main>
        {open && <div className="scrim" onClick={() => setOpen(false)} />}
      </div>
    </div>
    </LiveProvider>
    </OrgContext.Provider>
  );
}
