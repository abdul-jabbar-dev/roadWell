import Table from './Table.jsx';
import { useLiveBuses } from './useLiveBuses.jsx';

export const routeColumns = [
  { key: 'name', label: 'Route', cell: (r) => <><i className="dot" style={{ background: r.color }} /> <strong>{r.name}</strong></> },
  { key: 'from', label: 'Depot', value: (r) => r.stops[0]?.name },
  { key: 'to', label: 'End', value: (r) => (r.stops.length > 1 ? r.stops.at(-1).name : null) },
  { key: 'count', label: 'Stops', value: (r) => r.stops.length },
  { key: 'names', label: 'On the way', value: (r) => r.stops.map((s) => s.name).join(', '), cell: (r) => <span className="muted small">{r.stops.slice(1, -1).map((s) => s.name).join(', ') || '—'}</span>, className: 'names' },
  { key: 'km', label: 'Distance', value: (r) => r.estimate?.meters ?? null, cell: (r) => (r.estimate?.meters ? `${(r.estimate.meters / 1000).toFixed(1)} km` : '—') },
  { key: 'min', label: 'Usual time', value: (r) => r.estimate?.seconds ?? null, cell: (r) => (r.estimate?.seconds ? `${Math.round(r.estimate.seconds / 60)} min` : '—') },
];

export default function Timetable() {
  const { routes } = useLiveBuses();
  return (
    <div className="page wide-page">
      <h2 className="page-title">Routes</h2>
      <Table rows={routes} columns={routeColumns} rowKey={(r) => r.id} search="Search a route or stop" empty="No routes yet."
        detail={(r) => <ol className="stop-list">{r.stops.map((s) => <li key={s.id}>{s.name}</li>)}</ol>} />
    </div>
  );
}
