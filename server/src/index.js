import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { api } from './api.js';
import { pack, deliver } from './answers.js';
import { requireAuth, authenticate, noEntry } from './auth.js';
import { superApi } from './super.js';
import { attach, toOrg, toUser, busUpdate, welcome, lookAt, dropOrg } from './realtime.js';
import { filesIn } from './files.js';
import { mediaApi, forgetLostFiles } from './media.js';
import { appsApi } from './apps.js';
import { jsUpdates } from './js-updates.js';
import { expensesApi } from './expenses.js';
import { profileApi } from './profile.js';
import { dutyApi } from './duty.js';
import { branchApi } from './branches.js';
import { transportApi, forgetOldProof, phoneSeats } from './transport.js';
import { forgetOldPictures } from './goods.js';
import { plannerApi, startPlanner } from './planner.js';
import { pushApi } from './push.js';
import { startReminders } from './reminders.js';
import { fleetApi, fillKm } from './fleet.js';
import { relationsApi } from './relations.js';
import { sightApi } from './sight-api.js';
import { loadSight } from './sight.js';
import { placesApi } from './places.js';
import { instantApi, guestApi, endForgotten } from './instant.js';
import { rideApi } from './ridecode.js';
import { requestsApi } from './requests.js';
import { ownerApi } from './owner.js';
import { contactApi, greet, tellOffice, lookForSilence, SWEEP_MS } from './contact.js';
import { keepLive, live, sync, MAX_ITEMS } from './sync.js';
import { forgetActivity } from './activity.js';
import { allOrgs } from './orgs.js';
import { billingOf, tripsMayFinish } from './billing.js';
import { endOverrun } from './overrun.js';
import { all, get, run } from './db.js';
import { ingest, closeTrip, activeTrip, everyBus, busForDriver, busFor, validFix, reload, snapshot, tripsRunning } from './tracking.js';
import { ensureDebugDriver } from './debug-driver.js';

import { onWaiting, counts, spots } from './waiting.js';
import * as riders from './riders.js';
import { addLog, installConsoleCapture } from './logs.js';

installConsoleCapture();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
// Browsers may call the API only from the sites in CORS_ORIGIN (comma separated); native apps send no origin.
// With neither NODE_ENV=production nor CORS_ORIGIN, that is in development, any origin may.
const PRODUCTION_ORIGINS = ['https://localhost', 'capacitor://localhost']; // the wrapped web app
const extraOrigins = (process.env.CORS_ORIGIN || '').split(',').map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean);
const origins = extraOrigins.length || process.env.NODE_ENV === 'production' ? [...new Set([...PRODUCTION_ORIGINS, ...extraOrigins])] : true;

const app = express();
app.set('trust proxy', 1);
// The map's pictures: OpenStreetMap answers 403 to a page that does not say which site it is. Only the site is told, never the page.
app.use(helmet({ contentSecurityPolicy: false, referrerPolicy: { policy: 'strict-origin-when-cross-origin' } }));
app.use(cors({ origin: origins }));
app.use(express.json({ limit: '50kb' }));
// Slow or costly mobile data: answers bigger than 1 KB (routes with their roads, the day's trips) go zipped, about 5x smaller.
// Phones and browsers unzip by themselves. Every answer has an ETag; a phone that already has it gets a tiny 304.
// The 304 is decided here: Express skips it when a request also says "no-cache", which some fetch versions add by themselves.
app.use('/api', (req, res, next) => {
  const send = res.send.bind(res);
  res.sendPack = (p) => deliver(req, res, p, send);
  res.send = (body) => (typeof body !== 'string' || res.getHeader('Content-Encoding') ? send(body) : res.sendPack(pack(body)));
  next();
});

// Brute-force protection on login/register
// A whole base shares one address, so guessing is limited per account; the address limit only stops floods.
const WINDOW = { windowMs: 15 * 60_000, standardHeaders: true, legacyHeaders: false };
app.use('/api/auth', rateLimit({ ...WINDOW, limit: 600 }));
app.use('/api/auth/login', rateLimit({ ...WINDOW, limit: 20, skipSuccessfulRequests: true, keyGenerator: (r) => `login:${String(r.body?.email ?? '').trim().toLowerCase().slice(0, 120)}` }));

