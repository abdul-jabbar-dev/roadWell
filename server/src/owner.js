// The panel of the one who owns the product: who subscribes, how much they use it, and the payments that wait for a yes.
// It is not a role of any account. One email and password from the server's settings, and locked until they are set.
import crypto from 'node:crypto';
import express from 'express';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { all, get, run } from './db.js';
import { allOrgs, orgOf, loadOrgs } from './orgs.js';
import { billingOf, paymentView, PLANS } from './billing.js';
import { wish, paid, offerFor, record } from './sales.js';
import { paidPlace } from './busplaces.js';
import { reload, snapshot } from './tracking.js';
import { forgetSessions } from './auth.js';
import { sendFile } from './files.js';
import { parse, idOf, inTurn } from './transport.js';
import { toOrg } from './realtime.js';

const EMAIL = process.env.OWNER_EMAIL?.trim().toLowerCase(), PASSWORD = process.env.OWNER_PASSWORD ?? '';
export const ownerOpen = !!EMAIL && PASSWORD.length >= 10;
// Its own key, so it never fits a customer's login; another password ends every session.
const KEY = crypto.createHmac('sha256', process.env.JWT_SECRET || crypto.randomBytes(32)).update(`owner:${EMAIL}:${PASSWORD}`).digest();
const same = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(a).digest(), crypto.createHash('sha256').update(b).digest());
const log = (what, org = null, detail = '') => run('INSERT INTO owner_log (at, what, org_id, detail) VALUES (?,?,?,?)', Date.now(), what, org, detail);

export const ownerApi = express.Router();
ownerApi.use('/owner', (_req, res, next) => (ownerOpen ? next() : res.status(503).json({ error: 'The owner panel is locked: its settings are not set on the server', code: 'locked' })));

const tries = rateLimit({ windowMs: 15 * 60_000, limit: 10, skipSuccessfulRequests: true, message: { error: 'Too many tries. Wait 15 minutes.' } });
ownerApi.post('/owner/login', tries, async (req, res) => {
  const d = parse(z.object({ email: z.string().max(200), password: z.string().max(200) }), req.body, res);
  if (!d) return;
  const email = same(d.email.trim().toLowerCase(), EMAIL), password = same(d.password, PASSWORD); // both, whichever was wrong
  if (!email || !password) return res.status(401).json({ error: 'Wrong email or password' });
  await log('login');
  res.json({ token: jwt.sign({ owner: true }, KEY, { algorithm: 'HS256', expiresIn: '12h' }) });
});

ownerApi.use('/owner', (req, res, next) => {
  try { jwt.verify(req.headers.authorization?.replace(/^Bearer /, '') ?? '', KEY, { algorithms: ['HS256'] }); next(); } catch { res.status(401).json({ error: 'Log in again' }); }
});

