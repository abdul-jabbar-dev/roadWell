import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Presence from './Presence.jsx';
import { Polyline, Circle, CircleMarker, Marker, Popup, ScaleControl, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { SCALES, savedScale, saveScale } from './scales.js';
import { fmtEta, fmtDelay, fmtTime, BUS_STATUS } from './api.js';
import AnimatedMarker from './AnimatedMarker.jsx';
import { useLiveBuses, useLiveSteady } from './useLiveBuses.jsx';
import { iconOf, isPriority } from './busIcons.js';
import MapView, { useStay } from './OneMap.jsx';
import TripCard, { StatusPill, LINK } from './TripCard.jsx';
import { waypoints } from './EditablePath.jsx';
import { darker, summary } from './line.js';
import { useOrg } from './brand.js';
import { MyWaiting, WaitMarks } from './Waiting.jsx';
import { PLACE_KIND, placeIcon } from './placeKinds.js';

// Top-down vehicle, nose pointing north. AnimatedMarker turns the <svg> to the direction of travel.
const busIcon = (type, color, mine, selected, live, fc) => {
  const { w, h } = iconOf({ icon: type }), x = 12 - w / 2, y = 22 - h / 2, car = type === 'car';
  const stroke = fc ? '#dc2626' : '#fff';
  return L.divIcon({
    className: '',
    html: `<div class="car${mine ? ' mine' : ''}${selected ? ' selected' : ''}${live ? ' live' : ''}${fc ? ' fc' : ''}" style="--route:${color}">
      <svg viewBox="0 0 24 44" width="26" height="48">
        <rect x="${x - 1.6}" y="${y + 6}" width="3" height="4" rx="1" fill="#1f2937"/><rect x="${x + w - 1.4}" y="${y + 6}" width="3" height="4" rx="1" fill="#1f2937"/>
        <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${car ? 8 : 6}" fill="${color}" stroke="${stroke}" stroke-width="${fc ? 2.4 : 1.8}"/>
        <path d="M${x + 3} ${y + (car ? 10 : 8)}L${x + 4} ${y + (car ? 6 : 3.5)}Q12 ${y + (car ? 4.5 : 2)} ${x + w - 4} ${y + (car ? 6 : 3.5)}L${x + w - 3} ${y + (car ? 10 : 8)}Z" fill="#e6f6ff"/>
        <rect x="${x + 3.5}" y="${y + (car ? 12 : 11)}" width="${w - 7}" height="${h - (car ? 18 : 17)}" rx="2.5" fill="#fff" opacity=".3"/>
        ${type === 'double' ? `<path d="M12 ${y + 11}v${h - 17}" stroke="#fff" stroke-width="1.6"/>` : ''}
        <rect x="${x + 4}" y="${y + h - 4.5}" width="${w - 8}" height="2.2" rx="1" fill="#e6f6ff"/>
        <circle cx="${x + 3.6}" cy="${y + 2.2}" r="1.3" fill="#fde047"/><circle cx="${x + w - 3.6}" cy="${y + 2.2}" r="1.3" fill="#fde047"/>
      </svg></div>`,
    iconSize: [52, 52],
    iconAnchor: [26, 26],
  });
};

// The same pin is reused, so Leaflet does not rebuild it (and restart its pulse) on every position.
const icons = new Map();
const cached = (html, size) => icons.get(html) ?? icons.set(html, L.divIcon({ className: '', html, iconSize: [size, size], iconAnchor: [size / 2, size / 2] })).get(html);
const pinIcon = (text, kind, color) =>
  cached(`<div class="pin ${kind}" style="--route:${color}"><span>${text}</span></div>`, 28);
const dotIcon = (color, kind) => cached(`<div class="stop-dot ${kind}" style="--route:${color}"></div>`, 22);

const placeIcons = new Map();
const placeMark = (kind) => placeIcons.get(kind) ?? placeIcons.set(kind, L.divIcon(placeIcon(kind))).get(kind);

// A busy map is drawn simpler, or it stands still on an ordinary computer.
const MANY_LINES = 12; // more routes than this, and none picked out: one thin line each
const MANY_VEHICLES = 40; // more on the screen: names when pointed at, and no trails
const GLIDE_MOST = 60; // more on the screen: they step to their new place without driving there
const STOPS_FROM = 15; // the zoom at which a simple map shows stops again
const DOTS_OVER = 120; // more vehicles on the screen than this: painted dots. Zoom in and they are vehicles again.

const metres = (a, b) =>
  111_320 * Math.hypot(b.lat - a.lat, (b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180));
const fmtDistance = (m) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`);

/** The part of `line` between two points near it, whichever way round they come. */
function stretch(line, [a, b]) {
  const at = ([lat, lng]) => L.point(lng, lat);
  const segment = (p) => {
    let best = 0, nearest = Infinity;
    for (let i = 0; i < line.length - 1; i++) {
      const d = L.LineUtil.pointToSegmentDistance(at(p), at(line[i]), at(line[i + 1]));
      if (d < nearest) { nearest = d; best = i; }
    }
    return best;
  };
  const i = segment(a), j = segment(b);
  if (i === j) return [a, b];
  return i < j ? [a, ...line.slice(i + 1, j + 1), b] : [a, ...line.slice(j + 1, i + 1).reverse(), b];
}

/** Fits the map when there is something new to show: the first data, another route, or "Show all". `calm`: nothing is picked out, so a map that already shows the place stays as it is. */
function Fit({ pointsOf, request, skip, calm }) {
  const map = useMap(), stay = useStay();
  const done = useRef(null);
  useEffect(() => {
    if (done.current === request) return;
    const points = pointsOf(); // thousands of them: gathered only when the map is really fitted
    if (!points.length) return;
    const good = stay(points) && calm && done.current == null;
    if (!good && (!skip || done.current != null)) map.fitBounds(L.latLngBounds(points), { padding: [50, 50], maxZoom: 16, animate: done.current != null });
    done.current = request;
  }, [pointsOf, request, skip, calm, stay, map]);
  return null;
}

/** "1 h 19 min · 20.9 km", sitting on the middle of a route. */
export function RouteBubble({ path, stops, seconds }) {
  const info = useMemo(() => summary(path, stops, seconds), [path, stops, seconds]);
  if (!info) return null;
  return <Marker position={[info.lat, info.lng]} interactive={false} zIndexOffset={900}
    icon={cached(`<div class="route-bubble"><strong>${info.time}</strong><span>${info.distance}</span></div>`, 0)} />;
}

/** Draws the line from its start, once, when it first appears. */
const draw = { add: ({ target }) => {
  const el = target.getElement();
  if (!el?.getTotalLength || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const n = el.getTotalLength();
  el.animate([{ strokeDasharray: `0 ${n}` }, { strokeDasharray: `${n} ${n}` }], { duration: 900, easing: 'ease-in-out' });
} };

/** One route: soft shadow, white edge, colour, the driven part in grey, and dashes flowing the way a running bus goes. */
/**
 * Every route is on the map, in three states (`phase`):
 *  idle: no trip today, gray;  planned: a trip is made but has not started, its colour as a dash-dot line;  live: a running trip, full colour.
 */
const Line = memo(function Line({ road, stops, color, done, faded, moving, phase, simple }) {
  const path = useMemo(() => road ?? waypoints(stops).map((p) => [p.lat, p.lng]), [road, stops]);
  if (path.length < 2) return null;
  const round = { lineCap: 'round', lineJoin: 'round', interactive: false };
  if (simple) return <Polyline renderer={simple} smoothFactor={2} positions={path} interactive={false} pathOptions={{ ...round, color: phase === 'idle' ? '#9aa5b8' : color, weight: 3, opacity: phase === 'idle' ? 0.45 : 0.75 }} />;
  if (phase === 'idle') return <Polyline smoothFactor={0.3} positions={path} interactive={false} pathOptions={{ ...round, color: '#9aa5b8', weight: faded ? 4 : 5.5, opacity: 0.55 }} />;
  // Assigned but not started: the same colour as a dash-dot line. It becomes the solid, full line when the driver starts the trip.
  if (phase === 'planned') return <Polyline smoothFactor={0.3} positions={path} interactive={false} pathOptions={{ ...round, lineCap: 'butt', color: color, weight: 5, opacity: 0.95, dashArray: '16 7 3 7' }} />;
  return (
    <>
      <Polyline smoothFactor={0.3} positions={path} interactive={false} pathOptions={{ ...round, color: '#0f172a', weight: 13, opacity: 0.14 }} />
      <Polyline smoothFactor={0.3} positions={path} interactive={false} pathOptions={{ ...round, color: darker(color), weight: 10, opacity: 1 }} />
      <Polyline smoothFactor={0.3} positions={path} interactive={false} eventHandlers={faded ? undefined : draw} pathOptions={{ ...round, color: color, weight: 6.5, opacity: 1 }} />
      {moving && <Polyline smoothFactor={0.3} positions={path} interactive={false} pathOptions={{ ...round, color: '#fff', weight: 3, opacity: 0.85, dashArray: '2 16', className: 'flow' }} />}
      {!faded && done && <Polyline smoothFactor={0.3} positions={stretch(path, done)} interactive={false} pathOptions={{ ...round, color: '#cbd5e1', weight: 6.5, opacity: 1 }} />}
    </>
  );
});

/** Says which part of the world is on the screen, after every move and zoom. */
function View({ onChange }) {
  const map = useMap();
  useEffect(() => {
    const tell = () => onChange({ box: map.getBounds().pad(0.25), zoom: map.getZoom() });
    tell();
    map.on('moveend resize', tell);
    return () => map.off('moveend resize', tell);
  }, [map, onChange]);
  return null;
}

/** Keeps the map centred on `target` until the user drags the map away. */
function Follow({ target, zoom, onStop }) {
  const map = useMapEvents({ dragstart: onStop });
  const applied = useRef(''); // set the scale once, then leave the viewer's own pinching alone
  const lat = target?.lat, lng = target?.lng;
  useEffect(() => {
    // Leaflet ignores a new move while a zoom animation runs, so only animate plain panning.
    if (lat == null) return;
    const key = `${target.busId}|${zoom}`;
    if (applied.current === key) return void map.panTo([lat, lng], { animate: true, duration: 1, easeLinearity: 1 });
    applied.current = key;
    map.setView([lat, lng], zoom, { animate: false });
  }, [lat, lng, zoom, map]); // eslint-disable-line
  useEffect(() => { if (!target) applied.current = ''; }, [target]);
  return null;
}

function PanTo({ point, zoom }) {
  const map = useMap();
  useEffect(() => { if (point) map.setView([point.lat, point.lng], zoom, { animate: map.getZoom() === zoom }); }, [point, map]); // eslint-disable-line
  return null;
}

/** The debug driver's drawn test path: clicks add points while drawing is on. */
function DrawPath({ draw }) {
  useMapEvents({ click: (e) => { if (draw.on) draw.onAdd(e.latlng.lat, e.latlng.lng); } });
  return (
    <>
      {draw.points.length > 1 && <Polyline positions={draw.points} interactive={false} pathOptions={{ color: '#d946ef', weight: 5, dashArray: '8 6' }} />}
      {draw.points.map((p, i) => <CircleMarker key={i} center={p} radius={6} interactive={false} pathOptions={{ color: '#fff', weight: 2, fillColor: i === 0 ? '#16a34a' : '#d946ef', fillOpacity: 1 }} />)}
    </>
  );
}

/** While the rider is choosing where they are, a tap on the map says so. */
function Tap({ onTap }) {
  useMapEvents({ click: (e) => onTap({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

/** Bring the rider and their nearest road into view, when they are first found or choose another route. */
function ShowMe({ here, to }) {
  const map = useMap();
  const shown = useRef('');
  const key = to ? `${to.lat},${to.lng}` : 'me';
  useEffect(() => {
    if (shown.current === key) return;
    shown.current = key;
    const near = to && map.distance(here, to) < 5000; // far away: show the rider, not half the city
    const t = setTimeout(() => (near ? map.fitBounds([[here.lat, here.lng], [to.lat, to.lng]], { padding: [70, 70], maxZoom: 16 }) : map.setView(here, 15)), 300);
    return () => clearTimeout(t);
  }, [key]); // eslint-disable-line
  return null;
}

/**
 * One stop. Drawn again only when something it says changes: a moving bus redraws the map many times a minute, and Leaflet
 * would place every stop and measure every name again.
 */
const StopMarker = memo(function StopMarker({ id, lat, lng, name, lineName, color, i, start, end, small, front, mine, passed, next, named, when, waiting, planned, passedBy, coming, onPick, onWait, busy, tripId }) {
  const at = useMemo(() => [lat, lng], [lat, lng]);
  const me = mine ? ' mystop' : '', side = i % 2 ? -14 : 14;
  return (
    <Marker position={at} zIndexOffset={front ? 500 : 0}
      icon={small ? dotIcon(color, me) : pinIcon(passed ? '✓' : start || end ? '' : i + 1, `${start ? 'start' : end ? 'end' : 'stop'}${me}${passed ? ' passed' : ''}${next ? ' next' : ''}`, color)}>
      <Tooltip permanent={named} direction={i % 2 ? 'left' : 'right'} offset={[side, 0]} className={`stop-label${passed ? ' passed' : ''}`}>
        <strong>{name}</strong>{when && <span> {when}</span>}{waiting > 0 && <em> 🙋{waiting}</em>}
      </Tooltip>
      <Popup>
        <strong>{name}</strong><br />{lineName} · {start ? 'Start' : end ? 'End' : `Stop ${i + 1}`}
        {planned && <div>Planned: {planned}</div>}
        {passedBy && <div>✓ {passedBy} has passed</div>}
        {coming.split('\n').filter(Boolean).map((bus) => <div key={bus}>🚌 {bus}</div>)}
        {!coming && <div>No bus on the way</div>}
        {onPick && <button className="small" onClick={() => onPick(id)}>Set as my stop</button>}
        {onWait && <button className="small" disabled={busy} onClick={() => onWait({ stopId: id, tripId })}>🙋 I am waiting here</button>}
      </Popup>
    </Marker>
  );
});

/** A saved place of the office. */
const PlaceMarker = memo(function PlaceMarker({ lat, lng, name, kind }) {
  const at = useMemo(() => [lat, lng], [lat, lng]);
  return <Marker position={at} zIndexOffset={-500} icon={placeMark(kind)}><Tooltip direction="top" offset={PLACE_TIP}>{name} · {PLACE_KIND[kind]}</Tooltip></Marker>;
});
const PLACE_TIP = [0, -14];

const BusMarker = memo(function BusMarker({ bus, color, path, mine, selected, label, glide, onSelect }) {
  // Rebuild the icon only when its look changes; a new icon on every update redraws the DOM.
  const live = bus.online && !bus.waiting;
  const fc = isPriority(bus);
  const icon = useMemo(() => busIcon(bus.icon, color, mine, selected, live, fc), [bus.icon, color, mine, selected, live, fc]);
  return (
    <AnimatedMarker glide={glide} position={[bus.lat, bus.lng]} heading={bus.heading ?? 0} path={path} icon={icon} zIndexOffset={mine ? 2000 : 1000} eventHandlers={{ click: () => onSelect(bus.busId) }}>
      <Tooltip key={String(label)} permanent={label} direction="top" offset={[0, -22]}>
        {fc ? '★ ' : ''}{mine ? 'You' : bus.name} · {bus.plate}{bus.waiting ? ' (waiting for driver)' : bus.paused ? ' (paused)' : bus.link ? ` (${LINK[bus.link.kind].toLowerCase()})` : bus.online ? '' : ' (offline)'}{bus.status && ` · ${BUS_STATUS[bus.status][1]}`}
      </Tooltip>
    </AnimatedMarker>
  );
});

/** One vehicle among very many: a dot in its route's colour, painted, not a page element. */
const BusDot = memo(function BusDot({ bus, color, renderer, onSelect }) {
  return (
    <CircleMarker renderer={renderer} center={[bus.lat, bus.lng]} radius={6} pathOptions={{ color: isPriority(bus) ? '#dc2626' : '#fff', weight: 2, fillColor: color, fillOpacity: 1 }} eventHandlers={{ click: () => onSelect(bus.busId) }}>
      <Tooltip direction="top" offset={[0, -8]}>{bus.name} · {bus.plate}{bus.link ? ` (${LINK[bus.link.kind].toLowerCase()})` : bus.online ? '' : ' (offline)'}</Tooltip>
    </CircleMarker>
  );
});

function BusCard({ bus, route, me, following, onFollow, onClose }) {
  const [, tick] = useState(0); // keeps "Updated … ago" counting
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  return (
    <div className="bus-card">
      <button className="ghost small close" onClick={onClose} aria-label="Close">✕</button>
      <h4>{isPriority(bus) && <span className="pill fc">★</span>} {iconOf(bus).emoji} {bus.name} <span className="muted small">{bus.plate}</span></h4>
      {bus.trip
        ? <TripCard bus={bus} route={route} />
        : <div className={`pill ${bus.online ? 'ok' : 'bad'}`}>{bus.online ? (bus.offRoute ? 'Off route' : 'On the way') : 'Offline'}</div>}
      {!bus.trip && <StatusPill bus={bus} />}
      <dl>
        {bus.trip && <><dt>Driver</dt><dd><Presence bus={bus} /></dd></>}
        <dt>Route</dt><dd>{route?.name ?? bus.trip?.title ?? '—'}</dd>
        <dt>Timetable</dt><dd>{(bus.online && fmtDelay(bus.delaySec)) || '—'}</dd>
        <dt>Speed</dt><dd>{bus.online ? `${Math.round((bus.speed ?? 0) * 3.6)} km/h` : '—'}</dd>
        <dt>Accuracy</dt><dd>{bus.accuracy != null ? `±${Math.round(bus.accuracy)} m` : '—'}</dd>
        <dt>Updated</dt><dd>{bus.seenAt && !bus.waiting ? `${Math.max(0, Math.round((Date.now() - bus.seenAt) / 1000))} s ago` : '—'}</dd>
        {me && bus.lat != null && <><dt>From you</dt><dd>{fmtDistance(metres(me, bus))}</dd></>}
      </dl>
      {bus.online && !bus.offRoute && bus.etas?.length > 0 && (
        <ul className="etas">
          {bus.etas.map((e) => <li key={e.stopId}><span>{e.name}</span><strong>{fmtEta(e.seconds)}</strong></li>)}
        </ul>
      )}
      {bus.lat != null && <button onClick={onFollow}>{following ? 'Stop following' : 'Follow this bus'}</button>}
    </div>
  );
}

/**
 * The live map for every role.
 * lines / lineOf: from useLiveBuses. onlyRoute: hide the other routes. mainRoute: emphasise one.
 * preview: a trip being planned. children: an editor that takes the map over (no second map is made).
 */
export default function BusMap({ lines, lineOf, buses: allBuses, focus, onlyRoute, mainRoute, preview, myStop, onPickStop, myBusId, autoFollow, labels, here, walkTo, foot, top, onHere, wait, draw, asleep, children }) {
  const { base } = useOrg();
  const { waiting, spots, board, places } = useLiveSteady();
  // A trip the admin made is "running" for the server at once, but until its driver sends a first position it is only planned.
  const notYet = allBuses.filter((b) => b.waiting && b.trip).map((b) => b.trip.id).join();
  const soon = useMemo(() => new Set((board?.trips ?? []).filter((t) => !t.active && !t.endedAt).map((t) => t.routeId)), [board]); // routes with a trip that is made but not running
  const [selected, setSelected] = useState(null);
  const [followId, setFollowId] = useState(null);
  const [fitRequest, setFitRequest] = useState(0);
  const [me, setMe] = useState(null);
  const [panTo, setPanTo] = useState(null);
  const [note, setNote] = useState('');
  const [show, setShow] = useState({ others: false, names: true, trail: true, places: true });
  const watch = useRef(null);
  const [scale, setScale] = useState(savedScale);
  const [map, setMap] = useState(null);
  const zoom = SCALES[scale].web;
  const wantPan = useRef(false);
  const [view, setView] = useState(null); // what is on the screen
  const canvas = useMemo(() => L.canvas({ padding: 0.3 }), []); // many lines are far cheaper painted than as page elements

  useEffect(() => () => canvas.remove(), [canvas]); // the map can outlive this page
  useEffect(() => { if (autoFollow) setFollowId(autoFollow); }, [autoFollow]);
  useEffect(() => () => { if (watch.current != null) navigator.geolocation.clearWatch(watch.current); }, []);
  useEffect(() => { // "Show on map" on the dashboard
    if (!focus) return;
    setFollowId(null);
    setSelected(focus.busId);
    setFitRequest((n) => n + 1);
  }, [focus]);

  // The viewer's own position stays in this browser; it is never sent to the server.
  function locate() {
    setFollowId(null);
    setNote('');
    if (!navigator.geolocation) return setNote('This device has no location support.');
    if (me) return setPanTo({ ...me });
    wantPan.current = true;
    if (watch.current != null) return;
    watch.current = navigator.geolocation.watchPosition(
      (p) => {
        const here = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy };
        setMe(here);
        setNote('');
        if (wantPan.current) { wantPan.current = false; setPanTo(here); }
      },
      () => setNote('Could not read your location. Allow it, and open the site with https.'),
      { enableHighAccuracy: true },
    );
  }

  function pickScale(key) {
    setScale(key);
    saveScale(key);
    if (map && !followId) map.setZoom(SCALES[key].web); // while following, Follow applies it around the bus
  }

  const only = onlyRoute && !show.others ? onlyRoute : null;
  const buses = only ? allBuses.filter((b) => b.routeId === only) : allBuses;
  const bus = buses.find((b) => b.busId === selected);
  // The line in full colour: the one planned, of the bus you tapped, or of your route. Others step back.
  const main = preview?.id ?? bus?.routeId ?? focus?.routeId ?? onlyRoute ?? mainRoute ?? null;
  // Two trips can run on one route: a driver's own trip is the bright one, unless another bus is tapped.
  const own = bus ?? buses.find((b) => b.busId === myBusId);
  const ownKey = own && lineOf(own)?.key;
  const mainKey = preview?.key ?? (lines.some((l) => l.key === ownKey) ? ownKey : null);
  const shown = [...lines.filter((l) => (!only || l.id === only) && !(preview && l.id === preview.id)), ...(preview ? [preview] : [])]
    .map((l) => ({ ...l, faded: main != null && (mainKey ? l.key !== mainKey : l.id !== main), phase: l === preview ? 'live' : l.running ? (notYet.split(',').includes(String(l.tripId)) ? 'planned' : 'live') : soon.has(l.id) ? 'planned' : 'idle' }))
    .sort((a, b) => b.faded - a.faded); // the emphasised line is drawn last, on top
  const bright = shown.filter((l) => !l.faded);
  const fitted = bright.length ? bright : shown;
  const pointsOf = () => fitted.flatMap((l) => (l.path ?? waypoints(l.stops).map((p) => [p.lat, p.lng])));
  const fitKey = `${fitRequest}|${main ?? ''}|${preview ? pointsOf().length : ''}|${only ?? ''}`;
  const following = buses.find((b) => b.busId === followId && b.lat != null);
  const seen = (lat, lng) => !view || view.box.contains([lat, lng]);
  const onScreen = buses.filter((b) => b.lat != null && (seen(b.lat, b.lng) || [selected, followId, myBusId].includes(b.busId)));
  const crowded = onScreen.length > MANY_VEHICLES, glide = onScreen.length <= GLIDE_MOST, dots = onScreen.length > DOTS_OVER;
  const overview = main == null && !preview && shown.length > MANY_LINES;
  const busesOf = new Map(); // `trip 4` or `route 2` -> the vehicles on it, looked up for every stop
  for (const b of buses) for (const key of [b.trip && `trip ${b.trip.id}`, `route ${b.routeId}`]) if (key) (busesOf.get(key) ?? busesOf.set(key, []).get(key)).push(b);
  const onLine = (l) => busesOf.get(l.tripId ? `trip ${l.tripId}` : `route ${l.id}`) ?? [];
  const stops = shown.flatMap((l) => l.stops.filter((s) => s.id > 0));
  const nearest = me && stops.length ? stops.reduce((a, b) => (metres(me, b) < metres(me, a) ? b : a)) : null;
  const progressOf = (line) => {
    if (line.key === 'preview') return null; // not driven yet
    const on = onLine(line).filter((b) => b.passed?.length || b.done);
    return [selected, followId, myBusId].map((id) => on.find((b) => b.busId === id)).find(Boolean) ?? (on.length === 1 ? on[0] : null);
  };
  const toggle = (k) => () => setShow((s) => ({ ...s, [k]: !s[k] }));
  const editing = !!children;
  const acts = useRef({});
  acts.current = { onPickStop, wait };
  const pick = useCallback((stopId) => acts.current.onPickStop(stopId), []);
  const waitHere = useCallback((where) => acts.current.wait.go(where), []);

  return (
    <div className={`mapwrap${onHere ? ' picking' : ''}${crowded ? ' crowded' : ''}`}>
      <MapView center={[base.lat, base.lng]} zoom={SCALES[savedScale()].web} asleep={asleep} onMap={setMap}>
        <ScaleControl imperial={false} position="bottomleft" />
        {draw && <DrawPath draw={draw} />}
        {editing ? children : <>
        <View onChange={setView} />
        <Fit pointsOf={pointsOf} request={fitKey} skip={!!following} calm={main == null && !preview} />
        <Follow target={following} zoom={zoom} onStop={() => setFollowId(null)} />
        <PanTo point={panTo} zoom={zoom} />
        {onHere && <Tap onTap={onHere} />}
        {here && <ShowMe here={here} to={walkTo} />}
        {here && foot && <Polyline positions={foot} interactive={false} pathOptions={{ color: '#2563eb', weight: 4, dashArray: foot.length > 2 ? null : '2 8', lineCap: 'round' }} />}
        {here && <Marker position={[here.lat, here.lng]} zIndexOffset={1500} bubblingMouseEvents icon={cached('<div class="here-pin"></div>', 18)}><Tooltip permanent direction="bottom" offset={[0, 10]} className="here-name">You</Tooltip></Marker>}

        {shown.map((l) => {
          const progress = progressOf(l);
          const named = !l.faded && show.names && main != null;
          return (
          <div key={`${l.key}-${l.faded}`}>
            <Line road={l.path} stops={l.stops} color={l.color} done={progress?.done} faded={l.faded} moving={l.running} phase={l.phase} simple={overview ? canvas : undefined} />
            {l.stops.map((s, i) => {
              if (!seen(s.lat, s.lng) || (overview && s.id !== myStop && !(view?.zoom >= STOPS_FROM))) return null;
              const passed = !!progress?.passed?.includes(s.id);
              const start = i === 0, end = i === l.stops.length - 1 && i > 0;
              const mine = s.id === myStop ? ' mystop' : '';
              const coming = (l.key === 'preview' ? [] : onLine(l))
                .filter((b) => b.online)
                .map((b) => ({ b, eta: b.etas?.find((e) => e.stopId === s.id) }))
                .filter((x) => x.eta);
              const when = coming[0] && !coming[0].b.offRoute ? fmtEta(coming[0].eta.seconds) : s.at && !passed ? fmtTime(s.at) : null;
              const planned = s.at ? fmtTime(s.at) : null;
              return (
                <StopMarker key={`${s.id}-${named}`} id={s.id} lat={s.lat} lng={s.lng} name={s.name} lineName={l.name} color={l.color} i={i} start={start} end={end}
                  small={l.faded || overview} front={!l.faded} mine={s.id === myStop} passed={passed} next={progress?.etas?.[0]?.stopId === s.id} named={named}
                  when={when} waiting={!spots.length ? waiting[s.id] ?? 0 : 0} planned={planned} passedBy={passed ? progress.name : null}
                  coming={coming.map(({ b, eta }) => `${b.name}: ${fmtEta(eta.seconds)}`).join('\n')}
                  onPick={onPickStop && s.id > 0 ? pick : null} onWait={wait && l.tripId && !passed ? waitHere : null} busy={!!wait?.busy} tripId={l.tripId} />
              );
            })}
          </div>
          );
        })}

        {/* The small white dots: where an admin dragged the path onto another road. */}
        {shown.filter((l) => !l.faded && main != null).flatMap((l) => l.stops.flatMap((s) => (s.via ?? []).map(([lat, lng]) => (
          <CircleMarker key={`${l.key}-${lat}-${lng}`} center={[lat, lng]} radius={3.5} interactive={false} pathOptions={{ color: darker(l.color), weight: 1.5, fillColor: '#fff', fillOpacity: 1 }} />
        ))))}
        {bright.length === 1 && bright[0].path && <RouteBubble path={bright[0].path} stops={bright[0].stops.length} seconds={bright[0].estimate?.seconds} />}

        {show.places && !dots && places.filter((p) => seen(p.lat, p.lng)).map((p) => <PlaceMarker key={`place-${p.id}-${p.kind}`} lat={p.lat} lng={p.lng} name={p.name} kind={p.kind} />)}
        {me && (
          <>
            <Circle center={[me.lat, me.lng]} radius={me.accuracy} interactive={false} pathOptions={{ color: '#2563eb', weight: 1, fillOpacity: 0.08 }} />
            <CircleMarker center={[me.lat, me.lng]} radius={7} pathOptions={{ color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }}>
              <Tooltip>You are here</Tooltip>
            </CircleMarker>
          </>
        )}

        <WaitMarks lines={shown} trip={myBusId ? buses.find((b) => b.busId === myBusId)?.trip?.id ?? 0 : null} />
        {wait && !onHere && <MyWaiting lines={lines} buses={allBuses} wait={wait} />}
        {onScreen.map((b) => {
          const color = b.online || b.waiting ? lineOf(b)?.color || '#2563eb' : '#94a3b8';
          const mine = b.busId === myBusId;
          return (
            <div key={b.busId}>
              {show.trail && (!crowded || b.busId === selected) && b.trail?.length > 1 && <Polyline renderer={canvas} positions={b.trail} interactive={false} pathOptions={{ color, weight: 3, dashArray: '4 8' }} />}
              {b.online && b.accuracy > 20 && (!crowded || b.busId === selected) && (
                <Circle renderer={canvas} center={[b.lat, b.lng]} radius={b.accuracy} interactive={false} pathOptions={{ color, weight: 1, fillOpacity: 0.12 }} />
              )}
              {dots && !mine && b.busId !== selected && b.busId !== followId
                ? <BusDot bus={b} color={color} renderer={canvas} onSelect={setSelected} />
                : <BusMarker bus={b} color={color} path={lineOf(b)?.path} mine={mine} selected={b.busId === selected} label={labels && (!crowded || mine || b.busId === selected)} glide={glide || mine} onSelect={setSelected} />}
            </div>
          );
        })}
        </>}
      </MapView>

      {!editing && top}
      {!editing && (
      <div className="map-tools">
        <button onClick={() => { setFollowId(null); setFitRequest((n) => n + 1); }} title="Show the whole route">⤢<span> Whole route</span></button>
        {myBusId
          ? <button onClick={() => { setFollowId(myBusId); setSelected(null); }} title="My bus">🚌<span> My bus</span></button>
          : !walkTo && !onHere && <button onClick={locate} title="My location">◎<span> My location</span></button>}
        {nearest && onPickStop && <button title="Nearest stop" onClick={() => { onPickStop(nearest.id); setFollowId(null); setPanTo({ ...nearest }); }}>📍<span> Nearest stop</span></button>}
        <div className="scale-presets" role="group" aria-label="Map scale">
          {Object.entries(SCALES).map(([key, s]) => (
            <button key={key} className={key === scale ? 'on' : ''} aria-pressed={key === scale} onClick={() => pickScale(key)}>{s.label}</button>
          ))}
        </div>
        <details>
          <summary title="Layers">☰<span> Layers</span></summary>
          {onlyRoute && <label><input type="checkbox" checked={show.others} onChange={toggle('others')} /> Other routes</label>}
          <label><input type="checkbox" checked={show.names} onChange={toggle('names')} /> Stop names</label>
          <label><input type="checkbox" checked={show.trail} onChange={toggle('trail')} /> Bus trail</label>
          {places.length > 0 && <label><input type="checkbox" checked={show.places} onChange={toggle('places')} /> Saved places</label>}
        </details>
        {note && <div className="error">{note}</div>}
      </div>
      )}

      {bus && !editing && (
        <BusCard bus={bus} route={lineOf(bus)} me={me} following={followId === bus.busId}
          onFollow={() => setFollowId(followId === bus.busId ? null : bus.busId)} onClose={() => setSelected(null)} />
      )}
    </div>
  );
}
