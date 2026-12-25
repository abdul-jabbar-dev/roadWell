import { useEffect, useState } from 'react';
import { api, fmtTime, REPORTS } from './api.js';
import { useLiveBuses } from './useLiveBuses.jsx';
import { useGet } from './useGet.js';
import { useOrg } from './brand.js';
import { usePlace, BranchSelect } from './place.jsx';
import { DriverActivity } from './Presence.jsx';
import { alarm, isLate, isLost, LINK } from './TripCard.jsx';
import Icon from './icons.jsx';
import Modal from './Modal.jsx';
import ConfirmModal from './ConfirmModal.jsx';
import { useFiles, validity } from './media.jsx';
import { GoodsModal, gapsOf } from './Goods.jsx';
import { status } from './Dashboard.jsx';
import { To } from './links.jsx';
import TripRing, { doing, OverDetails, RunningDetails } from './TripRing.jsx';
import { useTripList } from './useTripList.js';
import TripBill from './TripBill.jsx';
import { COST } from './Fleet.jsx';
import { taka } from './money.js';

const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const isBroken = (b) => b.status === 'broken';
/** 'Driver: name, phone', with the phone a link that calls. */
const driverOf = (trip) => <>Driver: {trip.driverName}{trip.driverPhone && <>, <a href={`tel:${trip.driverPhone.replace(/[^\d+]/g, '')}`}>{trip.driverPhone}</a></>}</>;

const SHOWN = 10; // what is on the road or ready, however many, and up to this many with those that are over; the rest is under Trips
/** 'Uttara → Base': where a trip begins and ends. Only its name when the driver alone knows the way. */
const Ends = ({ from, to, line }) => (from && to ? <>{from} <span aria-label="to">→</span> {to}</> : line ?? 'Trip');
/** '14:05' today, '24 Dec, 14:05' before. */
const began = (ms) => (new Date(ms).toDateString() === new Date().toDateString() ? '' : `${new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, `) + fmtTime(ms);

const MINUTE = 60_000;
/** What each trip on the road has cost so far, { trip id: total }; again when a driver writes a cost, and every minute. Null while not allowed. */
function useRunningCosts(on, news, trips) {
  const [totals, setTotals] = useState(null);
  const [again, setAgain] = useState(0);
  useEffect(() => {
    if (!on) return setTotals(null);
    let current = true;
    api('/admin/costs/running').then((t) => current && setTotals(t)).catch(() => {});
    const t = setTimeout(() => setAgain((n) => n + 1), MINUTE);
    return () => { current = false; clearTimeout(t); };
  }, [on, news, trips, again]);
  return { totals, reload: () => setAgain((n) => n + 1) };
}
/** 'Bus 1: Karim added ৳500 fuel' */
const costText = (c) => {
  const what = (COST[c.kind] ?? 'cost').toLowerCase();
  const did = c.what === 'removed' ? `removed ${taka(c.amount)} ${what}` : c.what === 'changed' ? `changed ${what} to ${taka(c.amount)}` : `added ${taka(c.amount)} ${what}`;
  return `${c.bus ?? 'A bus'}: ${c.driver ?? 'The driver'} ${did}`;
};

function Tile({ icon, label, value, note }) {
  return <div className="tile"><i><Icon name={icon} size={20} /></i><div><span>{label}</span><strong>{value}</strong>{note && <small>{note}</small>}</div></div>;
}

