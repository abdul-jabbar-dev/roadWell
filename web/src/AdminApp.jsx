// The admin's screens. Two levels: the company (branches, team, billing) and the place where the buses run, one branch or all of them.
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';
import { useOrg } from './brand.js';
import { reminder } from './money.js';
import { LiveProvider, useLiveBuses } from './useLiveBuses.jsx';
import TellDriver, { LostDrivers } from './TellDriver.jsx';
import { OnlineCount } from './Presence.jsx';
import { OneMap } from './OneMap.jsx';
import { PlaceContext, makePlace, usePlace } from './place.jsx';
import { MyFace, Pic } from './media.jsx';
import { ChangePassword } from './Password.jsx';
import { RemindItem } from './RemindMe.jsx';
import { OFFICE_REMIND } from './officeWords.js';
import Icon, { Mark } from './icons.jsx';
import { isPhone, usePhone } from './usePhone.js';
import TabBar from './TabBar.jsx';
import Admin from './Admin.jsx';
import Today from './Today.jsx';
import LiveMap from './LiveMap.jsx';
import Parcels from './Parcels.jsx';
import SeatMap from './SeatMap.jsx';
import Search from './Search.jsx';
import Team, { Permissions } from './Team.jsx';
import Branches, { BranchSettings } from './Branches.jsx';

const Billing = lazy(() => import('./Billing.jsx'));
const OrgSettings = lazy(() => import('./OrgSettings.jsx'));
const Schedules = lazy(() => import('./Schedules.jsx'));
const Reports = lazy(() => import('./Reports.jsx'));
const Places = lazy(() => import('./Places.jsx'));
const Item = lazy(() => import('./Item.jsx'));

const COMPANY = [{ id: 'branches', label: 'Branches' }, null, { id: 'team', icon: 'people', label: 'Team' }, { id: 'billing', label: 'Billing' }, { id: 'org', icon: 'settings', label: 'Settings' }];
const PLACE = [
  { id: 'today', label: 'Today', need: 'view' }, { id: 'map', label: 'Live map', need: 'view' }, null,
  { id: 'trips', label: 'Trips', need: 'trips' }, { id: 'parcels', label: 'Parcels', need: 'trips' }, { id: 'schedules', label: 'Schedules', need: 'view' }, { id: 'routes', label: 'Routes', need: 'routes' }, { id: 'places', icon: 'place', label: 'Places', need: 'trips' }, { id: 'transport', label: 'Transport', need: 'buses' }, { id: 'people', label: 'People', need: 'people' }, null,
  { id: 'reports', label: 'Reports', need: 'view' }, { id: 'settings', label: 'Branch settings', need: 'branch', branchOnly: true },
];
const DAILY = ['today', 'map', 'trips', 'schedules'], OF_COMPANY = ['branches', 'team', 'billing', 'org']; // in the bar of a phone; the rest is under More
const PAGES = [...PLACE.filter(Boolean), { id: 'item', need: 'view' }]; // the page of one thing is reached by links only
const COMPANY_PAGES = new Set(['branches', 'team', 'permissions', 'billing', 'org']);

