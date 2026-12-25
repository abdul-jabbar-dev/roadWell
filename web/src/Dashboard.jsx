import { useEffect, useState } from 'react';
import { api, fmtTime } from './api.js';
import { useOrg } from './brand.js';
import { useLiveBuses } from './useLiveBuses.jsx';
import { tripStatus, tripTone, StatusPill } from './TripCard.jsx';
import DayPicker, { dayOf, dayTitle } from './DayPicker.jsx';
import { iconOf, isPriority } from './busIcons.js';
import { useMyRoute } from './myRoute.js';
import { TRIP_TYPE } from './load.jsx';
import ConfirmModal from './ConfirmModal.jsx';
import { usePlace, homeBranch, BranchSelect } from './place.jsx';

const AUDIENCE = { all: null, regular: 'Regular riders', priority: 'Priority riders' };

/** An instant trip without a destination has no stops: only its start is known. */
const stopsOf = (t) => (t.stops.length ? t.stops : [{ id: 0, name: 'Start, then the driver’s own way', at: t.startAt }]);

export function status(trip, bus) {
  if (!trip.active) return trip.endReason === 'driver' ? ['wait', 'Ended early'] : trip.endReason === 'idle' ? ['wait', 'Did not begin'] : ['silent', 'parked'].includes(trip.endReason) ? ['done', 'Ended by itself'] : trip.endReason === 'admin' ? ['done', 'Ended by admin'] : ['done', '✓ Finished'];
  if (bus?.sos) return [tripTone(bus), tripStatus(bus)];
  if (!bus || bus.waiting) return trip.startAt > Date.now() ? ['plan', 'Scheduled'] : ['wait', 'Waiting for driver'];
  if (bus.paused) return ['wait', 'Paused'];
  return [tripTone(bus), tripStatus(bus)];
}

/** Trips with the same route, stops and times share one block, with all their drivers. */
function blocks(trips) {
  const out = new Map();
  for (const t of trips) {
    const key = JSON.stringify([t.routeId, t.type, t.direction, t.audience, t.note, t.instant && t.id, t.stops.map((s) => [s.name, fmtTime(s.at)])]);
    out.set(key, [...(out.get(key) ?? []), t]);
  }
  return [...out.values()];
}

