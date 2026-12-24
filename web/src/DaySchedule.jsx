// One day of the schedule: what leaves when, with which bus and driver, and what still needs somebody.
// A phone gets a departure board, a wide screen a lane for each bus, where a free hour can be seen.
import { useEffect, useRef, useState } from 'react';
import { api, fmtTime } from './api.js';
import { usePlace } from './place.jsx';
import { useLiveBuses } from './useLiveBuses.jsx';
import { useGet } from './useGet.js';
import { usePhone } from './usePhone.js';
import { dayOf, dayTitle, shiftDay } from './DayPicker.jsx';
import { Field, Form } from './Form.jsx';
import { To } from './links.jsx';
import Modal from './Modal.jsx';
import { RemindCard } from './RemindMe.jsx';
import { OFFICE_REMIND } from './officeWords.js';

const MIN = 60_000, HOUR = 60 * MIN, LATE = 5 * MIN;
const ENDED = { driver: 'Ended early', admin: 'Ended by the office', idle: 'Did not begin', silent: 'Ended by itself', parked: 'Ended by itself' };

const away = (ms) => { const m = Math.max(0, Math.round(ms / MIN)); return m < 1 ? 'now' : m < 60 ? `in ${m} min` : `in ${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
const long = (ms) => { const m = Math.round(ms / MIN); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
const gone = (r) => ['over', 'missed', 'skipped'].includes(r.state);
/** What needs somebody, as [what is wrong, what to press]. A day further on may still have nobody: that is chosen later. */
function need(r, now) {
  if (r.problem) return [r.problem.text, { bus: 'Choose a bus', driver: 'Choose a driver', broken: 'Choose another bus', missed: 'Send a bus now' }[r.problem.kind] ?? 'Change'];
  return r.state === 'ready' && now > r.from + 10 * MIN ? [`${r.driverName ?? 'The driver'} has not started`, 'See the trip'] : null;
}
/** The state in a few words, and its colour. Nothing to say when all is as planned. */
function stateOf(r, now) {
  if (r.state === 'running') return r.due && r.to > r.due + LATE ? ['wait', `${long(r.to - r.due)} late`] : ['ok', 'On the road'];
  if (r.state === 'ready') return ['wait', 'Waiting for the driver'];
  if (r.state === 'over') return ['done', ENDED[r.reason] ?? 'Arrived'];
  if (r.state === 'skipped') return ['done', 'Skipped'];
  if (r.state === 'missed') return ['bad', 'Did not start'];
  return need(r, now) ? ['bad', ''] : ['plan', ''];
}

export default function DaySchedule({ go, onMap, onTrip }) {
  const place = usePlace(), edit = place.can('trips'), phone = usePhone();
  const { fleet, routes, list } = useLiveBuses();
  const [day, setDay] = useState(() => dayOf(Date.now())), [open, setOpen] = useState(null), [said, setSaid] = useState(''), [all, setAll] = useState(false);
  const { data, error, setError, reload } = useGet(`/admin/day?date=${day}${place.id === 'all' ? '' : `&branch=${place.id}`}`, MIN);
  const people = useGet(edit ? '/admin/users' : null).data ?? [];
  const strip = useRef([]);
  if (data) strip.current = data.days;
  const now = Date.now(), today = dayOf(now), items = data?.items ?? [];
  const routeName = (r) => routes.find((x) => x.id === r.routeId)?.name;
  const title = (r) => (r.name ?? routeName(r) ?? 'Trip').replace(`, ${fmtTime(r.from)}`, '');
  const needs = items.map((r) => [r, need(r, now)]).filter(([, n]) => n);
  const next = day === today ? items.find((r) => !gone(r) && r.state !== 'running' && r.leaves > now) : null;
  const act = (r, kind) => (kind === 'missed' ? onTrip({ route: r.routeId, direction: r.direction }) : setOpen(r));
  const shared = { items, title, now, next, onOpen: setOpen, today: day === today };

  return (
    <div className="page wide-page day-plan">
      <header className="head"><div><h1>{day === today ? 'Today' : dayTitle(day).split(',')[0]}</h1><p className="hint">{data ? summary(items, now, day === today) : 'Loading…'}</p></div>{edit && !phone && <button disabled={!routes.length} onClick={() => go('schedules/new')}>New schedule</button>}</header>
      <div className="day-strip" role="group" aria-label="Day">
        {(strip.current.length ? strip.current : Array.from({ length: 7 }, (_, i) => ({ date: shiftDay(today, i) }))).map((d) => (
          <button key={d.date} aria-pressed={d.date === day} onClick={() => { setDay(d.date); setSaid(''); }} aria-label={`${dayTitle(d.date)}${d.trips == null ? '' : `, ${d.trips} trips to come`}${d.problems ? `, ${d.problems} need somebody` : ''}`}>
            <span>{d.date === today ? 'Today' : new Date(`${d.date}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short' })}</span><strong>{Number(d.date.slice(8))}</strong><small>{d.trips ?? ' '}{d.problems > 0 && <i />}</small>
          </button>
        ))}
      </div>
      {error && <div className="error" role="alert">{error}</div>}
      {said && <div className="day-said" role="status">{said}</div>}
      {needs.length > 0 && (
        <section className="day-needs">
          <h2>{needs.length === 1 ? 'One trip needs you' : `${needs.length} trips need you`}</h2>
          {(all ? needs : needs.slice(0, 3)).map(([r, [text, press]]) => (
            <button key={r.key} disabled={!edit} onClick={() => act(r, r.problem?.kind)}><time>{fmtTime(r.from)}</time><span><strong>{title(r)}</strong><span>{text}</span></span>{edit && <em>{press}</em>}</button>
          ))}
          {needs.length > 3 && <button className="link" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${needs.length}`}</button>}
        </section>
      )}
      {edit && <RemindCard w={OFFICE_REMIND} />}
      {data && !items.length && <p className="day-empty">{strip.current.some((d) => d.trips) ? 'Nothing leaves on this day.' : 'No trip is planned. Make a schedule for every trip that repeats, and it starts by itself.'}{edit && phone && routes.length > 0 && !strip.current.some((d) => d.trips) && <button onClick={() => go('schedules/new')}>New schedule</button>}</p>}
      {items.length > 0 && (phone ? <Board {...shared} /> : <Lanes {...shared} />)}
      {open && <One r={open} items={items} title={title(open)} route={routeName(open)} buses={fleet} edit={edit} now={now} live={list.find((b) => b.trip?.id === open.tripId)}
        drivers={people.filter((u) => u.role === 'driver' && u.status === 'active' && (u.branchId == null || place.inPlace(u.branchId)))} go={go} onMap={onMap} onClose={() => setOpen(null)}
        onDone={async (text) => { setOpen(null); setSaid(text ?? ''); setError(''); await reload(); }} />}
    </div>
  );
}

function summary(items, now, today) {
  const n = (k, one, many) => (k ? `${k} ${k === 1 ? one : many}` : null), road = items.filter((r) => ['running', 'ready'].includes(r.state)).length, left = items.filter((r) => ['waiting', 'planned'].includes(r.state)).length;
  return [n(left, today ? 'trip to come' : 'trip', today ? 'trips to come' : 'trips'), n(road, 'on the road', 'on the road'), n(items.filter((r) => r.state === 'over').length, 'done', 'done')].filter(Boolean).join(', ') || (today ? 'Nothing more today' : 'No trips');
}
const who = (r) => (r.busName || r.driverName || r.state !== 'planned' ? [r.busName ?? 'No bus yet', r.driverName ?? 'no driver yet'].join(', ') : 'Bus and driver are chosen later');

/** The phone: departures one below the other, and where the day is now. What is over folds away. */
function Board({ items, title, now, next, onOpen, today }) {
  const before = today ? items.filter((r) => gone(r) && r.from <= now) : [], rest = items.filter((r) => !before.includes(r));
  const at = today ? rest.findIndex((r) => r.leaves > now) : -1;
  const row = (r) => {
    const [tone, text] = stateOf(r, now), late = r.leaves - r.from >= LATE && !gone(r), first = r === next;
    return (
      <li key={r.key} className={`${tone}${first ? ' next' : ''}${gone(r) ? ' gone' : ''}`}>
        <button onClick={() => onOpen(r)}>
          <time>{fmtTime(r.from)}</time><u aria-hidden="true" />
          <span><strong>{title(r)}</strong><span>{who(r)}</span>
            {late ? <em className="low">leaves at about {fmtTime(r.leaves)}</em> : first ? <em>{away(r.leaves - now)}</em> : text ? <em>{text}{r.state === 'running' && r.to ? `, there at about ${fmtTime(r.to)}` : ''}</em> : null}</span>
        </button>
      </li>
    );
  };
  return (
    <>
      {before.length > 0 && <details className="day-before"><summary>Earlier today: {before.length}</summary><ol className="day-board">{before.map(row)}</ol></details>}
      <ol className="day-board">
        {rest.flatMap((r, i) => [i === at && at > 0 && <li key="now" className="day-now"><time>{fmtTime(now)}</time><u aria-hidden="true" /><span>now</span></li>, row(r)])}
      </ol>
    </>
  );
}

/** A wide screen: a lane for each bus. What has no bus yet stands on top; two trips at once get a lane each, so none hides another. */
function Lanes({ items, title, now, next, onOpen, today }) {
  const box = useRef(null), HEAD = 168;
  const shown = items.filter((r) => r.state !== 'skipped'), end = (r) => Math.max(r.to ?? 0, r.leaves + 20 * MIN);
  const hour = (ms, up) => { const d = new Date(ms); if (up && (d.getMinutes() || d.getSeconds())) d.setHours(d.getHours() + 1); return d.setMinutes(0, 0, 0); };
  const from = hour(Math.min(...items.map((r) => r.from), today ? now : Infinity)), to = Math.max(hour(Math.max(...items.map(end)), true), from + 8 * HOUR), hours = Math.ceil((to - from) / HOUR);
  const x = (ms) => `${(100 * (ms - from)) / (hours * HOUR)}%`;
  const lanes = [];
  for (const r of shown) {
    const lane = lanes.find((l) => l.bus === (r.busId ?? null) && end(l.trips.at(-1)) <= r.leaves);
    if (lane) lane.trips.push(r); else lanes.push({ bus: r.busId ?? null, name: r.busName, trips: [r] });
  }
  lanes.sort((a, b) => (a.bus == null ? 0 : 1) - (b.bus == null ? 0 : 1) || (a.name ?? '').localeCompare(b.name ?? '', undefined, { numeric: true }));
  // The present hour comes into sight once.
  useEffect(() => { const el = box.current; if (el && today) el.scrollLeft = ((now - from) / (hours * HOUR)) * (el.scrollWidth - HEAD) - el.clientWidth / 3; }, [today]); // eslint-disable-line
  return (
    <>
      <div className="day-lanes" ref={box} style={{ '--hours': hours }}>
        <div className="dl-row dl-hours"><span /><div>{Array.from({ length: hours }, (_, i) => (!today || Math.abs(from + i * HOUR + 15 * MIN - now) > 30 * MIN) && <span key={i} style={{ left: `${(100 * i) / hours}%` }}>{fmtTime(from + i * HOUR).replace(':00', '')}</span>)}{today && now > from && now < to && <b style={{ left: x(now) }}>{fmtTime(now)}</b>}</div></div>
        {lanes.map((l, i) => (
          <div key={`${l.bus}-${i}`} className="dl-row">
            <strong className={l.bus == null ? 'low' : undefined}>{l.bus == null ? 'No bus yet' : lanes[i - 1]?.bus === l.bus ? '' : l.name}</strong>
            <div>
              {today && now > from && now < to && <i className="dl-now" style={{ left: x(now) }} />}
              {l.trips.map((r) => {
                const [tone, text] = stateOf(r, now), sorry = need(r, now), about = `${title(r)}, ${fmtTime(r.from)} to ${fmtTime(r.to)}, ${who(r)}${sorry ? `: ${sorry[0]}` : text ? `: ${text}` : ''}`;
                return <button key={r.key} className={`${tone}${r === next ? ' next' : ''}`} style={{ left: x(r.leaves), width: x(from + end(r) - r.leaves) }} title={about} aria-label={about} onClick={() => onOpen(r)}>{end(r) - r.leaves >= 45 * MIN && <><strong>{fmtTime(r.leaves)}</strong><span>{title(r)}</span><small>{sorry ? sorry[0] : r.driverName ?? ''}</small></>}</button>;
              })}
            </div>
          </div>
        ))}
      </div>
      {items.length > shown.length && <p className="muted">Skipped: {items.filter((r) => !shown.includes(r)).map((r, i) => <span key={r.key}>{i > 0 && ', '}<button className="link" onClick={() => onOpen(r)}>{title(r)}, {fmtTime(r.from)}</button></span>)}</p>}
    </>
  );
}

/** One departure: what is known, and what can be changed for this day only. */
function One({ r, items, title, route, buses, drivers, edit, now, live, go, onMap, onClose, onDone }) {
  const [f, setF] = useState({ bus: r.busId ?? '', driver: r.driverId ?? '' }), [failed, setFailed] = useState('');
  const day = dayOf(r.from) === dayOf(now) ? 'today' : dayTitle(dayOf(r.from)).split(' ').slice(0, 3).join(' '), change = edit && r.runId && !r.tripId && ['waiting', 'skipped'].includes(r.state) && r.from > now - HOUR;
  const patch = async (body, text) => { const x = await api(`/admin/runs/${r.runId}`, { method: 'PATCH', body }); await onDone(x.warning ?? text); };
  const save = () => patch({ ...(Number(f.bus) !== (r.busId ?? 0) && { bus_id: Number(f.bus) || null }), ...(Number(f.driver) !== (r.driverId ?? 0) && { driver_id: Number(f.driver) || null }) }, `${title} is changed for this day.`);
  const flip = async (state) => { try { await patch({ state }, state === 'skipped' ? `${title} does not drive this day.` : `${title} drives after all.`); } catch (e) { setFailed(e.message); } };
  // What else they do at that time, so that nobody has to try it out. The server has the last word.
  const busy = (key, id) => { const o = items.find((x) => x.key !== r.key && x[key] === id && !gone(x) && x.leaves < r.to && x.to > r.leaves); return o ? ` (on the road until ${fmtTime(o.to)})` : ''; };
  const facts = [[!title.startsWith(route) && route, r.direction === 'outgoing' ? 'From the base' : 'To the base'].filter(Boolean).join(', '), `${fmtTime(r.leaves)} to about ${fmtTime(r.to)}, ${long(r.to - r.leaves)}`];
  return (
    <Modal title={title} lead={`${fmtTime(r.from)}, ${day}`} onClose={onClose}>
      <div className="day-one">
        <p>{facts[0]}<br />{facts[1]}</p>
        {r.problem && <p className="low" role="alert">{r.problem.text}.</p>}
        {!change && <p><strong>{who(r)}</strong>{stateOf(r, now)[1] && <span className="block muted">{stateOf(r, now)[1]}</span>}</p>}
        {r.state === 'planned' && <p className="muted">Bus and driver can be changed for one day from 12 hours before it leaves.</p>}
        {failed && <div className="error" role="alert">{failed}</div>}
        {(r.tripId || (r.planId && edit)) && <p className="day-links">
          {live && <button className="link" onClick={() => onMap({ busId: r.busId, routeId: r.routeId, active: true })}>Show on the map</button>}
          {r.tripId && <To kind="trip" id={r.tripId}>Open the trip</To>}
          {change && <button className="link" onClick={() => flip(r.state === 'skipped' ? 'waiting' : 'skipped')}>{r.state === 'skipped' ? 'Drive after all' : 'Skip this day'}</button>}
          {r.planId && edit && <button className="link" onClick={() => go(`schedules/plan-${r.planId}`)}>Change the schedule</button>}
        </p>}
      </div>
      {change && r.state === 'waiting' && (
        <Form onSave={save} submit="Save for this day" saving="Saving…">
          <Field label="Bus"><select value={f.bus} onChange={(e) => setF({ ...f, bus: e.target.value })}><option value="">Choose a bus</option>{buses.map((b) => <option key={b.busId} value={b.busId}>{b.name}{b.status === 'broken' ? ' (broken)' : busy('busId', b.busId)}</option>)}</select></Field>
          <Field label="Driver"><select value={f.driver} onChange={(e) => setF({ ...f, driver: e.target.value })}><option value="">Choose a driver</option>{drivers.map((u) => <option key={u.id} value={u.id}>{u.name}{busy('driverId', u.id)}</option>)}</select></Field>
        </Form>
      )}
    </Modal>
  );
}
