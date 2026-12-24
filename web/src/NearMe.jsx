import { fmtEta, fmtTime } from './api.js';
import { walkMinutes } from './near.js';

const distance = (m) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`);
const FAR_M = 3000; // further than this is not walking distance

/** The other routes around the rider, nearest first (the nearest stop is in the card above already), with the next bus at the stop and on the road in front. */
export default function NearMe({ where, routes, chosen, onChoose }) {
  const { here, error, picking, follow, choose } = where;
  return (
    <section className="near-me" aria-label="Other routes near me">
      <div className="smart-head">
        <strong>{routes.length ? 'Other routes near you' : 'Where you are'}</strong>
        <span className="near-actions">
          <button className="ghost small" onClick={follow}>◎ My location</button>
          <button className={`small ${picking ? '' : 'ghost'}`} onClick={choose}>👆 On map</button>
        </span>
      </div>
      {error && <div className="muted small">{error}</div>}
      {!here && !error && <div className="muted small">{picking ? 'Tap the map where you are.' : 'Finding you…'}</div>}
      {routes.map((r) => (
        <button key={r.key} className={`near-route${r.key === chosen ? ' on' : ''}`} style={{ '--route': r.color }} onClick={() => onChoose(r)}>
          <span className="near-name"><strong>{r.name}</strong>{r.outgoing && <em>from base</em>}</span>
          <span className={`near-time${r.atStop ? '' : ' none'}`}>{r.atStop ? fmtEta(r.atStop.seconds) : r.planned ? fmtTime(r.planned) : '—'}</span>
          <span className="muted small near-line">🚏 {r.stop.name} · {distance(r.walk)}{r.walk <= FAR_M && ` · ${walkMinutes(r.walk)} min walk`}</span>
          <span className="muted small near-line">
            🛣 Road {distance(r.roadWalk)} from you
            {r.atRoad ? <> · bus passes in <b>{fmtEta(r.atRoad.seconds)}</b></> : r.atStop ? '' : r.planned ? ' · planned time shown' : ' · no bus now'}
          </span>
        </button>
      ))}
    </section>
  );
}
