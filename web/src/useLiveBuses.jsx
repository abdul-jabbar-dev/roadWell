import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, connectSocket } from './api.js';
import { usePlace } from './place.jsx';
import { activity as changesOf } from './presence.js';

const TRAIL_POINTS = 100;
const DRAW_MS = 200, NONE = [];
const RETRY_MS = 10_000; // something could not be loaded
const KEPT_EVENTS = 30;

// Compass direction (degrees) from a to b.
const bearing = (a, b) =>
  (Math.atan2((b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180), b.lat - a.lat) * 180) / Math.PI;

// Adds what only this device knows: when the position arrived, direction of travel, recent path.
function merge(prev, b) {
  let heading = b.heading ?? prev?.heading ?? 0;
  let trail = prev?.trail ?? [];
  if (b.waiting) return { ...b, heading: 0, trail: [], seenAt: Date.now() }; // placed at the start, not a real position
  if (b.trip?.id !== prev?.trip?.id && b.trip) trail = [];
  if (b.lat != null) {
    const moved = !prev?.waiting && prev?.lat != null && (prev.lat !== b.lat || prev.lng !== b.lng);
    if (moved && b.heading == null) heading = bearing(prev, b);
    if (moved || !trail.length) trail = [...trail, [b.lat, b.lng]].slice(-TRAIL_POINTS);
  }
  return { ...b, heading, trail, seenAt: Date.now() - (b.ageMs ?? 0), lostAt: b.link ? Date.now() - b.link.ms : null };
}

// The same vehicle stays the same object until something about it changes, so the map draws only what changed.
const asShown = new WeakMap();
function shownAs(b, now) {
  const online = b.online && now - b.seenAt < 60000;
  let out = asShown.get(b);
  if (out?.online !== online) asShown.set(b, (out = { ...b, online }));
  return out;
}

const Live = createContext(null), Steady = createContext(null);
/** Everything, with where the buses are: a screen that uses this is drawn again whenever one of them moves. */
export const useLiveBuses = () => useContext(Live);
/** The same without `list`, `fleet`, `everyone` and `activity`, for screens that show no vehicle: they stay as they are while buses drive. */
export const useLiveSteady = () => useContext(Steady);

/**
 * Routes, today's trips and the live state of every bus. One connection, shared by every screen.
 * `lines` is what to draw: each running trip as it really drives (it may differ from its route),
 * and the plain route where no trip is running.
 * An admin gets only what belongs to the place they chose; `everyone` is every bus they may see on a map,
 * and `fleet` the organization's own vehicles, without those of instant trips.
 * `rests()` and `driver`: see connectSocket().
 */
