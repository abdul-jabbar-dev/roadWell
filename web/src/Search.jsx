import { useEffect, useMemo, useState } from 'react';
import { api } from './api.js';
import { usePlace } from './place.jsx';
import { useLiveBuses } from './useLiveBuses.jsx';
import Modal from './Modal.jsx';

const LIMIT = 12;

/** Ctrl K: go to a page, a branch, a bus, a route or a person by typing a part of its name. */
export default function Search({ pages, go, enter, onMap, onClose }) {
  const place = usePlace();
  const { list, routes } = useLiveBuses();
  const [people, setPeople] = useState([]);
  const [text, setText] = useState('');
  const [at, setAt] = useState(0);
  useEffect(() => { api('/admin/users').then(setPeople).catch(() => {}); }, []);
  const all = useMemo(() => [
    ...pages.map((p) => ({ key: `p${p.id}`, kind: 'Page', name: p.label, run: () => go(p.id) })),
    ...place.branches.map((b) => ({ key: `b${b.id}`, kind: 'Branch', name: b.name, more: b.code, run: () => enter(b.id) })),
    ...list.map((b) => ({ key: `v${b.busId}`, kind: 'Bus', name: b.name, more: b.plate, run: () => onMap(b) })),
    ...routes.map((r) => ({ key: `r${r.id}`, kind: 'Route', name: r.name, more: r.stops.map((s) => s.name).join(', '), run: () => onMap({ routeId: r.id }) })),
    ...(place.can('people') ? people.filter((u) => place.inPlace(u.branchId) && u.role !== 'admin').map((u) => ({ key: `u${u.id}`, kind: u.role === 'driver' ? 'Driver' : 'Rider', name: u.name, more: [u.phone, u.email].filter(Boolean).join(' '), run: () => go(`item/person-${u.id}`) })) : []),
  ], [pages, place, list, routes, people]); // eslint-disable-line
  const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = all.filter((x) => { const s = `${x.name} ${x.more ?? ''} ${x.kind}`.toLowerCase(); return words.every((w) => s.includes(w)); }).slice(0, LIMIT);
  const pick = (x) => { if (x) { onClose(); x.run(); } };
  const key = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((n) => Math.max(0, Math.min(found.length - 1, n + (e.key === 'ArrowDown' ? 1 : -1)))); }
    if (e.key === 'Enter') { e.preventDefault(); pick(found[at]); }
  };
  return (
    <Modal title="Search" onClose={onClose}>
      <input type="search" autoFocus placeholder="Bus, route, branch, person or page" aria-label="Search" value={text} onChange={(e) => { setText(e.target.value); setAt(0); }} onKeyDown={key} />
      <div className="found">{found.map((x, i) => <button key={x.key} className={i === at ? 'on' : ''} onMouseEnter={() => setAt(i)} onClick={() => pick(x)}><strong>{x.name}</strong><span>{x.more}</span><small>{x.kind}</small></button>)}</div>
      {!found.length && <p className="muted">Nothing matches.</p>}
    </Modal>
  );
}
