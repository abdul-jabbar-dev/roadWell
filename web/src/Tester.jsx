import { useEffect, useState } from 'react';
import { api } from './api.js';
import { tester, useTester } from './tester.js';

const MODES = [['route', 'Route'], ['drawn', 'Drawn'], ['straight', 'Straight']];
const km = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);

/** The debug driver's panel: choose any bus and route, and drive it with made-up GPS. */
export default function Tester({ line, stops, buses, tripId, onStarted }) {
  const t = useTester();
  const [routes, setRoutes] = useState([]);
  const [ride, setRide] = useState({ route: '', bus: '', direction: 'incoming' });
  const [lat, setLat] = useState(''), [lng, setLng] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { api('/routes').then(setRoutes).catch(() => {}); }, []);
  useEffect(() => { tester.route(line ?? [], stops ?? []); }, [line, stops]);
  const point = () => { const [a, b] = [Number(lat), Number(lng)]; return lat && lng && Number.isFinite(a) && Number.isFinite(b) ? [a, b] : null; };
  const length = t.drawn.cum.at(-1);

  async function startRide() {
    setError('');
    try { await api('/driver/trips', { method: 'POST', body: { route_id: Number(ride.route), bus_id: Number(ride.bus), direction: ride.direction } }); onStarted?.(); } catch (e) { setError(e.message); }
  }

  return (
    <div className="summary tester">
      <label className="row-between"><strong>🛠 Tester mode</strong>
        <input type="checkbox" checked={t.on} onChange={(e) => tester.enable(e.target.checked)} aria-label="Tester mode" />
      </label>
      <span className="muted small">Made-up GPS. The real GPS is ignored while it is on. Debug driver only.</span>
      {t.on && (
        <>
          {!tripId && (
            <div className="tester-grid">
              <strong className="small">Start any trip on any bus</strong>
              <select value={ride.route} onChange={(e) => setRide({ ...ride, route: e.target.value })}>
                <option value="">Route…</option>{routes.filter((r) => r.stops?.length > 1).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
              <select value={ride.bus} onChange={(e) => setRide({ ...ride, bus: e.target.value })}>
                <option value="">Bus…</option>{buses.map((b) => <option key={b.busId} value={b.busId}>{b.name}{b.trip ? ' (on a trip)' : ''}</option>)}
              </select>
              <select value={ride.direction} onChange={(e) => setRide({ ...ride, direction: e.target.value })}>
                <option value="incoming">To the university</option><option value="outgoing">From the university</option>
              </select>
              <button disabled={!ride.route || !ride.bus} onClick={startRide}>Start this ride</button>
              <span className="muted small">Then press “Start trip” to begin sending positions.</span>
            </div>
          )}
          <div className="status-pick" role="group" aria-label="Path">
            {MODES.map(([key, label]) => <button key={key} className={`ghost ${t.mode === key ? 'pill ok' : ''}`} onClick={() => tester.mode(key)}>{label}</button>)}
          </div>
          <p className="small"><strong>{t.end ? 'Arrived' : t.going ? `Driving ${Math.round(t.kmh)} km/h` : 'Parked'}</strong>{t.lat ? ` · ${t.lat.toFixed(5)}, ${t.lng.toFixed(5)}` : ' · position set when the trip starts'}</p>

          {t.mode === 'drawn' && (
            <div className="tester-grid">
              <span className="muted small">{t.drawn.points.length} points{length ? ` · ${km(length)}` : ''}. Turn on drawing, then click the map to add points.</span>
              <button className={t.drawing ? '' : 'ghost'} onClick={() => tester.set({ drawing: !t.drawing })}>{t.drawing ? '✎ Drawing: click the map' : '✎ Draw on the map'}</button>
              <div className="pair"><button className="ghost" onClick={tester.undoPoint}>Undo point</button><button className="ghost" onClick={tester.clearPoints}>Clear path</button></div>
              <button className="ghost" disabled={!point()} onClick={() => { tester.addPoint(...point()); setLat(''); setLng(''); }}>Add typed point</button>
            </div>
          )}

          <div className="pair">
            <input inputMode="decimal" aria-label="Latitude" placeholder={t.lat ? t.lat.toFixed(6) : '23.709200'} value={lat} onChange={(e) => setLat(e.target.value)} />
            <input inputMode="decimal" aria-label="Longitude" placeholder={t.lng ? t.lng.toFixed(6) : '90.432500'} value={lng} onChange={(e) => setLng(e.target.value)} />
          </div>
          <button className="ghost" disabled={!point()} onClick={() => { tester.goto(...point()); setLat(''); setLng(''); }}>Jump to this place</button>
          <div className="pair"><button className="ghost" onClick={() => tester.faster(-10)}>− Slower</button><button className="ghost" onClick={() => tester.faster(10)}>+ Faster</button></div>
          <div className="pair">
            <button className={t.going ? 'danger' : ''} onClick={() => tester.set({ going: !t.going })}>{t.going ? 'Park' : 'Drive'}</button>
            {t.mode !== 'straight' && <button className="ghost" onClick={() => tester.set({ loop: !t.loop })}>{t.loop ? 'Loop: on' : 'Loop: off'}</button>}
          </div>
          {t.mode === 'straight' ? (
            <label className="small">Heading (0 = north, 90 = east)<input inputMode="decimal" value={Math.round(t.heading)} onChange={(e) => tester.set({ heading: Number(e.target.value) || 0 })} /></label>
          ) : (
            <div className="pair">
              <button className="ghost" onClick={tester.rewind}>⏮ Start of path</button>
              {t.mode === 'route' ? <button className="ghost" onClick={tester.nextStop}>Next stop ⏭</button> : <button className="ghost" onClick={tester.reverse}>⇄ Reverse</button>}
            </div>
          )}
        </>
      )}
      {error && <div className="error">{error}</div>}
    </div>
  );
}