const server = http.createServer(app);
// A phone that lost its signal is noticed in ~15 s (default 45 s), so the app reconnects and shows "Offline" sooner.
// perMessageDeflate: live bus messages are zipped when both sides can, so they cost less data on a weak connection.
const io = new Server(server, { cors: { origin: origins }, pingInterval: 8000, pingTimeout: 7000, perMessageDeflate: { threshold: 512, zlibDeflateOptions: { level: 1 }, concurrencyLimit: 4 } });
// A page that unzips by itself (realtime.js) is not offered the zipping of the WebSocket library.
server.prependListener('upgrade', (req) => { if (/[?&]z=1(&|$)/.test(req.url)) delete req.headers['sec-websocket-extensions']; });
attach(io);

// ---- REST fallback for GPS fixes (used by the Android background-location plugin) ----
app.post('/api/driver/location', requireAuth(['driver']), rateLimit({ windowMs: 1000, limit: 2, keyGenerator: (r) => String(r.user?.id ?? r.ip) }), (req, res) => {
  const bus = busFor(req.user, req.headers['x-bus-id']);
  if (!bus) return res.status(409).json({ error: 'No bus assigned to this driver' });
  if (!validFix(req.body)) return res.status(400).json({ error: 'Invalid location' });
  keepLive(activeTrip(bus.id), bus.id, req.body);
  const v = ingest(bus.id, req.body);
  busUpdate(v);
  res.json({ ok: true, trip: v.trip?.id ?? null }); // null after arrival: the app then stops sharing
});

app.post('/api/driver/stop', requireAuth(['driver']), (req, res) => {
  const bus = busFor(req.user, req.headers['x-bus-id']);
  // A phone that was offline may tell us late. It names its trip, so that a newer one is left alone.
  const stale = req.body?.trip != null && Number(req.body.trip) !== activeTrip(bus?.id)?.id;
  if (bus && !stale) busUpdate(closeTrip(bus.id, 'driver'));
  res.json({ ok: true });
});

app.use('/api', jsUpdates, appsApi); // for everybody, also without a login
app.use('/api/super', superApi);
app.use('/api/admin', branchApi);
app.use('/api', transportApi);
app.use('/api', mediaApi);
app.use('/api', plannerApi);
app.use('/api', pushApi);
app.use('/api', fleetApi);
app.use('/api', expensesApi);
app.use('/api', profileApi);
app.use('/api', dutyApi);
app.use('/api', relationsApi);
app.use('/api', sightApi);
await loadSight();
app.use('/api/guest', guestApi); // the only thing an instant link opens
app.use('/api', placesApi);
app.use('/api', instantApi);
app.use('/api', contactApi);
app.use('/api', rideApi);
app.use('/api', requestsApi);
app.use('/api', ownerApi);
app.use('/api', api);
app.use('/api', (err, req, res, _next) => {
  addLog({ source: 'api', level: 'error', message: err.message, detail: err.stack ?? '', route: `${req.method} ${req.originalUrl}` });
  console.error('[api]', err.message);
  res.status(err.status || 500).json({ error: err.status ? err.message : 'Server error' });
});
app.get('/healthz', (_req, res) => res.json({ ok: true })); // the process runs
app.get('/readyz', (_req, res) => get('SELECT 1 AS ok').then(() => res.json({ ok: true }), () => res.status(503).json({ ok: false }))); // and reaches its database: watch this one

// ---- Realtime ----
io.use(async (socket, next) => {
  try {
    const user = socket.data.user = await authenticate(socket.handshake.auth?.token);
    const no = noEntry(user);
    if (no) return next(Object.assign(new Error('no_entry'), { data: no }));
    next();
  } catch (e) {
    // 'unauthorized' logs the person out, so it is only for a login that really is bad.
    next(new Error(e.badLogin || e.expose ? 'unauthorized' : 'unavailable'));
  }
});

