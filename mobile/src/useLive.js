import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { io } from 'socket.io-client';
import { fresh, kept, token } from './api.js';
import { serverUrl, findServer } from './server.js';

const NO_RIDERS = { waiting: { count: 0, faculty: 0, people: [] }, onboard: {} };
export const EXPIRED = 'Your login has expired. Please log in again.';

/** Live buses, routes and my own assignment. Disconnects while the app is in the background to save battery. */
export function useLive() {
  // Shown at once from the phone; the newest comes after the buses (see `load`).
  const [me, setMe] = useState(() => kept('/me'));
  const [routes, setRoutes] = useState(() => kept('/routes') ?? []);
  const [board, setBoard] = useState(() => kept('/board', true) ?? { trips: [], notices: [] }); // yesterday's trips are not today's
  const [loaded, setLoaded] = useState(false); // the server answered since the app opened
  const reload = useRef(() => {});
  const reconnect = useRef(async () => {});
  const [buses, setBuses] = useState({});
  const [connected, setConnected] = useState(false);
  const [waiting, setWaiting] = useState({}); // stop id -> students waiting there
  const [riders, setRiders] = useState(NO_RIDERS); // who is waiting and who is on a bus (public name and ID)
  const [error, setError] = useState(null);

  useEffect(() => {
    // Where the buses are comes first, over the live connection, as soon as it opens. The rest follows one by one,
    // smallest and most needed first, so on a weak connection it never stands in the way of the positions.
    const load = async () => {
      try {
        setMe(await fresh('/me'));
        setRoutes(await fresh('/routes'));
        setBoard(await fresh('/board'));
        setLoaded(true);
        setError(null);
      } catch (e) { setError(e.message); }
    };

    reload.current = load;
    let offline = false; // the login could not be refreshed, but is not expired
    let retry;
    let gone = false;

    const socket = io(serverUrl(), {
      transports: ['websocket'],
      autoConnect: false,
      auth: (done) => { token().then((t) => { offline = false; done({ token: t }); }, () => { offline = true; done({}); }); },
    });
    const stamp = (b) => ({ ...b, seenAt: Date.now() - (b.ageMs ?? 0) });
    socket.on('connect', () => { setConnected(true); load(); });
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', (e) => {
      setConnected(false);
      if (e.message !== 'unauthorized') search();
      if (e.message !== 'unauthorized') setError('Cannot reach the server. Trying again…');
      else if (!offline) return setError(EXPIRED);
      if (socket.active) return; // Socket.IO is already trying again
      clearTimeout(retry); // a refused connection is not retried by itself
      retry = setTimeout(() => { if (AppState.currentState === 'active') socket.connect(); }, 5000);
    });
    socket.on('config:changed', load);
    socket.on('buses:snapshot', (list) => setBuses(Object.fromEntries(list.map((b) => [b.busId, stamp(b)]))));
    socket.on('waiting', setWaiting);
    socket.on('riders', setRiders);
    socket.on('bus:update', (b) => { if (b) setBuses((all) => ({ ...all, [b.busId]: stamp(b) })); });

    reconnect.current = async () => {
      if (!(await findServer())) return;
      socket.disconnect();
      socket.io.uri = serverUrl();
      socket.connect();
    };
    // The address may have changed while we were away, for example on another Wi-Fi.
    let searchedAt = 0;
    const search = () => { if (Date.now() - searchedAt > 20_000) { searchedAt = Date.now(); findServer().then((ok) => { if (ok && !gone) socket.io.uri = serverUrl(); }); } };
    const follow = (s) => { if (s === 'active') socket.connect(); else if (s === 'background') socket.disconnect(); };
    // The computer may have another address today than when this phone logged in.
    findServer().then(() => { if (!gone) { socket.io.uri = serverUrl(); follow(AppState.currentState); } });
    const sub = AppState.addEventListener('change', follow);
    return () => { gone = true; clearTimeout(retry); sub.remove(); socket.close(); };
  }, []);

  const list = useMemo(() => Object.values(buses), [buses]);
  return { me, loaded, routes, trips: board.trips, notices: board.notices, waiting, riders, reload: () => reload.current(), reconnect: () => reconnect.current(), buses: list, connected, error };
}