/** Customers with what they use and pay, the counts over them, and the payment screenshots nobody has answered. */
ownerApi.get('/owner/overview', async (_req, res) => {
  const since = Date.now() - 30 * 86_400_000;
  const [buses, people, trips, parcels, receipts, decided, entries] = await Promise.all([
    all('SELECT org_id, COUNT(*) AS n FROM buses WHERE guest = FALSE AND off_at IS NULL GROUP BY org_id'),
    all("SELECT org_id, role, COUNT(*) AS n FROM users WHERE status = 'active' AND guest = FALSE AND org_id IS NOT NULL GROUP BY org_id, role"),
    all('SELECT org_id, COUNT(*) AS n, MAX(created_at) AS last FROM dispatches WHERE created_at > ? GROUP BY org_id', since),
    all('SELECT org_id, COUNT(*) AS n FROM parcels WHERE created_at > ? GROUP BY org_id', since),
    all("SELECT id, org_id, title, wish, created_at FROM files WHERE kind = 'receipt' ORDER BY id DESC LIMIT 200"),
    all('SELECT file_id, state, note FROM owner_requests ORDER BY at DESC LIMIT 1000'),
    all('SELECT at, what, org_id, detail FROM owner_log ORDER BY id DESC LIMIT 30'),
  ]);
  const of = (rows) => new Map(rows.map((r) => [r.org_id, r])), bus = of(buses), trip = of(trips), parcel = of(parcels);
  const answer = new Map(decided.map((r) => [Number(r.file_id), r]));
  const customers = allOrgs().map((o) => {
    const b = billingOf(o);
    return {
      id: o.id, name: o.name, status: o.status, freeLeft: hasFree(o), state: b.state, plan: b.plan, until: b.until, maxBuses: b.maxBuses, createdAt: Number(o.created_at),
      buses: Number(bus.get(o.id)?.n ?? 0), trips30: Number(trip.get(o.id)?.n ?? 0), lastTrip: trip.get(o.id) ? Number(trip.get(o.id).last) : null, parcels30: Number(parcel.get(o.id)?.n ?? 0),
      people: Object.fromEntries(people.filter((p) => p.org_id === o.id).map((p) => [p.role, Number(p.n)])),
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
  // What each waiting receipt's choice costs, worked out here as at approval: never a number the customer sent.
  const requests = await Promise.all(receipts.map(async (r) => {
    const state = answer.get(r.id)?.state ?? 'new', asked = r.wish ? JSON.parse(r.wish) : null;
    const q = asked && state === 'new' && orgOf(r.org_id) ? await offerFor(r.org_id, asked) : null;
    return { id: r.id, orgId: r.org_id, name: orgOf(r.org_id)?.name ?? '', transaction: r.title, wish: asked, amount: asked?.amount ?? q?.amount ?? null, vehicles: await namesOf(r.org_id, asked?.vehicles), problem: q?.error ?? null, at: Number(r.created_at), state, note: answer.get(r.id)?.note ?? '' };
  }));
  const count = (key) => customers.reduce((n, c) => ({ ...n, [c[key] ?? 'none']: (n[c[key] ?? 'none'] ?? 0) + 1 }), {});
  res.json({
    totals: { customers: customers.length, states: count('state'), plans: count('plan'), buses: customers.reduce((n, c) => n + c.buses, 0) },
    customers,
    requests,
    log: entries.map((e) => ({ at: Number(e.at), what: e.what, name: e.org_id ? orgOf(Number(e.org_id))?.name ?? '' : '', detail: e.detail })),
    plans: Object.keys(PLANS),
  });
});

/** The vehicles a receipt names, as words for the owner. */
async function namesOf(orgId, ids) {
  if (!ids?.length) return [];
  const rows = await all('SELECT id, name, plate FROM buses WHERE org_id = ? AND guest = FALSE', orgId);
  return rows.filter((b) => ids.includes(Number(b.id))).map((b) => `${b.name} (${b.plate})`);
}

const receipt = (req) => get("SELECT * FROM files WHERE id = ? AND kind = 'receipt'", idOf(req.params.id));
const gone = (res) => res.status(404).json({ error: 'No such request' });
ownerApi.get('/owner/requests/:id/file', async (req, res) => sendFile(res, await receipt(req), 'private, no-store', () => gone(res)));

/** What the chosen plan would cost this customer, and what `activate` needs to be sure nothing changed meanwhile. */
ownerApi.get('/owner/orgs/:id/quote', async (req, res) => {
  const d = parse(wish, req.query, res), org = orgOf(idOf(req.params.id));
  if (!d) return;
  if (!org) return res.status(404).json({ error: 'No such organization' });
  const q = await offerFor(org.id, d), b = billingOf(org);
  res.status(q.error ? 400 : 200).json({ ...q, after: b.until, have: b.maxBuses, payments: (await all('SELECT * FROM payments WHERE org_id = ? ORDER BY from_at DESC LIMIT 5', org.id)).map(paymentView) });
});

/** Free time that is left: the trial, or its days of grace, of who has not bought anything. */
const hasFree = (org) => org.paid_until == null && billingOf(org).state !== 'expired';

/** Ends that free time now: from here on only a bought plan opens the service. Trips on the road get their hours to finish. */
ownerApi.post('/owner/orgs/:id/end-trial', async (req, res) => {
  const id = idOf(req.params.id);
  if (!orgOf(id)) return res.status(404).json({ error: 'No such organization' });
  await inTurn(`owner${id}`, async () => {
    if (!hasFree(orgOf(id))) return res.status(409).json({ error: 'There is no free time to cancel' });
    const now = Date.now();
    await run('UPDATE organizations SET trial_until = ?, trial_stopped = ? WHERE id = ?', now, now, id);
    await loadOrgs();
    await log('trial cancelled', id);
    toOrg(id, 'config:changed');
    return res.json({ ok: true });
  });
});

/** The money arrived: write the payment down, which starts or extends the plan. With `request`, that screenshot is answered. */
ownerApi.post('/owner/orgs/:id/activate', async (req, res) => {
  const d = parse(paid.extend({ request: z.number().int().positive().optional() }), req.body, res), id = idOf(req.params.id);
  if (!d) return;
  if (!orgOf(id)) return res.status(404).json({ error: 'No such organization' });
  const { request, ...payment } = d;
  await inTurn(`owner${id}`, async () => {
    const sent = request ? await get("SELECT wish, created_at FROM files WHERE id = ? AND org_id = ? AND kind = 'receipt'", request, id) : null;
    if (request && !sent) return gone(res);
    if (request && (await all('SELECT 1 AS x FROM owner_requests WHERE file_id = ?', request)).length) return res.status(409).json({ error: 'This request is answered already' });
    const { status, data, ...wrong } = await record(id, payment, null, sent ? Number(sent.created_at) : null);
    if (!data) return res.status(status).json(wrong);
    if (request) await run('INSERT INTO owner_requests (file_id, org_id, state, at) VALUES (?,?,?,?)', request, id, 'approved', Date.now());
    await log('activated', id, `${payment.plan ?? payment.kind}, ${payment.buses} buses${payment.days ? `, ${payment.days} days` : ''}, ${payment.method}`);
    // The vehicles that were paid for go on now, as many as were approved.
    const ids = payment.kind === 'add' && sent?.wish ? (JSON.parse(sent.wish).vehicles ?? []).slice(0, payment.buses) : [];
    for (const bus of ids) {
      if (!(await get('SELECT 1 AS x FROM buses WHERE id = ? AND org_id = ? AND off_at IS NOT NULL', bus, id))) continue;
      await paidPlace(id, () => run('UPDATE buses SET off_at = NULL WHERE id = ? AND org_id = ?', bus, id));
    }
    if (ids.length) { await reload(); forgetSessions(); toOrg(id, 'buses:snapshot', snapshot(id)); }
    toOrg(id, 'config:changed');
    return res.status(201).json(data);
  });
});

ownerApi.post('/owner/requests/:id/reject', async (req, res) => {
  const d = parse(z.object({ note: z.string().trim().max(200).default('') }), req.body ?? {}, res);
  if (!d) return;
  const f = await receipt(req);
  if (!f) return gone(res);
  if ((await all('SELECT 1 AS x FROM owner_requests WHERE file_id = ?', f.id)).length) return res.status(409).json({ error: 'This request is answered already' });
  await run('INSERT INTO owner_requests (file_id, org_id, state, note, at) VALUES (?,?,?,?,?)', f.id, f.org_id, 'rejected', d.note, Date.now());
  await log('rejected', f.org_id, d.note);
  res.json({ ok: true });
});