const onRoad = new Set(); // organizations with somebody waiting
onWaiting((org, served) => {
  toOrg(org, 'waiting', counts(org));
  const list = spots(org);
  if (list.length || onRoad.delete(org)) toOrg(org, 'spots', list);
  if (list.length) onRoad.add(org);
  for (const id of served) toUser(id, 'waited', true); // a bus has been there, the trip is over, or it is too long ago
});
// Who is on a bus is written down, one change after the other, and their phone hears of it when the driver said it.
let writing = Promise.resolve();
riders.onRide(({ userId, orgId, tripId, busId, since, state, gone }, told) => {
  writing = writing.then(() => (gone ? run('DELETE FROM riding WHERE user_id = ?', userId)
    : run('INSERT INTO riding (user_id,org_id,trip_id,bus_id,since,state) VALUES (?,?,?,?,?,?) ON CONFLICT (user_id) DO UPDATE SET org_id = excluded.org_id, trip_id = excluded.trip_id, bus_id = excluded.bus_id, since = excluded.since, state = excluded.state', userId, orgId, tripId, busId, since, state)))
    .catch((e) => console.error('[riding]', e.message));
  if (told) toUser(userId, 'ride', true);
});
const ridden = await all('SELECT r.*, u.name, u.member_id, u.priority, u.email, u.branch_id FROM riding r JOIN users u ON u.id = r.user_id');
riders.bringBack(ridden);
for (const id of new Set(ridden.map((r) => r.trip_id))) phoneSeats.recount(id).catch((e) => console.error('[seats]', e.message));
riders.onRiders((org) => toOrg(org, 'riders', riders.summary(org)));
// Requests of a customer whose time is over are refused at once; this closes the connections that are still open.
// Trips that were on the road then may be finished for some hours; after those they end here.
setInterval(() => {
  for (const o of allOrgs()) {
    if (billingOf(o).state !== 'expired') continue;
    endOverrun(o).forEach(busUpdate);
    if (!tripsMayFinish(o) || !tripsRunning(o.id).length) dropOrg(o.id);
  }
}, Number(process.env.EXPIRY_SWEEP_MS) || 60_000).unref();
const cleanUp = () => forgetOldProof().then(forgetOldPictures).then(forgetLostFiles).then(forgetActivity).catch((e) => console.error('[files] clean-up:', e.message));
cleanUp();
setInterval(cleanUp, 86_400_000).unref();
startPlanner();
startReminders();
endForgotten();
setInterval(endForgotten, 600_000).unref();
const kms = () => fillKm().catch((e) => console.error('[fleet]', e.message));
setTimeout(kms, 60_000).unref(); // a free server sleeps often: it may never be awake for an hour
setInterval(kms, 3_600_000).unref();
setInterval(lookForSilence, SWEEP_MS).unref();
setInterval(() => riders.prune(everyBus()), 10_000).unref();
// While a new version starts, the one before it goes on for about a minute: it still starts and ends trips, and only writes
// that in the database. So look there once more when it has gone, and tell those for whom something is different.
const tripsOf = (org) => snapshot(org).map((b) => `${b.busId}:${b.trip?.id}:${b.driverId}`).join();
setTimeout(async () => {
  const before = new Map(allOrgs().map((o) => [o.id, tripsOf(o.id)]));
  await reload().catch((e) => console.error('[db]', e.message));
  for (const o of allOrgs()) if (tripsOf(o.id) !== before.get(o.id)) { toOrg(o.id, 'config:changed'); toOrg(o.id, 'buses:snapshot', snapshot(o.id)); }
}, Number(process.env.SECOND_LOOK_MS) || 100_000).unref();
// Two phones with the same account would make the bus jump between them. The one on which Start was pressed last drives.
const phones = new Map(); // driver id -> the name that this phone gave itself
function drivesWith(driverId, fix) {
  const phone = fix?.phone;
  if (typeof phone !== 'string' || phone.length > 12) return true; // an older page
  if (fix.starts || !phones.has(driverId)) phones.set(driverId, phone);
  return phones.get(driverId) === phone;
}

