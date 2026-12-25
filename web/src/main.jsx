import React from 'react';
import { createRoot } from 'react-dom/client';
import 'leaflet/dist/leaflet.css';
import '@fontsource-variable/overpass/wght.css';
import './styles.css';
import { SERVER } from './api.js';
import { linkToken } from './guestLink.js';
import { takeRouteLink } from './routeLink.js';
import { session } from './api.js';
import { FIRST } from './firstPage.js';

const App = React.lazy(() => import('./App.jsx'));
const GuestDriver = React.lazy(() => import('./GuestDriver.jsx'));
const Owner = React.lazy(() => import('./Owner.jsx')); // the owner's panel: its own login, no account of anyone
const owner = window.location.hash === '#owner';
takeRouteLink();
const token = linkToken(); // a driver from outside, who has no account
// The page of one's own role is fetched next to the app itself, not after it: on 2G that is seconds.
if (!token && !owner) FIRST[session.get()?.user?.role]?.().catch(() => {});
window.addEventListener('hashchange', () => { if (takeRouteLink() || linkToken() !== token) window.location.reload(); });

const sendWebLog = (message, detail) => {
  if (!message) return;
  fetch(`${SERVER}/api/logs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ source: 'web', level: 'error', message: String(message).slice(0, 500), detail: String(detail || '').slice(0, 2000), route: window.location.pathname }),
  }).catch(() => {});
};
window.addEventListener('error', (e) => sendWebLog(e.message, e.error?.stack || `${e.filename}:${e.lineno}`));
window.addEventListener('unhandledrejection', (e) => sendWebLog(e.reason?.message || String(e.reason), e.reason?.stack || ''));

// A tab that was open while a new version went live asks for files of the old one, which are gone: it loads the new version
// once by itself instead of showing an error. Once in a minute at most, so a real fault cannot make it reload for ever.
const OLD_FILES = /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i;
const RELOADED = 'routewell.reloadedAt';
function freshVersion() {
  if (Date.now() - Number(sessionStorage.getItem(RELOADED) || 0) < 60_000) return false;
  sessionStorage.setItem(RELOADED, String(Date.now()));
  window.location.reload();
  return true;
}
window.addEventListener('vite:preloadError', (e) => { if (freshVersion()) e.preventDefault(); });

/** A mistake in one screen shows this instead of an empty page. React reports the error itself, so it still reaches the log. */
class Safe extends React.Component {
  state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  componentDidCatch(e) { if (OLD_FILES.test(e?.message ?? '') && freshVersion()) return; sendWebLog(e?.message, e?.stack); }
  render() {
    return this.state.broken
      ? <div className="login"><div className="card"><strong>Something went wrong on this screen.</strong><p className="muted">We have been told about it. Your trips keep running.</p><button onClick={() => { if (!token) window.location.hash = ''; window.location.reload(); }}>Start again</button></div></div>
      : this.props.children;
  }
}
createRoot(document.getElementById('root')).render(<Safe><React.Suspense fallback={null}>{owner ? <Owner /> : token ? <GuestDriver token={token} /> : <App />}</React.Suspense></Safe>);