export function LiveProvider({ children, rests, driver }) {
  const { follows, inPlace, can } = usePlace(), office = can('view');
  const [allRoutes, setRoutes] = useState(NONE);
  const [allBoard, setBoard] = useState(null);
  const [buses, setBuses] = useState({}), [arrived, setArrived] = useState(false);
  const [connected, setConnected] = useState(false);
  const [cargo, setCargo] = useState({}); // trip id -> how often its parcels changed; a new object for every change, also of parcels without a trip
  const [talk, setTalk] = useState({}); // trip id -> how often its messages changed
  const [messages, setMessages] = useState([]); // from the office to this driver, not confirmed yet
  const read = useRef(new Set()); // ids of those that are confirmed, in case the server has not heard it
  const [sos, setSos] = useState([]); // drivers who call for help, for the office
  const [waiting, setWaiting] = useState({}); // stop id -> how many riders are waiting there
  const [ridden, setRidden] = useState(0); // goes up when the driver said that this rider is on board, or not
  const [spots, setSpots] = useState([]); // where they stand: for the office and drivers
  const [allPlaces, setPlaces] = useState([]); // saved places, for the office only
  const [costNews, setCostNews] = useState([]); // costs that drivers added, changed or removed since this page was opened, newest first: for the office
  const socket = useRef(null);
  const [version, setVersion] = useState(0); // bumps when an admin changes something

  useEffect(() => {
    api('/routes').then(setRoutes).catch(() => {});
    api('/board').then(setBoard).catch(() => {});
    if (office) api('/places').then(setPlaces).catch(() => {});
  }, [version, office]);
  // A trip that ends by itself (arrival) sends no config change, so look at the buses too.
  const tripIds = Object.values(buses).map((b) => b.trip?.id).filter(Boolean).join();
  const seenTrips = useRef('');
  useEffect(() => {
    if (tripIds === seenTrips.current) return;
    seenTrips.current = tripIds;
    api('/board').then(setBoard).catch(() => {});
  }, [tripIds]);

  useEffect(() => {
    const s = connectSocket({ rests, driver });
    socket.current = s;
    let known = null; // what this page has loaded. After a reconnect it loads again only if something changed while we were away.
    const since = performance.now(); // when the first load began
    let again;
    const missed = () => { known = undefined; again ??= setTimeout(() => { again = undefined; if (s.connected && known === undefined) setVersion((v) => v + 1); }, RETRY_MS); };
    window.addEventListener('missed', missed);
    const loaded = (now, ago) => {
      if (now === known) return;
      // The first word of the server: what changed before this page began to load is in what it loaded.
      const has = known === null && ago > performance.now() - since + 1000;
      known = now;
      if (!has) setVersion((v) => v + 1);
    };
    s.on('connect', () => setConnected(true));
    s.on('config:now', loaded);
    s.on('config:changed', loaded);
    s.on('disconnect', () => setConnected(false));
    let fresh = [], drawing;
    s.on('buses:snapshot', (list) => { fresh = []; setArrived(true); setBuses((prev) => Object.fromEntries(list.map((b) => [b.busId, merge(prev[b.busId], b)]))); });
    s.on('waiting', setWaiting);
    s.on('ride', () => setRidden((n) => n + 1)); // the driver ticked my seat, or took it back
    s.on('spots', setSpots);
    s.on('sos', setSos);
    s.on('parcels', ({ trips }) => setCargo((c) => ({ ...c, ...Object.fromEntries(trips.map((id) => [id, (c[id] ?? 0) + 1])) })));
    let costNo = 0;
    s.on('cost', (list) => setCostNews((old) => [...list.map((c) => ({ ...c, key: ++costNo })).reverse(), ...old].slice(0, KEPT_EVENTS)));
    s.on('messages', ({ trip }) => setTalk((c) => ({ ...c, [trip]: (c[trip] ?? 0) + 1 })));
    s.on('driver:message', (m, got) => {
      got?.();
      if (read.current.has(m.id)) s.emit('driver:seen', m.id);
      else setMessages((l) => [...l.filter((x) => x.id !== m.id && (m.kind !== 'poke' || x.kind !== 'poke')), m]);
    });
    // With many vehicles there are many messages in a second: drawn together, or a slow phone does nothing else.
    const moved = (some) => {
      fresh.push(...some);
      drawing ??= setTimeout(() => {
        const list = fresh;
        fresh = []; drawing = undefined;
        setBuses((prev) => { const all = { ...prev }; for (const x of list) all[x.busId] = merge(all[x.busId], x); return all; });
      }, DRAW_MS);
    };
    s.on('bus:update', (b) => moved([b]));
    s.on('bus:updates', moved); // many vehicles, told together
    return () => { clearTimeout(drawing); clearTimeout(again); window.removeEventListener('missed', missed); s.close(); };
  }, []);

  const confirm = useCallback((m) => { read.current.add(m.id); setMessages((l) => l.filter((x) => x.id !== m.id)); socket.current?.emit('driver:seen', m.id); }, []);

  // "Online" can expire without a new message, so re-evaluate every 15s.
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 15000); return () => clearInterval(t); }, []);

  const now = Date.now();
  // A vehicle from outside is there only for its one trip.
  const seen = Object.values(buses).filter((b) => b.trip || !b.guest).map((b) => shownAs(b, now));
  const list = seen.filter((b) => inPlace(b.branchId));
  const everyone = follows ? seen : list, fleet = list.filter((b) => !b.guest);
  // What drivers did since this page was opened. Looked for after every drawing: a driver also goes quiet with no message.
  const [activity, setActivity] = useState([]);
  const before = useRef(new Map());
  useEffect(() => {
    if (!office || !connected) return;
    const news = changesOf(before.current, list);
    if (news.length) setActivity((old) => [...news.reverse(), ...old].slice(0, KEPT_EVENTS));
  });

  const places = useMemo(() => allPlaces.filter((p) => p.branchId == null || inPlace(p.branchId)), [allPlaces, inPlace]);

  const routes = useMemo(() => allRoutes.filter((r) => inPlace(r.branch_id)), [allRoutes, inPlace]);
  // A notice for the whole organization is read in every branch.
  const board = useMemo(() => allBoard && { ...allBoard, trips: allBoard.trips.filter((t) => inPlace(t.branchId)), notices: allBoard.notices?.filter((n) => n.branch_id == null || inPlace(n.branch_id)) }, [allBoard, inPlace]);

  const { lines, lineOf } = useMemo(() => {
    const byId = new Map(routes.map((r) => [r.id, r]));
    const running = (board?.trips ?? []).filter((t) => t.active);
    const ofTrip = new Map(running.map((t) => [t.id, {
      key: `trip-${t.id}`, id: t.routeId, tripId: t.id, name: t.routeName, color: t.color, custom: t.custom, note: t.note, direction: t.direction,
      stops: t.stops, path: t.path ?? (t.custom ? null : byId.get(t.routeId)?.[t.direction === 'outgoing' ? 'back' : 'path']), running: true,
    }]));
    const plain = new Map(routes.map((r) => [r.id, { key: `route-${r.id}`, ...r }]));
    const busy = new Set(running.map((t) => t.routeId));
    return {
      lines: [...[...plain.values()].filter((r) => !busy.has(r.id)), ...ofTrip.values()],
      lineOf: (bus) => ofTrip.get(bus?.trip?.id) ?? plain.get(bus?.routeId),
    };
  }, [routes, board]);

  const known = arrived && allRoutes !== NONE;
  // The same object until one of these changes: a moving bus is none of them.
  const steady = useMemo(() => ({ known, routes, board, lines, lineOf, places, connected, socket, version, cargo, waiting, ridden, spots, talk, sos, messages, confirm, costNews }),
    [known, routes, board, lines, lineOf, places, connected, version, cargo, waiting, ridden, spots, talk, sos, messages, confirm, costNews]);

  return (
    <Steady.Provider value={steady}>
      <Live.Provider value={{ ...steady, list, fleet, everyone, activity }}>{children}</Live.Provider>
    </Steady.Provider>
  );
}
