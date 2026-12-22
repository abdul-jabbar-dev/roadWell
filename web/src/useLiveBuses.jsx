import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, connectSocket } from './api.js';

const TRAIL_POINTS = 100;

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
  return { ...b, heading, trail, seenAt: Date.now() - (b.ageMs ?? 0) };
}

const Live = createContext(null);
export const useLiveBuses = () => useContext(Live);

/**
 * Routes, today's trips and the live state of every bus. One connection, shared by every screen.
 * `lines` is what to draw: each running trip as it really drives (it may differ from its route),
 * and the plain route where no trip is running.
 */
export function LiveProvider({ children }) {
  const [routes, setRoutes] = useState([]);
  const [board, setBoard] = useState(null);
  const [buses, setBuses] = useState({});
  const [connected, setConnected] = useState(false);
  const [waiting, setWaiting] = useState({}); // stop id -> how many students are waiting there
  const socket = useRef(null);
  const [version, setVersion] = useState(0); // bumps when an admin changes something

  useEffect(() => {
    api('/routes').then(setRoutes).catch(() => {});
    api('/board').then(setBoard).catch(() => {});
  }, [version]);
  // A trip that ends by itself (arrival) sends no config change, so look at the buses too.
  const tripIds = Object.values(buses).map((b) => b.trip?.id ?? 0).join();
  useEffect(() => {
    if (tripIds) api('/board').then(setBoard).catch(() => {});
  }, [tripIds]);

  useEffect(() => {
    const s = connectSocket();
    socket.current = s;
    // Reload after a reconnect too: changes may have happened while we were away.
    s.on('connect', () => { setConnected(true); setVersion((v) => v + 1); });
    s.on('config:changed', () => setVersion((v) => v + 1));
    s.on('disconnect', () => setConnected(false));
    s.on('buses:snapshot', (list) => setBuses((prev) => Object.fromEntries(list.map((b) => [b.busId, merge(prev[b.busId], b)]))));
    s.on('waiting', setWaiting);
    s.on('bus:update', (b) => setBuses((prev) => ({ ...prev, [b.busId]: merge(prev[b.busId], b) })));
    return () => s.close();
  }, []);

  // "Online" can expire without a new message, so re-evaluate every 15s.
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 15000); return () => clearInterval(t); }, []);

  const now = Date.now();
  const list = Object.values(buses).map((b) => ({ ...b, online: b.online && now - b.seenAt < 60000 }));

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

  return <Live.Provider value={{ routes, board, lines, lineOf, list, connected, socket, version, waiting }}>{children}</Live.Provider>;
}
