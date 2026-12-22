import { useLiveBuses } from './useLiveBuses.jsx';

/** For the driver and the admin: where students are waiting right now. */
export default function WaitingList({ routeId }) {
  const { routes, waiting } = useLiveBuses();
  const rows = routes.filter((r) => !routeId || r.id === routeId)
    .flatMap((r) => r.stops.filter((s) => waiting[s.id]).map((s) => ({ ...s, route: r.name, count: waiting[s.id] })));
  if (!rows.length) return null;
  return (
    <div className="waiting-list">
      <strong>🙋 Students waiting</strong>
      {rows.map((s) => <div key={s.id}><span>{s.name}{!routeId && <em> · {s.route}</em>}</span><b>{s.count}</b></div>)}
    </div>
  );
}
