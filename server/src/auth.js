// Two sign-in modes. With SUPABASE_URL set, Supabase Auth checks who you are and OUR users table says what
// you may do. Without it, the server's own email/password login is used.
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { all, get, run } from './db.js';
import { billingOf } from './billing.js';
import { orgOf } from './orgs.js';
import { finishing } from './overrun.js';
import { supabaseAdmin } from './files.js';

export const SUPABASE_URL = process.env.SUPABASE_URL || '';
export const SUPABASE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY || '';
export const useSupabase = !!(SUPABASE_URL && SUPABASE_KEY);

const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
if (!useSupabase && !process.env.JWT_SECRET && process.env.NODE_ENV === 'production') throw new Error('Set JWT_SECRET (a long random text) before running in production.');
if (!useSupabase && !process.env.JWT_SECRET) console.warn('[auth] JWT_SECRET not set: using a random secret (sessions reset on restart)');

export function signToken(user) {
  return jwt.sign({ sub: String(user.id) }, JWT_SECRET, { expiresIn: '7d' });
}

const supabase = useSupabase
  ? (await import('@supabase/supabase-js')).createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;

// GPS arrives every second, so remember a checked token for a minute.
const cache = new Map(); // token -> { user, until }
const asking = new Map(); // token -> its check that is running: a page asks for several things at once
export const forgetSessions = () => { cache.clear(); asking.clear(); };

if (useSupabase && !supabaseAdmin) console.warn('[auth] SUPABASE_SECRET_KEY not set: people whose account an admin makes must confirm their email first, and there is no proof of delivery');

/**
 * Create a Supabase account on someone's behalf and return its id, or null if the email is taken.
 * With the secret key it can be used at once: the admin hands over the password, so no email has to arrive.
 */
export async function createAccount(name, email, password) {
  if (supabaseAdmin) {
    const { data, error } = await supabaseAdmin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name } });
    if (!error) return data.user.id;
    if (error.code === 'email_exists' || /already.*registered/i.test(error.message)) return null;
    throw Object.assign(new Error(error.message), { status: 400 });
  }
  // A separate client, so the new account's session is never held by the one that checks tokens.
  const { createClient } = await import('@supabase/supabase-js');
  const client = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.signUp({ email, password, options: { data: { name } } });
  if (error) {
    if (/already registered/i.test(error.message)) return null;
    throw Object.assign(new Error(error.message), { status: 400 });
  }
  // With email confirmation on, Supabase answers a taken address with a user that has no identities.
  if (!data.user || data.user.identities?.length === 0) return null;
  return data.user.id;
}

/** What the rest of the server knows about a person. Read from the database, never from the token, so rights can be taken away. */
export async function personOf(r) {
  const p = { id: r.id, name: r.name, role: r.role, developer: !!r.developer, orgId: r.org_id ?? null, status: r.status, branchId: r.branch_id ?? null, accessUntil: r.access_until ?? null };
  if (r.role !== 'admin') return p;
  return { ...p, level: r.admin_level, vendorId: r.vendor_id ?? null, trackAll: !!r.track_all, branchIds: r.admin_level === 'company' ? [] : (await all('SELECT branch_id FROM user_branches WHERE user_id = ?', r.id)).map((b) => b.branch_id) };
}

/** The profile for a Supabase account, created as a RIDER on first sight. */
async function profileFor(claims) {
  const find = async () => { const r = await get('SELECT * FROM users WHERE auth_id = ?', claims.sub); return r && personOf(r); };
  const existing = await find();
  if (existing) return existing;
  const email = String(claims.email || `${claims.sub}@no-email`).toLowerCase();
  const name = String(claims.user_metadata?.name || email.split('@')[0]).slice(0, 80);
  // Never link to an existing row by email: an unconfirmed sign-up could claim someone else's role.
  await run("INSERT INTO users (name, email, password_hash, role, auth_id) VALUES (?, ?, '', 'rider', ?) ON CONFLICT DO NOTHING", name, email, claims.sub);
  const created = await find();
  if (created) return created;
  // The email is taken by an earlier account. A rider row can move to this one, but not its place in an organization
  // or its details: the email may be unconfirmed, so this could be somebody else.
  await run("UPDATE users SET auth_id = ?, name = ?, org_id = NULL, branch_id = NULL, status = 'active', phone = NULL, member_id = NULL, avatar_url = NULL, priority = FALSE WHERE email = ? AND role = 'rider'", claims.sub, name, email);
  const relinked = await find();
  if (relinked) return relinked;
  throw Object.assign(new Error('This email has an older driver or admin profile. Delete its row in Supabase -> Table Editor -> users, then log in again.'), { expose: true });
}