function Block({ trips, busById, onShow, isAdmin }) {
  const [t] = trips;
  const passed = new Set(trips.flatMap((x) => (x.active && busById[x.busId]?.passed) || []));
  return (
    <div className="board-row" role="row" style={{ '--route': t.color }}>
      <div className="board-route" role="cell">
        <strong>{t.routeName}</strong>
        <span className="muted small">{t.instant ? 'Instant trip' : t.routeId == null ? 'No fixed route' : t.direction === 'outgoing' ? '← From base' : '→ To base'}</span>
        {t.type && t.type !== 'passenger' && <span className="pill plan">{TRIP_TYPE[t.type][0]}</span>}
        {t.custom && <span className="pill wait">Changed for this trip</span>}
        {t.note && <span className="small">⚠ {t.note}</span>}
        {trips.some((x) => x.active) && <button className="ghost small no-print" onClick={() => onShow(trips.find((x) => x.active))}>Show on map</button>}
      </div>
      <ol className="board-stops" role="cell">
        {stopsOf(t).map((s, i) => (
          <li key={s.id} className={passed.has(s.id) ? 'passed' : ''}>
            <time className={i === 0 ? 'first' : ''}>{fmtTime(s.at)}</time><span>{s.name}</span>{passed.has(s.id) && <em>✓</em>}
          </li>
        ))}
      </ol>
      <div className="board-buses">
        {trips.map((x) => {
          const bus = busById[x.busId], [tone, text] = status(x, bus);
          return (
            <div key={x.id} className="board-bus">
              <div role="cell"><strong>{isPriority(bus, x) && <span className="pill fc">★</span>} {iconOf(bus).emoji} {x.busName}</strong><span className="muted small">{x.plate}</span></div>
              <div role="cell"><strong>{x.driverName}</strong>{x.driverPhone && <a href={`tel:${x.driverPhone.replace(/[^\d+]/g, '')}`}>📞 {x.driverPhone}</a>}{x.self && isAdmin && <span className="muted small no-print">Chosen by the driver</span>}</div>
              <div role="cell" className="pills"><span className={`pill ${tone}`}>{text}</span>{x.active && <StatusPill bus={bus} />}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Notices({ notices, routes, isAdmin, onError }) {
  const [text, setText] = useState('');
  const [route, setRoute] = useState('');
  const place = usePlace();
  const [branch, setBranch] = useState(() => homeBranch(place));
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState(null);
  const act = (fn) => async (e) => {
    e?.preventDefault();
    setBusy(true);
    try { await fn(); } catch (err) { onError(err.message); }
    setBusy(false);
  };
  return (
    <>
      {notices.map((n) => (
        <div key={n.id} className="notice">
          <span aria-hidden="true">📢</span>
          <div><p>{n.text}</p><span className="muted small">{n.route_name ? `${n.route_name} · ` : ''}{new Date(n.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })}</span></div>
          {isAdmin && (place.company || n.branch_id != null) && <button className="ghost small no-print" aria-label="Delete notice" onClick={() => setDel(n)}>✕</button>}
        </div>
      ))}
      {isAdmin && (open ? (
        <form className="summary no-print" onSubmit={act(async () => { await api('/admin/notices', { method: 'POST', body: { text, route_id: route ? Number(route) : null, branch_id: branch } }); setText(''); setOpen(false); })}>
          <textarea rows={5} maxLength={1500} placeholder="Write the notice. Everyone sees it at once." value={text} onChange={(e) => setText(e.target.value)} required autoFocus />
          <select value={route} onChange={(e) => setRoute(e.target.value)} aria-label="Route">
            <option value="">All routes</option>
            {routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
          {place.id === 'all' && <BranchSelect value={branch} onChange={setBranch} label="Who sees it" />}
          <div className="row"><button disabled={busy}>{busy ? 'Posting…' : 'Post notice'}</button><button type="button" className="ghost" disabled={busy} onClick={() => setOpen(false)}>Cancel</button></div>
        </form>
      ) : <button className="ghost no-print" onClick={() => setOpen(true)}>📢 Post a notice</button>)}
      <ConfirmModal open={!!del} title="Delete this notice?" message="Riders and drivers do not see it any more." confirmText="Delete notice" onConfirm={async () => { try { await api(`/admin/notices/${del.id}`, { method: 'DELETE' }); setDel(null); } catch (err) { onError(err.message); setDel(null); } }} onCancel={() => setDel(null)} />
    </>
  );
}

function PrintSchedule({ day, trips, busById, notices }) {
  const org = useOrg();
  const groups = [
    ['', trips.filter((t) => t.audience !== 'priority')],
    ["Priority riders:", trips.filter((t) => t.audience === 'priority')],
  ].filter(([, list]) => list.length > 0);
  const dayNotices = notices.filter((n) => dayOf(n.created_at) === day);

  return (
    <div className="print-only print-sheet">
      <header className="print-head">
        <h1>{org.name}</h1>
        <p>Bus Schedule</p>
        <p><strong>{dayTitle(day)}</strong></p>
      </header>
      {groups.map(([heading, list]) => (
        <div key={heading || 'main'} className="print-group">
          {heading && <h2>{heading}</h2>}
          <table className="print-table">
            <thead>
              <tr>
                <th>Routes</th>
                <th colSpan={2}>Starting Point &amp; Time</th>
                <th>Driver</th>
              </tr>
            </thead>
            <tbody>
              {blocks(list).map((b) => {
                const [t] = b;
                const stops = stopsOf(t);
                const passed = new Set(b.flatMap((x) => (x.active && busById[x.busId]?.passed) || []));
                return stops.map((s, i) => (
                  <tr key={`${t.id}-${s.id}`}>
                    {i === 0 && (
                      <td rowSpan={stops.length} className="pt-route">
                        {t.audience === 'priority' && <span className="pt-fc">★ </span>}
                        <strong>{t.routeName}</strong>
                        {t.direction === 'outgoing' && <span>(From base)</span>}
                      </td>
                    )}
                    <td className="pt-stop">
                      <span className={passed.has(s.id) ? 'pt-s-done' : 'pt-s-wait'}>{passed.has(s.id) ? '✓' : '•'}</span> {s.name}
                    </td>
                    <td className="pt-time"><strong>{fmtTime(s.at)}</strong></td>
                    {i === 0 && (
                      <td rowSpan={stops.length} className="pt-driver">
                        {b.map((x) => {
                          const [tone, text] = status(x, busById[x.busId]);
                          return (
                            <div key={x.id}>
                              {isPriority(busById[x.busId], x) && <span className="pt-fc">★ </span>}
                              <strong>{x.driverName}{x.driverPhone ? `: ${x.driverPhone}` : ''}</strong>
                              <span className={`pt-st pt-st-${tone}`}> · {x.active && busById[x.busId]?.online ? '● ' : ''}{text}</span>
                            </div>
                          );
                        })}
                      </td>
                    )}
                  </tr>
                ));
              })}
            </tbody>
          </table>
        </div>
      ))}
      {dayNotices.length > 0 && (
        <div className="print-notices">
          <strong>Notice:</strong>
          {dayNotices.map((n) => (
            <p key={n.id}>{n.route_name ? `[${n.route_name}] ` : ''}{n.text}</p>
          ))}
        </div>
      )}
    </div>
  );
}

/** The day's bus schedule, made from the trips the admin creates. Updates live for everyone. */
export default function Dashboard({ isAdmin, onMap, onNewTrip }) {
  const org = useOrg();
  const { inPlace } = usePlace();
  const { board, routes, list } = useLiveBuses();
  const [myRoute, setMyRoute] = useMyRoute();
  const [error, setError] = useState('');
  const busById = Object.fromEntries(list.map((b) => [b.busId, b]));
  const today = dayOf(Date.now());
  const [day, setDay] = useState(today);
  const [past, setPast] = useState(null); // an earlier day's trips; today and later come live
  useEffect(() => {
    if (day >= today) return;
    let current = true;
    setPast(null);
    setError('');
    api(`/board?date=${day}`).then((b) => current && setPast(b.trips.filter((t) => !isAdmin || inPlace(t.branchId)))).catch((e) => current && setError(e.message));
    return () => { current = false; };
  }, [day, today, inPlace, isAdmin]);
  // A trip still running after midnight belongs to today too.
  const ofDay = day < today ? past : board?.trips.filter((t) => dayOf(t.startAt) === day || (day === today && t.active && dayOf(t.startAt) < today));
  const trips = (ofDay ?? []).filter((t) => isAdmin || !myRoute || t.routeId === myRoute);
  const active = trips.filter((t) => t.active);
  const live = active.filter((t) => busById[t.busId]?.online && !busById[t.busId].waiting).length;
  const notices = (board?.notices ?? []).filter((n) => isAdmin || !myRoute || !n.route_id || n.route_id === myRoute);

  return (
    <div className="page board">
      <div className="board-top no-print">
        <div className="stat"><strong>{trips.length}</strong>Trips</div>
        <div className="stat"><strong>{live}</strong>Live now</div>
        <div className="stat"><strong>{active.length - live}</strong>To start</div>
        <div className="stat"><strong>{trips.length - active.length}</strong>Finished</div>
        <div className="board-actions">
          {!isAdmin && (
            <select value={myRoute ?? ''} onChange={(e) => setMyRoute(Number(e.target.value) || null)} aria-label="My route">
              <option value="">All routes</option>
              {routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          )}
          {onNewTrip && <button onClick={onNewTrip}>+ New trip</button>}
          <button className="ghost" onClick={() => window.print()}>🖨 Print or save PDF</button>
        </div>
      </div>
      {error && <div className="error">{error}</div>}
      <Notices notices={notices} routes={routes} isAdmin={isAdmin} onError={setError} />
      <DayPicker day={day} onChange={setDay} />
      {!ofDay && !error && <p className="muted">Loading…</p>}
      {ofDay && !trips.length && <div className="empty"><strong>No trips on {dayTitle(day)}</strong><p className="muted">{day < today ? 'Choose another day above.' : 'The schedule appears here as soon as the admin creates a trip.'}</p></div>}
      {trips.length > 0 && (
        <>
          <PrintSchedule day={day} trips={trips} busById={busById} notices={notices} />
          <section className="board-day">
          <header><span>{org.name}</span><h2>Bus Schedule</h2><strong>{dayTitle(day)}</strong></header>
          {['all', 'regular', 'priority'].map((who) => {
            const group = trips.filter((t) => t.audience === who);
            return group.length > 0 && (
              <div key={who} role="table" aria-label={AUDIENCE[who] ? `For ${AUDIENCE[who]}` : 'For everyone'}>
                {AUDIENCE[who] && <h3>For {AUDIENCE[who]}</h3>}
                <div className="board-row board-head" role="row"><div role="columnheader">Route</div><div role="columnheader">Time &amp; stop</div><div className="board-bus"><div role="columnheader">Bus</div><div role="columnheader">Driver</div><div role="columnheader">Status</div></div></div>
                {blocks(group).map((b) => <Block key={b[0].id} trips={b} busById={busById} onShow={onMap} isAdmin={isAdmin} />)}
              </div>
            );
          })}
          </section>
        </>
      )}
    </div>
  );
}
