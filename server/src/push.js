// Notifications that reach a phone while the app is closed (Web Push). Each device whose owner allowed it has one line in
// push_subs. What is worth saying is decided in reminders.js; here it is only delivered, zipped up so that nobody on the way
// can read it, and a device that is gone is forgotten.
import express from 'express';
import { z } from 'zod';
import { all, get, run } from './db.js';
import { requireAuth } from './auth.js';
import { parse } from './transport.js';
import { hasStop } from './tracking.js';

// The server calls the address that a browser names, so only the known services of the browsers are called.
const SERVICES = /^(fcm\.googleapis\.com|jmt17\.google\.com|[\w-]+\.push\.services\.mozilla\.com|[\w-]+\.notify\.windows\.com|[\w-]+\.push\.apple\.com)$/;
const TEST = process.env.PUSH_TEST_URL; // a service of our own, for the tests
const known = (endpoint) => { try { const u = new URL(endpoint); return (u.protocol === 'https:' && !u.port && !u.username && SERVICES.test(u.hostname)) || (!!TEST && endpoint.startsWith(TEST)); } catch { return false; } };
const DEVICES = 5;            // of one person; the oldest goes
const AT_ONCE = 8, WAIT_MS = 10_000, AGAIN_MS = Number(process.env.PUSH_AGAIN_MS) || 5000;

/** Made once and kept: with other keys every device would have to be asked again. */
let keys;
const vapid = () => (keys ??= (async () => {
  const web = await import('web-push'); // only when somebody wants a notification
  const read = () => get('SELECT public_key, private_key FROM push_keys WHERE id = 1');
  let k = await read();
  if (!k) {
    const fresh = web.generateVAPIDKeys();
    await run('INSERT INTO push_keys (id, public_key, private_key) VALUES (1, ?, ?) ON CONFLICT DO NOTHING', fresh.publicKey, fresh.privateKey);
    k = await read(); // another server may have been first
  }
  return { web, subject: process.env.RENDER_EXTERNAL_URL?.startsWith('https://') ? process.env.RENDER_EXTERNAL_URL : 'https://example.com', publicKey: k.public_key, privateKey: k.private_key };
})().catch((e) => { keys = undefined; throw e; }));

async function sendOne(sub, { tag, title, body, url, seconds, urgent }, again = true) {
  const { web, ...vapidDetails } = await vapid();
  const r = web.generateRequestDetails({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify({ tag, title, body, url }),
    { TTL: Math.max(30, Math.round(seconds)), urgency: urgent ? 'high' : 'normal', topic: tag, vapidDetails }); // `topic`: a phone that was off gets only the newest
  const res = await fetch(sub.endpoint, { method: 'POST', headers: r.headers, body: r.body, redirect: 'error', signal: AbortSignal.timeout(WAIT_MS) }).catch((e) => ({ status: 0, reason: e.name }));
  await res.body?.cancel?.();
  if (res.status >= 200 && res.status < 300) return true;
  if ([401, 403, 404, 410].includes(res.status)) { await run('DELETE FROM push_subs WHERE id = ?', sub.id); return false; } // switched off, or the app was removed
  if (again && (res.status === 0 || res.status === 429 || res.status >= 500)) { await new Promise((ok) => setTimeout(ok, AGAIN_MS)); return sendOne(sub, { tag, title, body, url, seconds, urgent }, false); }
  console.error('[push]', new URL(sub.endpoint).hostname, res.status || res.reason);
  return false;
}
/** `list`: [{ sub, message }]. A few at a time; one that hangs or fails never stops the others. Returns how many arrived. */
export async function deliver(list) {
  let sent = 0;
  const left = [...list];
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, left.length) }, async () => {
    for (let x; (x = left.shift());) await sendOne(x.sub, x.message).then((ok) => { sent += ok; }, (e) => console.error('[push]', e.message));
  }));
  return sent;
}
/** The devices of these people, of those who may still come in. */
export const devicesOf = async (userIds) => (userIds.length ? all(`SELECT s.* FROM push_subs s JOIN users u ON u.id = s.user_id WHERE u.status = 'active' AND s.user_id IN (${userIds.map(() => '?').join(',')})`, ...userIds) : []);

// ---------- a device ----------
export const pushApi = express.Router();
const anyUser = requireAuth(), device = { endpoint: z.string().max(1000).refine(known, 'This browser is not supported') };
pushApi.get('/push/key', anyUser, async (_req, res) => res.json({ key: (await vapid()).publicKey }));
pushApi.put('/push', anyUser, async (req, res) => {
  const d = parse(z.object({ ...device, keys: z.object({ p256dh: z.string().regex(/^[\w-]{80,100}={0,2}$/), auth: z.string().regex(/^[\w-]{20,30}={0,2}$/) }), lang: z.enum(['bn', 'en']).default('en') }), req.body, res);
  if (!d) return;
  // The same phone with another person: it belongs to the one who is logged in now, without the alert of the one before.
  await run(`INSERT INTO push_subs (user_id, endpoint, p256dh, auth, lang, created_at) VALUES (?,?,?,?,?,?) ON CONFLICT (endpoint) DO UPDATE SET
    stop_id = CASE WHEN push_subs.user_id = excluded.user_id THEN push_subs.stop_id END, user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, lang = excluded.lang, created_at = excluded.created_at`,
  req.user.id, d.endpoint, d.keys.p256dh, d.keys.auth, d.lang, Date.now());
  await run('DELETE FROM push_subs WHERE user_id = ? AND id NOT IN (SELECT id FROM push_subs WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?)', req.user.id, req.user.id, DEVICES);
  res.json({ ok: true });
});
pushApi.delete('/push', requireAuth(undefined, { outside: true }), async (req, res) => {
  const d = parse(z.object({ endpoint: z.string().max(1000) }), req.body, res);
  if (!d) return;
  await run('DELETE FROM push_subs WHERE endpoint = ? AND user_id = ?', d.endpoint, req.user.id);
  res.json({ ok: true });
});
/** A rider's alert: when to leave for this stop, `walk` minutes away. Without a stop it is off. */
pushApi.put('/push/stop', requireAuth(['rider']), async (req, res) => {
  const d = parse(z.object({ ...device, stop_id: z.number().int().positive().nullable(), walk: z.number().int().min(0).max(60).default(0), direction: z.enum(['incoming', 'outgoing']).nullable().default(null) }), req.body, res);
  if (!d) return;
  if (d.stop_id != null && !hasStop(d.stop_id, req.user.orgId)) return res.status(404).json({ error: 'That stop no longer exists' });
  const done = await get('UPDATE push_subs SET stop_id = ?, walk = ?, direction = ?, told_at = CASE WHEN stop_id = ? THEN told_at END WHERE endpoint = ? AND user_id = ? RETURNING id', d.stop_id, d.walk, d.direction, d.stop_id, d.endpoint, req.user.id);
  if (!done) return res.status(404).json({ error: 'This device gets no notifications yet' });
  res.json({ ok: true });
});