io.on('connection', (socket) => {
  welcome(socket);
  if (socket.data.user.role === 'driver') greet(socket);
  tellOffice(socket);
  socket.on('view', (view) => lookAt(socket, view)); // a rider looks at other routes
  socket.on('here', (ack) => { if (typeof ack === 'function') ack(); }); // a page asks if its connection still works
  // What the phone kept while it had no internet, and the end of a trip: the same as POST /api/driver/sync.
  socket.on('driver:sync', async (d, ack) => {
    if (typeof ack !== 'function') return;
    const { id, role } = socket.data.user;
    if (role !== 'driver') return ack({ error: 'forbidden' });
    if (!Array.isArray(d?.items) || d.items.length > MAX_ITEMS) return ack({ error: 'invalid' });
    socket.data.drives = true;
    try {
      if (d.newest) busUpdate((await live(id, d.newest, d.sentAt)).view);
      const { views, trip } = await sync(id, d.items, d.sentAt);
      views.forEach(busUpdate);
      ack({ ok: true, trip });
    } catch (e) {
      console.error('[sync]', e.message);
      ack({ error: 'Server error' }); // nothing is lost: the phone keeps it and sends it again
    }
  });
  let last = 0;
  socket.on('driver:location', (fix, ack) => {
    if (socket.data.user.role !== 'driver') return ack?.({ error: 'forbidden' });
    if (!drivesWith(socket.data.user.id, fix)) return ack?.({ error: 'elsewhere' });
    const now = Date.now();
    if (now - last < 900) return ack?.({ error: 'too fast' }); // ~1 fix/sec max
    last = now;
    if (!validFix(fix)) return ack?.({ error: 'invalid' });
    const bus = busForDriver(socket.data.user.id);
    if (!bus) return ack?.({ error: 'no bus assigned' });
    socket.data.drives = true;
    keepLive(activeTrip(bus.id), bus.id, fix);
    busUpdate(ingest(bus.id, fix));
    ack?.({ ok: true });
  });
});

// ---- Serve the built web app (production) ----
const dist = path.join(__dirname, '..', '..', 'web', 'dist');
if (fs.existsSync(dist)) {
  // The name of these files changes with what is in them, so a browser keeps them for good. The build put them there zipped
  // too (web/vite.config.js): doing it here would keep everybody else waiting.
  app.get(/^\/assets\/([\w.-]+\.(?:js|css))$/, (req, res, next) => {
    const file = path.join(dist, 'assets', req.params[0]);
    if (!fs.existsSync(file)) return next();
    res.set({ 'Cache-Control': 'public, max-age=31536000, immutable', Vary: 'Accept-Encoding' }).type(path.extname(file));
    const takes = req.headers['accept-encoding'] ?? '';
    const [how, end] = [['br', '.br'], ['gzip', '.gz']].find(([x, e]) => new RegExp(`\\b${x}\\b`).test(takes) && fs.existsSync(file + e)) ?? [];
    if (how) res.set('Content-Encoding', how);
    res.sendFile(file + (end ?? ''));
  });
  app.use(express.static(dist));
  app.get(/^\/(?!api|socket\.io|assets\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

await ensureDebugDriver();
server.listen(PORT, () => console.log(`Bahonix server on http://localhost:${PORT}, files in ${filesIn}`));

// The host asks us to stop. The new version runs already, and everybody coming to it in the same second is the most work it
// ever has: so the drivers go first and the others little by little.
const LEAVE_MS = Number(process.env.LEAVE_MS) || 12_000; // the host waits 30 s
process.once('SIGTERM', () => {
  server.close(() => process.exit(0)); // takes nobody new, finishes what is being answered, and waits for those who are connected
  for (const s of io.sockets.sockets.values()) setTimeout(() => s.conn.close(), s.data.user.role === 'driver' ? 0 : Math.random() * LEAVE_MS);
  setTimeout(() => process.exit(0), LEAVE_MS + 8000).unref();
});

export { app, server };
