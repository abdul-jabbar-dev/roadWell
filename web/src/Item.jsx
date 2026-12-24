// The page of one thing: what it is connected to, with links both ways, what goes when it is deleted, and who changed it.
import { useEffect, useState } from 'react';
import { useLiveBuses } from './useLiveBuses.jsx';
import { useGet } from './useGet.js';
import { usePlace } from './place.jsx';
import Icon from './icons.jsx';
import Activity from './Activity.jsx';
import { KIND, To } from './links.jsx';
import { ChangeTrip, MoveTrip } from './TripChange.jsx';
import TripPath from './TripPath.jsx';
import TripBill from './TripBill.jsx';
import { useOrg } from './brand.js';
import { RouteRules, Regulars } from './Rules.jsx';
import { WhoSees, SeenBy } from './Sight.jsx';

/** What is deleted with it, and what only loses it. */
export function Consequences({ kind, id }) {
  const { data: x } = useGet(`/admin/links/${kind}/${id}`);
  if (!x) return <span className="muted">Looking what is connected to it…</span>;
  if (!x.onDelete.length && !x.onKeep.length) return <span className="muted">Nothing else is connected to it.</span>;
  return (
    <div className="consequences">
      {x.onDelete.length > 0 && <div><strong>Deleted with it</strong><ul>{x.onDelete.map((t) => <li key={t}>{t}</li>)}</ul></div>}
      {x.onKeep.length > 0 && <div><strong>Stays</strong><ul>{x.onKeep.map((t) => <li key={t}>{t}</li>)}</ul></div>}
    </div>
  );
}

export default function Item({ sub, go }) {
  const [kind, text] = (sub ?? '').split('-'), id = Number(text);
  const { list, routes, cargo } = useLiveBuses(), place = usePlace(), { costs } = useOrg();
  const { data: x, error, reload } = useGet(KIND[kind] && id ? `/admin/links/${kind}/${id}` : null);
  const { data: people } = useGet(kind === 'trip' ? '/admin/users' : null);
  const [dialog, setDialog] = useState(null);
  const live = kind === 'trip' ? list.find((b) => b.trip?.id === id) : null, route = kind === 'route' ? routes.find((r) => r.id === id) : null;
  const rev = live?.trip.rev ?? null; // someone got on, or a parcel was delivered
  useEffect(() => { reload(); }, [cargo, rev, reload]);
  if (!KIND[kind] || !id || error) return <div className="page wide-page"><div className="empty"><strong>Not found</strong><p className="muted">It was deleted, or it belongs to another branch.</p></div></div>;
  if (!x) return <p className="muted page">Loading…</p>;
  const [icon, word] = KIND[kind], [page] = KIND[kind];
  const movable = kind === 'trip' && x.groups.some((g) => ['Riders', 'Parcels'].includes(g.title));
  const groups = x.groups.filter((g) => !(route && g.title === 'Regular riders')); // they have their own box here
  return (
    <div className="page wide-page">
      <header className="head">
        <div><h1><Icon name={icon} size={22} /> {x.name}</h1><p>{word} · <button className="link" onClick={() => go(kind === 'type' ? 'transport/types' : page)}>All {kind === 'type' ? 'types' : page === 'transport' ? 'vehicles' : page}</button></p></div>
        {place.can('trips') && kind === 'trip' && <span className="row wrap">
          {live && x.seats && <button className="ghost" onClick={() => go(`trips/seats-${id}`)}>Seat map</button>}
          {movable && <button className="ghost" onClick={() => setDialog('move')}>Move riders or parcels</button>}
          {live && !x.instant && <button onClick={() => setDialog('change')}>Change vehicle or driver</button>}
        </span>}
      </header>
      <div className="connections">
        <div>
          {!groups.length && !x.instant && <section className="box"><p className="muted">Nothing is connected to it yet.</p></section>}
          {groups.map((g) => (
            <section className="box" key={g.title}>
              <h2>{g.title}{g.total > 1 && ` (${g.total})`}</h2>
              <div className="connected">{g.items.map((i, n) => <To key={`${i.kind}${i.id}${i.booking ?? n}`} kind={i.kind} id={i.id} className="connected-item">{KIND[i.kind] && <Icon name={KIND[i.kind][0]} />}<span><strong>{i.name}</strong>{i.more && <small>{i.more}</small>}</span>{i.tone && <i className={`dot-tone ${i.tone}`} aria-hidden="true" />}</To>)}</div>
              {g.total > g.items.length && <p className="muted small">The last {g.items.length} of {g.total}.</p>}
            </section>
          ))}
          {kind === 'trip' && costs && place.can('buses') && <TripBill key={id} id={id} />}
          {kind === 'trip' && <TripPath id={id} live={!!live} />}
          {route && <Regulars route={route} />}
        </div>
        <div>
          {x.facts.length > 0 && <section className="box"><h2>Details</h2><dl className="facts">{x.facts.map(([k, v], i) => <div key={i}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>}
          {route && <RouteRules route={route} />}
          {['route', 'bus', 'trip'].includes(kind) && <WhoSees key={sub} kind={kind} id={id} />}
          {kind === 'person' && x.facts.some(([k, v]) => k === 'Role' && /rider/i.test(v)) && <SeenBy key={sub} id={id} />}
          {['route', 'bus', 'person'].includes(kind) && <section className="box"><h2>If you delete it</h2><Consequences kind={kind} id={id} /></section>}
          <section className="box"><h2>Changes</h2><Activity key={sub} kind={kind} id={id} /></section>
        </div>
      </div>
      {dialog === 'change' && live && <ChangeTrip bus={live} drivers={(people ?? []).filter((u) => u.role === 'driver')} onClose={() => { setDialog(null); reload(); }} />}
      {dialog === 'move' && <MoveTrip tripId={id} name={live?.name} onClose={() => { setDialog(null); reload(); }} />}
    </div>
  );
}
