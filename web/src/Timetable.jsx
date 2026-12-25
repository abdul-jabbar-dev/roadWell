import Table from './Table.jsx';
import { useLiveSteady } from './useLiveBuses.jsx';

export const routeColumns = [
  { key: 'name', label: 'Route', cell: (r) => <><i className="dot" style={{ background: r.color }} /> <strong>{r.name}</strong></> },
  { key: 'from', label: 'Depot', wide: true, short: (r) => (r.stops.length > 1 ? `${r.stops[0].name} → ${r.stops.at(-1).name}` : r.stops[0]?.name), value: (r) => r.stops[0]?.name },
  { key: 'to', label: 'End', wide: true, value: (r) => (r.stops.length > 1 ? r.stops.at(-1).name : null) },
  { key: 'count', label: 'Stops', wide: true, short: (r) => `${r.stops.length} ${r.stops.length === 1 ? 'stop' : 'stops'}`, value: (r) => r.stops.length },
  { key: 'names', label: 'On the way', value: (r) => r.stops.map((s) => s.name).join(', '), cell: (r) => (r.stops.length > 2 ? <span className="muted small">{r.stops.slice(1, -1).map((s) => s.name).join(', ')}</span> : '—'), className: 'names' },
  { key: 'km', label: 'Distance', value: (r) => r.estimate?.meters ?? null, cell: (r) => (r.estimate?.meters ? `${(r.estimate.meters / 1000).toFixed(1)} km` : '—') },
  { key: 'min', label: 'Usual time', value: (r) => r.estimate?.seconds ?? null, cell: (r) => (r.estimate?.seconds ? `${Math.round(r.estimate.seconds / 60)} min` : '—') },
];
export const routePhone = { title: 'name', end: 'min', line: ['from', 'count'] };
const ownColumns = routeColumns.map((c) => (c.key === 'names' ? { ...c, wide: true } : c)); // the opened row lists the stops

export default function Timetable() {
  const { routes } = useLiveSteady();
  return (
    <div className="page wide-page">
      <h2 className="page-title">Routes</h2>
      <Table rows={routes} columns={ownColumns} phone={routePhone} rowKey={(r) => r.id} search="Search a route or stop" empty="No routes yet."
        detail={(r) => <ol className="stop-list">{r.stops.map((s) => <li key={s.id}>{s.name}</li>)}</ol>} />
    </div>
  );
}
