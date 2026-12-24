// Which riders see a route, a vehicle or a trip. Nothing has to be chosen: then every rider sees what carries people.
import { useState } from 'react';
import { api } from './api.js';
import { useGet } from './useGet.js';
import { usePlace } from './place.jsx';
import { useLiveBuses } from './useLiveBuses.jsx';
import { Check } from './Form.jsx';
import { To } from './links.jsx';
import { routeLinkOf } from './routeLink.js';
import ConfirmModal from './ConfirmModal.jsx';

const RIGHT = { route: 'routes', bus: 'buses', trip: 'trips' }, WORD = { route: 'route', bus: 'vehicle', trip: 'trip' };
const SAYS = [['show', 'Sees it'], ['hide', 'Does not see it']];
const MOST = 8;

/** Finds a rider by name, ID or email. */
function FindRider({ not, onPick }) {
  const { data: people } = useGet('/admin/users'), [text, setText] = useState(''), q = text.trim().toLowerCase();
  const found = q ? (people ?? []).filter((u) => u.role === 'rider' && u.status !== 'pending' && !not.includes(u.id) && [u.name, u.memberId, u.email].some((t) => t?.toLowerCase().includes(q))) : [];
  return (
    <div className="find-rider">
      <input type="search" placeholder="Add a rider: name, ID or email" aria-label="Add a rider: name, ID or email" value={text} onChange={(e) => setText(e.target.value)} />
      {found.slice(0, MOST).map((u) => <button type="button" key={u.id} className="ghost" onClick={() => { setText(''); onPick(u); }}><strong>{u.name}</strong><small>{[u.memberId, u.email].filter(Boolean).join(', ')}</small></button>)}
      {q && !found.length && <p className="muted small">No rider like this.</p>}
      {found.length > MOST && <p className="muted small">{found.length - MOST} more. Write a little more of the name.</p>}
    </div>
  );
}

/** The link that opens a private route: for a group that nobody wants to add one by one. */
function RouteLink({ id, link, edit, onChange }) {
  const [copied, setCopied] = useState(false), [ask, setAsk] = useState(null), [error, setError] = useState('');
  const set = async (on) => { setError(''); try { await api(`/admin/sight/route/${id}/link`, { method: 'PUT', body: { on } }); await onChange(); } catch (e) { setError(e.message); } setAsk(null); };
  const copy = () => navigator.clipboard?.writeText(routeLinkOf(link)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }).catch(() => {});
  if (!link && !edit) return null;
  return (
    <div className="route-link">
      <strong>Link of this route</strong>
      {error && <div className="error" role="alert">{error}</div>}
      <p className="muted small">{link ? 'A rider who opens it sees this route from then on. Somebody new must still be let in by you.' : 'Send one link to a whole group, instead of adding each rider here.'}</p>
      {link ? <>
        <input readOnly aria-label="Link of this route" value={routeLinkOf(link)} onFocus={(e) => e.target.select()} />
        <div className="row wrap"><button type="button" onClick={copy}>{copied ? 'Copied' : 'Copy link'}</button>{edit && <><button type="button" className="ghost" onClick={() => setAsk('new')}>New link</button><button type="button" className="ghost" onClick={() => setAsk('off')}>Turn off</button></>}</div>
      </> : <button type="button" className="ghost" onClick={() => set(true)}>Make a link</button>}
      <ConfirmModal open={!!ask} title={ask === 'new' ? 'Make a new link?' : 'Turn the link off?'} danger={false} confirmText={ask === 'new' ? 'Make a new link' : 'Turn off'} message="The old link stops working at once. Who sees the route already keeps it." onCancel={() => setAsk(null)} onConfirm={() => set(ask === 'new')} />
    </div>
  );
}

const OTHERS = { route: [['all', 'Open to all'], ['none', 'Private']] }, OTHER = [['all', 'Every rider'], ['none', 'Only chosen riders']];
const ruleBody = ({ others, hideNew, people }, was) => ({ others, hideNew, show: people.filter((p) => p.says === 'show').map((p) => p.id), hide: people.filter((p) => p.says === 'hide').map((p) => p.id), knew: was.people.map((p) => p.id) });