/** People who asked to join, let in or turned away one by one. */
function Requests({ people, onClose, act }) {
  const { can } = usePlace();
  const [branch, setBranch] = useState({}); // person -> branch chosen here
  const [away, setAway] = useState(null); // the person about to be turned away
  return (
    <Modal title="Waiting to join" lead="Let in only people you know. They see your buses." onClose={onClose}>
      {!people.length && <p className="muted">Nobody is waiting now.</p>}
      {people.map((u) => (
        <div className="need asks" key={u.id}>
          <div><strong>{u.name}</strong><span>{u.email}</span></div>
          {can('people') && <BranchSelect bare label={`Branch of ${u.name}`} value={branch[u.id] ?? u.branchId} onChange={(b) => setBranch({ ...branch, [u.id]: b })} />}
          <button onClick={() => act(() => api(`/admin/users/${u.id}`, { method: 'PATCH', body: { status: 'active', ...(u.id in branch && { branch_id: branch[u.id] }) } }))}>Let in</button>
          <button className="ghost" onClick={() => setAway(u)}>Turn away</button>
        </div>
      ))}
      <ConfirmModal open={!!away} title={`Turn away ${away?.name}?`} message="Their request to join is removed." confirmText="Turn away" onCancel={() => setAway(null)} onConfirm={async () => { await act(() => api(`/admin/users/${away.id}`, { method: 'DELETE' })); setAway(null); }} />
    </Modal>
  );
}

/** What a new organization or branch still needs before its first trip. */
function Setup({ steps, go }) {
  const left = steps.filter((s) => !s.done);
  if (!left.length) return null;
  return (
    <section className="box">
      <h2>To your first live trip</h2>
      <ol className="steps">{steps.map((s) => (
        <li key={s.page + s.title} className={s.done ? 'done' : ''}><div><strong>{s.title}</strong><span>{s.text}</span></div>{!s.done && <button className={s === left[0] ? '' : 'ghost'} onClick={() => go(s.page)}>{s.button}</button>}</li>
      ))}</ol>
    </section>
  );
}

