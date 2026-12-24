// The last bit on foot, two ways, on the rider's map. "Straight": as the crow flies, for somebody who crosses the road right
// there; worked out in this browser. "Real": along streets, bridges and crossings; asked for only by a press.
import { useState } from 'react';
import { api, fmtEta } from './api.js';
import { metres, walkMinutes, wayLeft } from './near.js';

const KEY = 'routewell.cross', WALKED_M = 3000;
const point = ({ lat, lng }) => ({ lat, lng });

/** { real, left, path, ask(), straight() }; null when there is nothing to walk. `to`: the stop, or the point of the road beside the rider. */
export function useCross(here, to) {
  const [real, setReal] = useState(() => localStorage.getItem(KEY) === 'real'), [way, setWay] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  if (!here || !to || metres(here, to) > WALKED_M) return null;
  const choose = (on) => { setReal(on); localStorage.setItem(KEY, on ? 'real' : 'straight'); setError(''); };
  const left = real ? wayLeft(way, here, to) : null;
  async function ask() {
    choose(true);
    if (busy || (way && wayLeft(way, here, to) && metres(way.from, here) < 30)) return;
    setBusy(true);
    try { setWay({ ...(await api('/walk', { method: 'POST', body: { from: point(here), to: point(to) } })), from: point(here), to: point(to), at: Date.now() }); } catch (e) { setError(e.message); }
    setBusy(false);
  }
  return { real, left, busy, error, ask, straight: () => choose(false), meters: Math.round(metres(here, to)), path: !real ? [[here.lat, here.lng], [to.lat, to.lng]] : left ? [...way.path, [to.lat, to.lng]] : null };
}

/** `bus`: seconds until it is there. */
export default function Cross({ cross, bus }) {
  const { real, left, busy, error, meters } = cross, m = real ? left?.meters : meters, minutes = real ? left?.minutes : walkMinutes(meters);
  return (
    <div className="cross">
      <div className="cross-two" role="group" aria-label="The way on foot">
        <button aria-pressed={!real} onClick={cross.straight}>Straight across</button>
        <button aria-pressed={real} onClick={cross.ask}>Real way</button>
      </div>
      {minutes != null && <div><strong>{minutes ? `${minutes} min walk` : 'You are there'}</strong>{minutes > 0 && <span className="muted">, {m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`}</span>}{bus != null && <span> • Bus: {fmtEta(bus)}</span>}</div>}
      {!real ? <small>Counted straight across the road. For the safe way, see the real way.</small> : left ? <small>By streets, bridges and crossings</small> : error || busy ? <small>{busy ? 'Looking for the way…' : error}</small> : <button className="ghost small" onClick={cross.ask}>Press here to see the real way</button>}
    </div>
  );
}
