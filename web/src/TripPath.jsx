// Where a trip really drove and when: the times are written along the way, a press on the way tells the time at that point,
// and every place where it stood is marked with how long.
import { useEffect, useMemo, useState } from 'react';
import { Polyline, CircleMarker, Marker, Popup, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { fmtTime } from './api.js';
import { useGet } from './useGet.js';
import MapView from './OneMap.jsx';

const LABEL_W = 74, LABEL_H = 26; // pixels that one time needs for itself
const spanOf = (ms) => { const m = Math.round(ms / 60_000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };

function Fit({ points }) {
  const map = useMap(), size = points.length;
  useEffect(() => { map.fitBounds(points, { padding: [30, 30], maxZoom: 16, animate: false }); }, [map, size]); // eslint-disable-line
  return null;
}
const timeMark = (text, kind = '') => L.divIcon({ className: '', html: `<div class="time-mark ${kind}">${text}</div>`, iconSize: [0, 0] });

/** The time at the point of the way that is nearest to `at`, between the two positions around it. Null when it is further than `reach` pixels. */
function timeAt(map, points, at, reach = 24) {
  const p = map.latLngToLayerPoint(at);
  let best = null;
  for (let i = 1; i < points.length; i++) {
    const a = map.latLngToLayerPoint(points[i - 1]), b = map.latLngToLayerPoint(points[i]), dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
    const part = len ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0, off = Math.hypot(a.x + dx * part - p.x, a.y + dy * part - p.y);
    if (off <= reach && (!best || off < best.off - 0.5)) best = { off, lat: points[i - 1][0] + (points[i][0] - points[i - 1][0]) * part, lng: points[i - 1][1] + (points[i][1] - points[i - 1][1]) * part, t: points[i - 1][2] + (points[i][2] - points[i - 1][2]) * part };
  }
  return best;
}

/** As many times as there is room for: more of them as one comes closer. */
function Times({ points, stays }) {
  const [, redraw] = useState(0), [asked, setAsked] = useState(null);
  const map = useMapEvents({ moveend: () => redraw((n) => n + 1), click: (e) => setAsked(timeAt(map, points, e.latlng)) });
  useEffect(() => redraw((n) => n + 1), []); // the map took its place only after the first drawing
  const box = map.getBounds().pad(0.1), taken = [], out = [];
  const place = (lat, lng, w, dy) => { // its middle is `dy` below the point
    const p = map.latLngToLayerPoint([lat, lng]), x = p.x, y = p.y + dy;
    if (taken.some((o) => Math.abs(o.x - x) < (o.w + w) / 2 && Math.abs(o.y - y) < LABEL_H)) return false;
    return !!taken.push({ x, y, w });
  };
  for (const s of [...stays].sort((a, b) => (b.to - b.t) - (a.to - a.t))) if (box.contains([s.lat, s.lng]) && place(s.lat, s.lng, LABEL_W + 20, -24)) out.push({ ...s, stay: true });
  const step = Math.max(1, Math.floor(points.length / 2000)); // a long day has many positions; not every one is tried
  const some = [points[0], points.at(-1), ...points.filter((_, i) => i % step === 0)];
  for (const [lat, lng, t] of some) if (box.contains([lat, lng]) && place(lat, lng, LABEL_W, 19)) out.push({ lat, lng, t });
  return (
    <>
      {stays.map((s) => <CircleMarker key={s.t} center={[s.lat, s.lng]} radius={8} interactive={false} pathOptions={{ color: '#fff', weight: 2, fillColor: '#b7791f', fillOpacity: 1 }} />)}
      {out.map((o) => (o.stay
        ? <Marker key={`s${o.t}`} position={[o.lat, o.lng]} icon={timeMark(`stood ${spanOf(o.to - o.t)}`, 'stay')}><Popup><strong>Stood {spanOf(o.to - o.t)}</strong><div>{fmtTime(o.t)} to {fmtTime(o.to)}</div></Popup></Marker>
        : <Marker key={o.t} position={[o.lat, o.lng]} interactive={false} icon={timeMark(fmtTime(o.t))} />))}
      {asked && <Popup key={asked.t} position={[asked.lat, asked.lng]} eventHandlers={{ remove: () => setAsked(null) }}><strong>{fmtTime(asked.t)}</strong><div className="muted small">It was here at this time.</div></Popup>}
    </>
  );
}

/** `own`: for the driver who drove it. */
export default function TripPath({ id, live, own }) {
  const { data, error } = useGet(`/${own ? 'driver' : 'admin'}/trips/${id}/path`, live ? 20_000 : undefined);
  if (error) return <p className="muted small">{error}</p>;
  if (!data) return <p className="muted small">Loading…</p>;
  return <section className="box"><h2>Where it drove, and when</h2><Way data={data} live={live} /></section>;
}

/** `data`: { points, stays, stops, km, topSpeed } from the server. */
export function Way({ data, live }) {
  const line = useMemo(() => data.points.map(([lat, lng]) => [lat, lng]), [data]);
  const first = data.points[0], last = data.points.at(-1), stood = data.stays.reduce((n, s) => n + s.to - s.t, 0);
  return (
    <>
      {line.length < 2 ? <p className="muted">{live ? 'No positions yet.' : 'No position of this trip was received.'}</p> : <>
        <p className="muted">{data.km} km measured{data.topSpeed != null && ` · top speed ${Math.round(data.topSpeed * 3.6)} km/h`} · {fmtTime(first[2])} to {fmtTime(last[2])}{stood > 0 && ` · stood ${spanOf(stood)}`}</p>
        <div className="path-map"><MapView center={line[0]} zoom={13} borrow>
          <Fit points={[...line, ...data.stops.map((s) => [s.lat, s.lng])]} />
          <Polyline positions={line} interactive={false} pathOptions={{ color: '#5666b0', weight: 6 }} />
          {data.stops.map((s, i) => <CircleMarker key={i} center={[s.lat, s.lng]} radius={5} pathOptions={{ color: '#1a1a1a', weight: 2, fillColor: '#fff', fillOpacity: 1 }}><Tooltip>{s.name}</Tooltip></CircleMarker>)}
          <CircleMarker center={line[0]} radius={7} pathOptions={{ color: '#fff', weight: 2, fillColor: '#136b3e', fillOpacity: 1 }}><Tooltip>First position, {fmtTime(first[2])}</Tooltip></CircleMarker>
          <CircleMarker center={line.at(-1)} radius={7} pathOptions={{ color: '#fff', weight: 2, fillColor: '#b02a20', fillOpacity: 1 }}><Tooltip>Last position, {fmtTime(last[2])}</Tooltip></CircleMarker>
          <Times points={data.points} stays={data.stays} />
        </MapView></div>
        <p className="muted small">Press the line anywhere to see the time at that point.</p>
      </>}
    </>
  );
}