export default function Today({ go, onTrip, onMap, onTell }) {
  const org = useOrg(), place = usePlace();
  const { list, fleet, board, routes, lineOf, waiting, version, connected, cargo, costNews } = useLiveBuses();
  const [people, setPeople] = useState(null);
  const [days, setDays] = useState(7);
  const [figures, setFigures] = useState(null);
  const [review, setReview] = useState(false);
  const [goods, setGoods] = useState(null); // the parcel whose count is looked at
  const [error, setError] = useState('');
  const [bill, setBill] = useState(null); // the running bus whose costs are looked at
  const [seenCosts, setSeenCosts] = useState(0); // news of costs up to this one were closed
  const loadPeople = () => api('/admin/users').then(setPeople).catch((e) => setError(e.message));
  useEffect(() => { loadPeople(); }, [version]);
  const { id } = place;
  const runs = (useGet('/admin/planning', 60_000).data?.runs ?? []).filter((r) => place.inPlace(r.branchId));
  const { data: differing, reload: loadDiffering } = useGet(place.can('trips') ? '/admin/parcels/differing' : null);
  useEffect(() => { loadDiffering(); }, [cargo, loadDiffering]);
  const wrong = (differing ?? []).filter((p) => place.inPlace(p.branchId));
  useEffect(() => {
    let current = true;
    api(`/admin/figures?days=${days}${id === 'all' ? '' : `&branch=${id}`}`).then((f) => current && setFigures(f)).catch((e) => current && setError(e.message));
    return () => { current = false; };
  }, [days, id, version]);
  const act = async (fn) => { setError(''); try { await fn(); await loadPeople(); } catch (e) { setError(e.message); } };

  const busPapers = useFiles('bus_paper', { on: place.can('buses') }), personPapers = useFiles('person_paper', { on: place.can('people') });
  const mine = (people ?? []).filter((u) => place.inPlace(u.branchId));
  const pending = mine.filter((u) => u.status === 'pending');
  const running = list.filter((b) => b.trip), guests = running.filter((b) => b.guest).length;
  const trips = useTripList(SHOWN, false, setError);
  const onRoad = running.toSorted((a, b) => trips.placeOf(a) - trips.placeOf(b));
  const before = trips.closed.filter((t) => !running.some((b) => b.trip.id === t.id)).slice(0, Math.max(0, SHOWN - onRoad.length));
  const moving = running.filter((b) => b.online && !b.link && !b.waiting && !isBroken(b));
  const late = moving.filter(isLate), lost = running.filter((b) => isLost(b) && !isBroken(b));
  const broken = list.filter(isBroken), reported = running.filter((b) => b.report && !isBroken(b));
  const mayCost = !!org.costs && place.can('buses');
  const { totals, reload: loadTotals } = useRunningCosts(mayCost, costNews, running.map((b) => b.trip.id).join());
  const costsNow = mayCost ? costNews.filter((c) => c.key > seenCosts && place.inPlace(c.branchId)).slice(0, 3) : [];
  const issues = broken.length + lost.length + reported.length;
  const now = Date.now();
  const next = (board?.trips ?? []).filter((t) => !t.endedAt && t.startAt > now).sort((a, b) => a.startAt - b.startAt)[0];
  const waitingOn = (routeId) => (routes.find((r) => r.id === routeId)?.stops ?? []).reduce((n, s) => n + (waiting[s.id] ?? 0), 0);
  const riders = routes.reduce((n, r) => n + waitingOn(r.id), 0);
  const { branch } = place;
  const drivers = mine.filter((u) => u.role === 'driver').length;

  // Papers that ended or end within 30 days. A newer one with the same name takes over.
  const ending = [
    ...busPapers.list.map((f) => ({ f, page: 'transport', name: list.find((b) => b.busId === f.ownerId)?.name })),
    ...personPapers.list.map((f) => ({ f, page: 'people', name: mine.find((u) => u.id === f.ownerId)?.name })),
  ].filter(({ f, name }, i, a) => name && a.findIndex((x) => x.page === a[i].page && x.f.ownerId === f.ownerId && x.f.title.toLowerCase() === f.title.toLowerCase()) === i && f.until != null && validity(f.until)[0] !== 'ok')
    .sort((x, y) => x.f.until - y.f.until);

  // Runs of a schedule that cannot start as they are, and those that did not start in the last half day.
  const stuck = runs.filter((r) => r.problem && (r.state !== 'missed' || r.startAt > now - 12 * 3_600_000));
  const needs = [
    ...broken.map((b) => {
      const n = b.trip ? waitingOn(b.routeId) : 0, route = b.trip && lineOf(b);
      return { key: `b${b.busId}`, title: `${b.name} broke down${route ? ` on ${route.name}` : ''}`, text: b.trip ? (n ? `${many(n, 'rider')} waiting on this route` : driverOf(b.trip)) : 'It cannot be used until its condition is changed.',
        button: b.guest ? 'Show on map' : b.trip ? 'Send another bus' : place.can('buses') ? 'Open transport' : null, run: () => (b.guest ? onMap(b) : b.trip ? onTrip({ route: b.trip.routeId ?? b.routeId, direction: b.trip.direction }) : go('transport')), main: !!b.trip };
    }),
    ...lost.map((b) => ({ key: `l${b.busId}`, title: b.link ? `${b.name}: ${LINK[b.link.kind]}` : `${b.name} sends no position`, text: driverOf(b.trip), button: place.can('trips') ? 'Tell the driver' : 'Show on map', run: () => (place.can('trips') ? onTell(b) : onMap(b)) })),
    ...reported.map((b) => ({ key: `r${b.busId}`, title: `${b.name}: ${REPORTS[b.report.kind]}`, text: `Reported by ${b.trip.driverName}`, button: 'Show on map', run: () => onMap(b) })),
    ...wrong.map((p) => ({ key: `g${p.id}`, title: `Parcel #${p.id}: the count differs`, text: [gapsOf(p), p.busName].filter(Boolean).join(' · '), button: 'Look', run: () => setGoods(p) })),
    ...stuck.map((r) => ({ key: `s${r.id}`, title: r.state === 'missed' ? `${r.name} did not start` : r.name, text: `${fmtTime(r.startAt)}: ${r.problem.text}`, button: 'Open the schedule', run: () => go('schedules'), main: r.state === 'waiting' && r.startAt < now + 2 * 3_600_000 })),
    ...ending.map(({ f, page, name }) => ({ key: `f${f.id}`, title: `${f.title} of ${name}`, text: validity(f.until)[1], button: 'Open', run: () => go(page) })),
    ...(pending.length ? [{ key: 'join', title: `${many(pending.length, 'person wants', 'people want')} to join`, text: 'They see nothing until you let them in.', button: 'Review', run: () => setReview(true) }] : []),
  ];

  return (
    <div className="page wide-page today">
      <header className="head">
        <div>
          <h1>{branch?.name ?? org.name}</h1>
          <p>{branch ? [branch.code, branch.address, branch.managers.length > 0 && `Manager ${branch.managers.join(', ')}`].filter(Boolean).join(' · ') : place.branches.length ? many(place.branches.length, 'branch', 'branches') : new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}
            {branch && <span className={`tag ${branch.status === 'paused' ? 'off' : 'on'}`}>{branch.status === 'paused' ? 'Paused' : 'Active'}</span>}</p>
        </div>
      </header>
      {error && <div className="error" role="alert">{error}</div>}
      {people && place.can('routes') && <Setup go={go} steps={[
        { page: 'routes', title: 'Draw a route', text: 'Put its stops on the map.', button: 'New route', done: routes.length > 0 },
        { page: 'transport', title: 'Add a bus', text: 'Its name and number plate.', button: 'Add a bus', done: fleet.length > 0 },
        { page: 'people', title: 'Give a driver a login', text: 'Their phone sends the position. No tracker needed.', button: 'Add a driver', done: drivers > 0 },
        { page: 'people', title: 'Share the code', text: 'Riders enter it, and you let them in.', button: 'See the code', done: mine.some((u) => u.role === 'rider') },
      ]} />}

      <div className="tiles">
        <Tile icon={issues ? 'alert' : 'check'} label="Status" value={!connected ? 'Reconnecting…' : issues ? 'Needs attention' : running.length ? 'All running' : 'No trip now'} />
        <Tile icon="transport" label="Buses on road" value={`${running.length - guests} of ${fleet.length}`} note={guests ? `and ${many(guests, 'instant trip')}` : null} />
        <Tile icon="clock" label="On time" value={moving.length ? `${moving.length - late.length} of ${moving.length}` : '—'} note={late.length ? `${late.length} running late` : null} />
        <Tile icon="schedules" label="Next departure" value={next ? fmtTime(next.startAt) : '—'} note={next?.routeName} />
        <Tile icon="alert" label="Open issues" value={issues} note={needs[0] && issues ? needs[0].title : null} />
        <Tile icon="people" label="Riders waiting" value={riders} note="at stops, now" />
      </div>
      <div className="today-top">
        <section className={`box${needs.length ? ' has-needs' : ''}`}>
          <h2>Needs you{needs.length > 0 && <b className="count">{needs.length}</b>}</h2>
          {!needs.length && <p className="muted">Nothing now.</p>}
          {needs.map((n) => <div className="need" key={n.key}><div><strong>{n.title}</strong><span>{n.text}</span></div>{n.button && <button className={n.main ? '' : 'ghost'} onClick={n.run}>{n.button}</button>}</div>)}
        </section>
        <section className="box live">
          <header><h2><i className={`beat${connected ? '' : ' off'}`} /> Recent trips</h2><button className="link" onClick={() => go('map')}>Open live map</button></header>
          {!running.length && <p className="muted">No bus is on a trip.{place.can('trips') && ' Start one with “Start a trip”.'}</p>}
          {costsNow.length > 0 && <div className="cost-news" role="status">
            {costsNow.map((c) => <p key={c.key}>{c.tripId ? <button className="link" onClick={() => setBill(running.find((b) => b.trip.id === c.tripId) ?? { trip: { id: c.tripId }, name: c.bus })}>{costText(c)}</button> : costText(c)}</p>)}
            <button className="ghost small close" aria-label="Close the news of costs" onClick={() => setSeenCosts(costNews[0].key)}>✕</button>
          </div>}
          {onRoad.length + before.length > 0 && <div className="live-list">
            {onRoad.map((b) => {
              const spent = totals?.[b.trip.id], t = trips.of(b), stops = lineOf(b)?.stops ?? [], now = doing(b, stops), next = now.at ?? b.etas?.[0];
              const ends = <Ends from={t?.from ?? stops[0]?.name} to={t?.to ?? stops.at(-1)?.name} line={lineOf(b)?.name ?? b.trip.title} />;
              return (
                <div className="live-row" key={b.busId} onClick={() => onMap(b)}>
                  <TripRing kind={now.kind} label={now.label} share={t?.share} left={t?.left}><RunningDetails ends={ends} bus={b} stops={stops} trip={t} now={now} /></TripRing>
                  <button className="live-open"><strong className={alarm(b)}>{ends}</strong><small>{b.trip.driverName}{b.waiting ? ` · starts ${began(b.trip.startAt)}` : next ? ` · ${now.at ? 'at' : 'next'} ${next.name}` : ''}{b.trip.seats ? ` · ${b.trip.seats.free} seats free` : ''}{b.trip.load ? ` · ${b.trip.load.parcels - b.trip.load.delivered} to deliver` : ''}</small></button>
                  <span className={`pill ${now.tone}`}>{now.label}</span>
                  {spent != null && <button className="cost-tag" title="Costs of this trip" aria-label={`Costs of ${b.name}: ${taka(spent)}`} onClick={(e) => { e.stopPropagation(); setBill(b); }}>{taka(spent)}</button>}
                </div>
              );
            })}
            {before.map((t) => {
              const arrived = t.endReason === 'arrived', [tone, text] = arrived ? ['done', 'Arrived'] : status(t), ends = <Ends from={t.from} to={t.to} line={t.routeName ?? t.title} />;
              return (
                <div className="live-row over" key={`t${t.id}`}>
                  <TripRing kind={arrived ? 'arrived' : 'over'} label={text}><OverDetails ends={ends} trip={t} label={text} /></TripRing>
                  <To kind="trip" id={t.id} className="live-open"><strong>{ends}</strong><small>{began(t.startAt)} · {t.driverName}</small></To>
                  <span className={`pill ${tone}`}>{text}</span>
                </div>
              );
            })}
          </div>}
          {place.can('trips') && onRoad.length + before.length > 0 && <button className="link see-all" onClick={() => go('trips')}>See all</button>}
          {running.length > 0 && <footer>On time <b>{moving.length - late.length}</b> Late <b>{late.length}</b> Broken <b>{running.filter(isBroken).length}</b> Full <b>{running.filter((b) => b.status === 'full').length}</b></footer>}
        </section>
      </div>

      <DriverActivity onMap={onMap} />

      <div className="week">
        <span><strong>{figures?.trips ?? '—'}</strong> Trips</span>
        <span><strong>{figures?.measured ? `${((100 * figures.onTime) / figures.measured).toFixed(1)}%` : '—'}</strong> On time</span>
        <span><strong>{figures?.delaySec == null ? '—' : `${Math.round(figures.delaySec / 60)} min`}</strong> Average delay</span>
        <select aria-label="Period" value={days} onChange={(e) => setDays(Number(e.target.value))}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option></select>
      </div>
      {goods && <GoodsModal parcel={goods} onSeen={async () => { await loadDiffering(); setGoods(null); }} onClose={() => setGoods(null)} />}
      {bill && <Modal title={`Costs of ${bill.name ?? 'this trip'}`} lead="What was paid on this trip so far, with the receipts." onClose={() => { setBill(null); loadTotals(); }}><TripBill id={bill.trip.id} /></Modal>}
      {review && <Requests people={pending} act={act} onClose={() => setReview(false)} />}
    </div>
  );
}