/** Token -> {id, name, role}. Throws if the token is not valid. */
const badLogin = (message) => Object.assign(new Error(message), { badLogin: true });

export async function authenticate(token) {
  if (!token) throw badLogin('no token');
  const hit = cache.get(token);
  if (hit && hit.until > Date.now()) return hit.user;
  if (asking.has(token)) return asking.get(token);
  // Rights that change during a check: what it read may be old, so it is not kept.
  const checking = check(token).then(({ user, exp }) => { if (asking.get(token) === checking) remember(token, user, exp); return user; })
    .finally(() => { if (asking.get(token) === checking) asking.delete(token); });
  asking.set(token, checking);
  return checking;
}
async function check(token) {
  if (!useSupabase) {
    let p;
    try { p = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] }); } catch (e) { throw badLogin(e.message); }
    const row = await get('SELECT * FROM users WHERE id = ?', Number(p.sub));
    if (!row) throw badLogin('this account was removed');
    return { user: await personOf(row), exp: p.exp };
  }
  const { data, error } = await supabase.auth.getClaims(token);
  // Supabase being unreachable says nothing about the token.
  if (error && (error.name === 'AuthRetryableFetchError' || error.status >= 500)) throw new Error(error.message);
  if (error || !data?.claims?.sub) throw badLogin(error?.message || 'invalid token');
  return { user: await profileFor(data.claims), exp: data.claims.exp };
}
function remember(token, user, exp) {
  if (cache.size > 20_000) cache.clear();
  cache.set(token, { user, until: Math.min(Date.now() + 60_000, exp * 1000) });
}

/** Why this person may not use an organization's data now, or null when they may. */
export function noEntry(user) {
  if (user.role === 'superadmin') return { code: 'no_org', error: 'This account manages customers and belongs to none' };
  const org = orgOf(user.orgId);
  if (!org) return { code: 'join_required', error: 'Join your organization first' };
  if (user.status !== 'active') return { code: 'pending', error: `Waiting for ${org.name} to let you in` };
  if (user.accessUntil != null && user.accessUntil <= Date.now()) return { code: 'ended', error: `Your access to ${org.name} has ended. Ask its admin.` };
  if (org.status !== 'active') return { code: 'suspended', error: `The service is paused for ${org.name}. Ask its admin.` };
  if (billingOf(org).state === 'expired' && !finishing(user)) return { code: 'expired', error: `The service is paused for ${org.name}. Ask its admin.` };
  return null;
}

/**
 * Every request with data of an organization passes here: only active members get in, and `req.user.orgId` says whose
 * data it is about. `outside`: also for people who are not in an organization (yet).
 */
export function requireAuth(roles, { outside = false } = {}) {
  return async (req, res, next) => {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Login required' });
    try {
      const user = await authenticate(token);
      if (roles && !roles.includes(user.role) && !(user.developer && !roles.includes('superadmin'))) return res.status(403).json({ error: 'Not allowed' });
      const no = outside ? null : noEntry(user);
      if (no) return res.status(403).json(no);
      req.user = user;
    } catch (e) {
      console.warn(`[auth] ${req.method} ${req.path} rejected: ${e.message}`);
      if (e.expose) return res.status(403).json({ error: e.message });
      if (e.badLogin) return res.status(401).json({ error: 'Invalid or expired token' });
      return res.status(503).json({ error: 'The server is busy. Please try again.' });
    }
    next();
  };
}