/** In the settings: every route, open to all riders or private. */
export function RoutesSeen() {
  const { can } = usePlace(), { data, error, setError, reload } = useGet('/admin/sight/routes'), [busy, setBusy] = useState(null), edit = can('routes');
  const set = async (id, others) => {
    setBusy(id); setError('');
    try { const p = `/admin/sight/route/${id}`, was = await api(p); await api(p, { method: 'PUT', body: ruleBody({ ...was, others }, was) }); await reload(); } catch (e) { setError(e.message); }
    setBusy(null);
  };
  if (!data?.length) return null;
  const say = (r) => (r.others === 'all' ? 'Every rider sees it' : `${r.chosen ? `${r.chosen} ${r.chosen === 1 ? 'rider sees' : 'riders see'} it` : 'No rider sees it yet'}${r.link ? ', and who opens its link' : ''}`);
  return (
    <section className="box">
      <h2>Who sees which route</h2>
      <p className="muted">Open to all: every rider of your organization. Private: only riders you choose, or who have the link of the route. Press a route to choose riders or to get its link.</p>
      {error && <div className="error" role="alert">{error}</div>}
      {data.map((r) => (
        <div className="need rider-line" key={r.id}>
          <div><To kind="route" id={r.id}><strong>{r.name}</strong></To><span>{say(r)}</span></div>
          <select aria-label={`Who sees ${r.name}`} disabled={!edit || busy != null} value={r.others} onChange={(e) => set(r.id, e.target.value)}>{OTHERS.route.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        </div>
      ))}
    </section>
  );
}

/** On the page of a route, vehicle or trip. */
export function WhoSees({ kind, id }) {
  const { can } = usePlace(), { data, error, setError, reload } = useGet(`/admin/sight/${kind}/${id}`), edit = can(RIGHT[kind]);
  if (!data) return error ? <section className="box"><h2>Who sees it</h2><p className="muted small">{error}</p></section> : null;
  const { goods, others, hideNew, people } = data, only = goods || others === 'none', word = WORD[kind];
  const save = async (more) => {
    const next = { ...data, ...more };
    setError('');
    try { await api(`/admin/sight/${kind}/${id}`, { method: 'PUT', body: ruleBody(next, data) }); await reload(); } catch (e) { setError(e.message); }
  };
  return (
    <section className="box">
      <h2>Who sees it</h2>
      {error && <div className="error" role="alert">{error}</div>}
      {goods
        ? <p className="muted">Riders do not see parcels. Choose a rider to show {kind === 'trip' ? 'this trip' : `the parcel trips of this ${word}`} to them: only the way and the times.</p>
        : <>
          <div className="seg" role="group" aria-label="Who sees it">{(OTHERS[kind] ?? OTHER).map(([k, t]) => <button key={k} type="button" disabled={!edit} className={others === k ? 'on' : ''} aria-pressed={others === k} onClick={() => save({ others: k })}>{t}</button>)}</div>
          {!only && <Check checked={hideNew} disabled={!edit} onChange={(e) => save({ hideNew: e.target.checked })}>Hide from new riders</Check>}
          <p className="muted small">{only ? people.some((p) => p.says === 'show') ? `Only the riders below see this ${word}.` : 'Nobody is chosen yet, so no rider sees it.' : hideNew ? 'Who joins from now on does not see it, until you add them here or switch this off.' : `Add a rider here to hide this ${word} from them.`}</p>
        </>}
      {kind === 'route' && !goods && (only || data.link) && <RouteLink id={id} link={data.link} edit={edit} onChange={reload} />}
      {people.map((p) => (
        <div className="need rider-line" key={p.id}>
          <div><To kind="person" id={p.id}><strong>{p.name}</strong></To><span>{p.memberId ?? p.email}</span></div>
          <select aria-label={`What ${p.name} sees`} disabled={!edit} value={p.says} onChange={(e) => save({ people: people.map((x) => (x.id === p.id ? { ...x, says: e.target.value } : x)) })}>{SAYS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
          {edit && <button className="ghost small" aria-label={`Remove ${p.name}`} onClick={() => save({ people: people.filter((x) => x.id !== p.id) })}>✕</button>}
        </div>
      ))}
      {edit && <FindRider not={people.map((p) => p.id)} onPick={(u) => save({ people: [...people, { id: u.id, says: only || hideNew ? 'show' : 'hide' }] })} />}
    </section>
  );
}

/** On the page of a rider: what is shown to them or hidden from them in particular. */
export function SeenBy({ id }) {
  const { can } = usePlace(), { routes, list } = useLiveBuses(), { data, error, setError, reload } = useGet(`/admin/sight/person/${id}`);
  if (!data) return null;
  const save = async (kind, ref, says) => { setError(''); try { await api(`/admin/sight/person/${id}`, { method: 'PUT', body: { kind, ref_id: ref, says } }); await reload(); } catch (e) { setError(e.message); } };
  const has = (kind, ref) => data.things.some((t) => t.kind === kind && t.id === ref);
  const add = (label, kind, items, says) => { const free = items.filter((x) => !has(kind, x.id)); return can(RIGHT[kind]) && free.length > 0 && <label>{label}<select value="" onChange={(e) => save(kind, Number(e.target.value), says)}><option value="">Choose…</option>{free.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>; };
  return (
    <section className="box">
      <h2>What this rider sees</h2>
      {error && <div className="error" role="alert">{error}</div>}
      <p className="muted small">{data.things.length ? 'Everything else is as for every rider.' : 'The same as every rider: all routes and buses, and no parcels.'}</p>
      {data.things.map((t) => (
        <div className="need rider-line" key={`${t.kind}${t.id}`}>
          <div><To kind={t.kind} id={t.id}><strong>{t.name}</strong></To><span>{t.goods ? 'Parcels' : t.kind === 'bus' ? 'Vehicle' : t.kind === 'route' ? 'Route' : 'Trip'}</span></div>
          <select aria-label={t.name} disabled={!can(RIGHT[t.kind])} value={t.says} onChange={(e) => save(t.kind, t.id, e.target.value)}>{SAYS.map(([k, w]) => <option key={k} value={k}>{w}</option>)}</select>
          {can(RIGHT[t.kind]) && <button className="ghost small" aria-label={`Remove ${t.name}`} onClick={() => save(t.kind, t.id, null)}>✕</button>}
        </div>
      ))}
      {add('Show a parcel trip', 'trip', data.trips, 'show')}
      {add('Show or hide a route', 'route', routes, 'hide')}
      {add('Show or hide a vehicle', 'bus', list.filter((b) => !b.guest).map((b) => ({ id: b.busId, name: b.name })), 'hide')}
    </section>
  );
}
