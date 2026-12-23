import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync, brotliCompressSync, constants as zlib } from 'node:zlib';
import { createHash } from 'node:crypto';
import { Server } from 'socket.io';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { api } from './api.js';
import { requireAuth, authenticate, noEntry } from './auth.js';
import { superApi } from './super.js';
import { attach, toOrg, busUpdate, welcome, dropOrg } from './realtime.js';
import { filesIn } from './files.js';
import { mediaApi, forgetLostFiles } from './media.js';
import { expensesApi } from './expenses.js';
import { branchApi } from './branches.js';
import { transportApi, forgetOldProof } from './transport.js';
import { forgetOldPictures } from './goods.js';
import { plannerApi, startPlanner } from './planner.js';
import { fleetApi, fillKm } from './fleet.js';
import { relationsApi } from './relations.js';
import { placesApi } from './places.js';
import { instantApi, guestApi, endForgotten } from './instant.js';
import { contactApi, greet, tellOffice, lookForSilence, SWEEP_MS } from './contact.js';
import { keepLive } from './sync.js';
import { forgetActivity } from './activity.js';
import { allOrgs } from './orgs.js';
import { billingOf } from './billing.js';
import { get } from './db.js';
import { ingest, closeTrip, activeTrip, everyBus, busForDriver, busFor, validFix } from './tracking.js';
import { ensureDebugDriver } from './debug-driver.js';

import { onWaiting, counts } from './waiting.js';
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
  const zip = /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
  const send = res.send.bind(res);
  res.send = (body) => {
    if (typeof body !== 'string' || res.getHeader('Content-Encoding')) return send(body);
    const big = zip && body.length > 1024;
    const tag = `W/"${createHash('sha1').update(body).digest('base64url').slice(0, 27)}${big ? '-z' : ''}"`;
    res.setHeader('ETag', tag);
    res.append('Vary', 'Accept-Encoding');
    if (req.method === 'GET' && res.statusCode === 200 && req.headers['if-none-match'] === tag) return res.status(304).end();
    if (!big) return send(body);
    res.setHeader('Content-Encoding', 'gzip');
    return send(gzipSync(body, { level: 6 }));
  };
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

app.use('/api/super', superApi);
app.use('/api/admin', branchApi);
app.use('/api', transportApi);
app.use('/api', mediaApi);
app.use('/api', plannerApi);
app.use('/api', fleetApi);
app.use('/api', expensesApi);
app.use('/api', relationsApi);
app.use('/api/guest', guestApi); // the only thing an instant link opens
app.use('/api', placesApi);
app.use('/api', instantApi);
app.use('/api', contactApi);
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

onWaiting((org) => toOrg(org, 'waiting', counts(org)));
riders.onRiders((org) => toOrg(org, 'riders', riders.summary(org)));
// Requests of a customer whose time is over are refused at once; this closes the connections that are still open.
setInterval(() => { for (const o of allOrgs()) if (billingOf(o).state === 'expired') dropOrg(o.id); }, 60_000).unref();
const cleanUp = () => forgetOldProof().then(forgetOldPictures).then(forgetLostFiles).then(forgetActivity).catch((e) => console.error('[files] clean-up:', e.message));
cleanUp();
setInterval(cleanUp, 86_400_000).unref();
startPlanner();
endForgotten();
setInterval(endForgotten, 600_000).unref();
setInterval(() => fillKm().catch((e) => console.error('[fleet]', e.message)), 3_600_000).unref();
setInterval(lookForSilence, SWEEP_MS).unref();
setInterval(() => riders.prune(everyBus()), 10_000).unref();
io.on('connection', (socket) => {
  welcome(socket);
  if (socket.data.user.role === 'driver') greet(socket);
  tellOffice(socket);
  let last = 0;
  socket.on('driver:location', (fix, ack) => {
    if (socket.data.user.role !== 'driver') return ack?.({ error: 'forbidden' });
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
  // The name of these files changes with what is in them: zipped once, and a browser keeps them for good.
  // Brotli is about 15% smaller than gzip, which is seconds on 2G. Every browser takes it over https.
  const zipped = new Map();
  const ZIP = { br: (raw) => brotliCompressSync(raw, { params: { [zlib.BROTLI_PARAM_QUALITY]: 11 } }), gzip: (raw) => gzipSync(raw, { level: 9 }) };
  app.get(/^\/assets\/([\w.-]+\.(?:js|css))$/, (req, res, next) => {
    const file = path.join(dist, 'assets', req.params[0]);
    if (!fs.existsSync(file)) return next();
    res.set({ 'Cache-Control': 'public, max-age=31536000, immutable', Vary: 'Accept-Encoding' }).type(path.extname(file));
    const takes = req.headers['accept-encoding'] ?? '';
    const how = ['br', 'gzip'].find((x) => new RegExp(`\\b${x}\\b`).test(takes));
    if (!how) return res.sendFile(file);
    if (!zipped.has(how + file)) zipped.set(how + file, ZIP[how](fs.readFileSync(file)));
    res.set('Content-Encoding', how).send(zipped.get(how + file));
  });
  app.use(express.static(dist));
  app.get(/^\/(?!api|socket\.io|assets\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

await ensureDebugDriver();
server.listen(PORT, () => console.log(`Routewell server on http://localhost:${PORT}, files in ${filesIn}`));

// The host asks us to stop before a new version starts: finish what is being answered, then go.
process.on('SIGTERM', () => {
  io.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 8000).unref();
});

export { app, server };