// The address keeps the place and the page, so reload and the back button work: #/branches, #/all/trips, #/3/today
const readHash = () => {
  const [a, b, c] = window.location.hash.replace(/^#\/?/, '').split('/');
  if (COMPANY_PAGES.has(a)) return { place: null, page: a, sub: b };
  return a === 'all' || /^\d+$/.test(a) ? { place: a === 'all' ? 'all' : Number(a), page: b || 'today', sub: c } : { place: null, page: null };
};
function useHash() {
  const [at, setAt] = useState(readHash);
  useEffect(() => {
    const read = () => setAt(readHash());
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  return at;
}

export default function AdminApp({ user, refresh, onLogout }) {
  const [branches, setBranches] = useState(null);
  const [error, setError] = useState('');
  const reload = useCallback(() => api('/admin/branches').then((b) => { setBranches(b); setError(''); }).catch((e) => setError(e.message)), []);
  useEffect(() => { reload(); }, [reload]);
  const at = useHash();

  const company = !!user.can?.includes('company');
  const known = branches ?? [];
  const only = !company && known.length === 1 ? known[0].id : null; // one branch: nothing to choose
  // A page that is not (or no longer) this person's leads to their first page.
  let { place, page } = at;
  if (COMPANY_PAGES.has(page) && !company) page = null;
  if (place !== null && ((place !== 'all' && !known.some((b) => b.id === place)) || (place === 'all' && only))) page = null;
  if (page === null) ({ place, page } = company && known.length ? { place: null, page: 'branches' } : { place: only ?? 'all', page: 'today' });
  const placeId = place ?? 'all';
  const value = useMemo(() => makePlace(user, known, placeId), [user, branches, placeId]); // eslint-disable-line
  const item = place !== null && PAGES.find((p) => p.id === page);
  if (place !== null && (!item || !value.can(item.need) || (item.branchOnly && !value.branch))) page = 'today';

  if (!branches) return error ? <div className="page"><div className="error">{error}</div><button className="ghost" onClick={reload}>Try again</button> <button className="ghost" onClick={onLogout}>Logout</button></div> : <p className="muted page">Loading…</p>;
  return (
    <PlaceContext.Provider value={value}>
      <LiveProvider>
        <OneMap place={placeId}><Shell user={user} at={{ place, page, sub: at.sub }} reload={reload} refresh={refresh} onLogout={onLogout} /></OneMap>
      </LiveProvider>
    </PlaceContext.Provider>
  );
}

function Shell({ user, at, reload, refresh, onLogout }) {
  const org = useOrg(), place = usePlace();
  const { version } = useLiveBuses();
  const [focus, setFocus] = useState(null); // trip to show on the map
  const [prefill, setPrefill] = useState(null); // what a new trip starts with
  const [formKey, setFormKey] = useState(0);
  const [open, setOpen] = useState(() => window.innerWidth > 1100); // closed it is a rail of icons, and on a phone it is away
  const [searching, setSearching] = useState(false), phone = usePhone();
  const [tell, setTell] = useState(null); // trip whose driver gets a message
  useEffect(() => { if (version) { reload(); refresh().catch(() => {}); } }, [version, reload, refresh]);

  const inCompany = at.place === null;
  const { branches, company, can, id } = place;
  const to = (hash) => { window.location.hash = hash; if (isPhone()) setOpen(false); };
  const go = (page) => to(COMPANY_PAGES.has(page.split('/')[0]) ? `/${page}` : `/${id}/${page}`);
  const enter = (branch) => to(`/${branch}/${inCompany || at.page === 'settings' ? 'today' : at.page}`);
  const newTrip = (start = null) => { setPrefill(start); setFormKey((n) => n + 1); to(`/${id}/trips/new`); };
  const showOnMap = (b) => { setFocus({ busId: b.busId ?? null, routeId: b.routeId ?? null }); go('map'); };
  useEffect(() => {
    const key = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearching(true); } };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  const placeMenu = PLACE.filter((p) => !p || (can(p.need) && (!p.branchOnly || place.branch)));
  const menu = inCompany ? COMPANY : placeMenu;
  const daily = menu.filter((p) => p && (inCompany ? OF_COMPANY : DAILY).includes(p.id));
  const due = user.billing && reminder(user.billing); // only a company admin gets `billing`
  const placeName = place.branch?.name ?? (branches.length ? 'All branches' : 'Whole organization');
  const { page } = at;
  const seatsOf = page === 'trips' && /^seats-\d+$/.test(at.sub ?? '') ? Number(at.sub.slice(6)) : null;

  return (
    <div className="app admin-app tabbed">
      <header className="topbar">
        <button className="ghost burger" onClick={() => setOpen(!open)} aria-label="Menu" aria-expanded={open}><Icon name="menu" /></button>
        <span className="mark"><Pic id={user.logo} alt=""><Mark /></Pic></span>
        {company
          ? <button className={`crumb org${inCompany ? ' here' : ''}`} onClick={() => go(branches.length ? 'branches' : 'org')}><Icon name="branches" /><strong>{org.name}</strong>{user.billing?.state === 'trial' && <em>Trial</em>}</button>
          : <span className="crumb org"><Icon name="branches" /><strong>{org.name}</strong></span>}
        <i className="slash" aria-hidden="true">/</i>
        {branches.length > (company ? 0 : 1)
          ? (
            <label className="crumb place"><Icon name="place" />
              <select aria-label="Branch" value={inCompany ? '' : id} onChange={(e) => enter(e.target.value)}>
                {inCompany && <option value="" disabled>Open a branch</option>}
                <option value="all">All branches</option>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
          ) : <button className="crumb place" onClick={() => go('today')}><Icon name="place" /><strong>{placeName}</strong></button>}
        {can('trips') && !inCompany && <button className="outline start" onClick={() => newTrip()} aria-label="Start a trip">{phone ? '+ Trip' : 'Start a trip'}</button>}
        <span className="grow" />
        {!inCompany && <OnlineCount onClick={() => go('map')} />}
        <button className="ghost find" onClick={() => setSearching(true)} aria-label="Search"><Icon name="search" size={16} /><span>Search</span><kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</kbd></button>
        <MyFace user={user} refresh={refresh} />
      </header>
      {due && page !== 'billing' && <button className="due" onClick={() => go('billing')}>{due} <u>Billing</u></button>}
      {place.branch?.status === 'paused' && !inCompany && <div className="due">{place.branch.name} is paused. No new trip can start.</div>}
      <div className="body">
        {(open || !phone) && (
          <nav className={open ? 'sidebar' : 'sidebar rail'} aria-label="Pages">
            {inCompany && <button className="item" title="Today" onClick={() => to('/all/today')}><Icon name="today" /> {branches.length ? 'All branches today' : 'Today'}</button>}
            {menu.map((p, i) => (p
              ? <button key={p.id} className={page === p.id ? 'item active' : 'item'} title={p.label} aria-current={page === p.id ? 'page' : undefined} onClick={() => go(p.id)}><Icon name={p.icon ?? p.id} /> {p.label}</button>
              : <hr key={i} />))}
            <hr />
            {!inCompany && company && <button className="item" title="Company" onClick={() => go('branches')}><Icon name="up" /> Company</button>}
            {user.can?.includes('trips') && <RemindItem w={OFFICE_REMIND} />}
            <ChangePassword />
            <button className="item" title="Logout" onClick={onLogout}><Icon name="logout" /> Logout</button>
          </nav>
        )}
        <main>
          <Suspense fallback={<p className="muted page">Loading…</p>}>
            {page === 'today' && <Today go={go} onTrip={newTrip} onMap={showOnMap} onTell={(b) => setTell(b.trip.id)} />}
            {page === 'map' && <LiveMap focus={focus} />}
            {page === 'item' && <Item key={at.sub} sub={at.sub} go={go} />}
            {page === 'places' && <Places key={id} />}
            {page === 'parcels' && <Parcels key={id} />}
            {seatsOf && <SeatMap key={seatsOf} tripId={seatsOf} go={go} />}
            {!seatsOf && ['trips', 'routes', 'transport', 'people'].includes(page) && <Admin key={id} tab={page} sub={at.sub} go={go} focus={focus} formKey={at.page === 'trips' && at.sub === 'new' ? formKey + 1 : 0} prefill={prefill} />}
            {page === 'schedules' && <Schedules sub={at.sub} go={go} onMap={(t) => showOnMap({ busId: t.active ? t.busId : null, routeId: t.routeId })} onTrip={can('trips') ? newTrip : null} />}
            {page === 'reports' && <Reports sub={at.sub} go={go} />}
            {page === 'settings' && <BranchSettings key={id} sub={at.sub} go={go} reload={reload} leave={() => go('branches')} />}
            {page === 'branches' && <Branches open={(b) => to(`/${b}/today`)} reload={reload} />}
            {page === 'team' && <Team go={go} />}
            {page === 'permissions' && <Permissions go={go} />}
            {page === 'org' && <OrgSettings user={user} refresh={refresh} sub={at.sub} open={(s) => go(`org/${s}`)} />}
            {page === 'billing' && <div className="page wide-page"><header className="head"><div><h1>Plan and billing</h1></div></header><Billing key={user.billing?.until} /></div>}
          </Suspense>
        </main>
        {open && <div className="scrim" onClick={() => setOpen(false)} />}
      </div>
      {phone && <TabBar className="phone-bar" pages={daily.map((p) => [p.id, p.icon ?? p.id, p.label])} current={open ? null : page} go={go}>
        <button aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="menu" size={20} /><span>More</span></button>
      </TabBar>}
      {can('trips') && <LostDrivers onTell={setTell} onMap={showOnMap} />}
      {tell && <TellDriver key={tell} tripId={tell} onClose={() => setTell(null)} />}
      {searching && <Search pages={[...placeMenu, ...(company ? COMPANY : [])].filter(Boolean)} go={go} enter={(b) => to(`/${b}/today`)} onMap={showOnMap} onClose={() => setSearching(false)} />}
    </div>
  );
}
