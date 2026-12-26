// Pictures and papers: logo, faces, vehicles, licences, receipts of payments. The table `files` says whose they are;
// the bytes are in files.js. Proof of a delivery belongs to its parcel, see transport.js.
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { all, get, run } from './db.js';
import { requireAuth, noEntry } from './auth.js';
import { may, inScope, canSee, isScoped, isRider } from './scope.js';
import { seesBus } from './sight.js';
import { toOrg } from './realtime.js';
import { filesOn, saveFile, sendFile, room, removeFiles, typeOf, MAX_PICTURE, MAX_PAPER } from './files.js';
import { orgOf } from './orgs.js';
import { mailReceipt } from './paymail.js';
import { wish, quoteMore } from './billing.js';

export const mediaApi = express.Router();
const ORG_LIMIT = (Number(process.env.ORG_FILES_MB) || 100) * 1_000_000; // one customer must not fill the storage of all

/** `of`: what it belongs to, else to the organization. `one`: a new one takes the place of the old. */
const KINDS = {
  logo: { one: true }, avatar: { of: 'user', one: true }, bus: { of: 'bus', one: true },
  bus_paper: { of: 'bus', paper: true }, person_paper: { of: 'user', paper: true }, receipt: { paper: true },
  cost: { of: 'bus', secret: true }, // of something a driver paid; added in expenses.js
  goods: { secret: true }, // in a parcel; added and shown in transport.js, with the rights of the parcel
};
const kindOf = (k) => (Object.hasOwn(KINDS, k) ? KINDS[k] : null);
const SELECT = `SELECT f.*, COALESCE(b.id, u.id) AS owner_id, COALESCE(b.branch_id, u.branch_id) AS branch_id, u.role AS owner_role FROM files f
  LEFT JOIN buses b ON b.id = f.bus_id AND b.org_id = f.org_id LEFT JOIN users u ON u.id = f.user_id AND u.org_id = f.org_id`;

/** The one place that says who may see and change what. `o`: { owner_id, branch_id, owner_role }. */
function rights(u, kind, o) {
  // Someone of a branch has nothing to do with the team of the company.
  const person = inScope(u, o.branch_id) && !(isScoped(u) && o.owner_role === 'admin');
  const self = o.owner_id === u.id;
  switch (kind) {
    case 'logo': return { see: true, edit: may(u, 'company') };
    case 'avatar': return { see: self || (may(u, 'view') && person), edit: self || (may(u, 'people') && person) };
    case 'bus': return { see: canSee(u, o.branch_id) && (!isRider(u) || o.bus_id == null || seesBus(u, o.bus_id)), edit: may(u, 'buses') && inScope(u, o.branch_id) };
    case 'bus_paper': { const yes = may(u, 'buses') && inScope(u, o.branch_id); return { see: yes, edit: yes }; }
    case 'person_paper': { const yes = may(u, 'people') && person; return { see: yes, edit: yes }; }
    case 'receipt': { const yes = u.role === 'admin' && may(u, 'company'); return { see: yes || u.role === 'superadmin', edit: yes }; }
    case 'cost': return { see: (may(u, 'buses') && inScope(u, o.branch_id)) || o.created_by === u.id, edit: false };
    default: return { see: false, edit: false };
  }
}
/** Payments must work when the service has stopped for not paying; and we look at the receipts of every customer. */
function shut(u, kind) {
  const n = noEntry(u);
  if (!n || (kind === 'receipt' && (n.code === 'expired' || n.code === 'no_org'))) return null;
  return n;
}
const login = requireAuth(undefined, { outside: true });
const missing = (res) => res.status(404).json({ error: 'Not found' });
const view = (f) => ({ id: f.id, kind: f.kind, ownerId: f.owner_id ?? null, title: f.title, type: f.type, size: f.size, until: f.until_at, at: f.created_at });
const idOf = (v) => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : 0; };
const lost = (f) => !!KINDS[f.kind].of && f.owner_id == null;

/** Ids of the logo and of the person's own picture, for /me. */
export async function facesOf(user) {
  const rows = user.orgId == null ? [] : await all("SELECT id, kind FROM files WHERE org_id = ? AND (kind = 'logo' OR (kind = 'avatar' AND user_id = ?)) ORDER BY id", user.orgId, user.id);
  const last = (kind) => rows.findLast((r) => r.kind === kind)?.id ?? null;
  return { logo: last('logo'), avatar: last('avatar') };
}

mediaApi.get('/files', login, async (req, res) => {
  const { kind } = req.query, k = kindOf(kind), n = shut(req.user, kind);
  if (!k) return missing(res);
  if (n) return res.status(403).json(n);
  const org = req.user.role === 'superadmin' ? idOf(req.query.org) : req.user.orgId;
  const rows = await all(`${SELECT} WHERE f.org_id = ? AND f.kind = ? ORDER BY f.id DESC LIMIT 2000`, org, kind);
  const owner = idOf(req.query.owner);
  res.json(rows.filter((f) => !lost(f) && (!owner || f.owner_id === owner) && rights(req.user, kind, f).see).map(view));
});

/** The file when this person may do `what` with it, else null. */
async function reach(req, what) {
  const f = await get(`${SELECT} WHERE f.id = ?`, idOf(req.params.id));
  const u = req.user;
  return f && !lost(f) && (f.org_id === u.orgId || u.role === 'superadmin') && !shut(u, f.kind) && rights(u, f.kind, f)[what] ? f : null;
}
mediaApi.get('/files/:id', login, async (req, res) => {
  const f = await reach(req, 'see');
  // A file never changes: a new picture has a new id. So a browser asks once, which saves traffic. Papers are not left on a shared computer.
  await sendFile(res, f, f && (KINDS[f.kind].paper || KINDS[f.kind].secret) ? 'private, no-store' : 'private, max-age=31536000, immutable', () => missing(res));
});

const uploads = rateLimit({ windowMs: 15 * 60_000, limit: 100, keyGenerator: (r) => String(r.user.id), message: { error: 'Too many files at once. Try again in a few minutes.' } });
/** Before the bytes are read: may this person add it at all? */
async function mayAdd(req, res, next) {
  const { kind } = req.params, k = kindOf(kind), u = req.user, n = shut(u, kind);
  if (!k || u.orgId == null) return missing(res);
  if (n) return res.status(403).json(n);
  if (!filesOn) return res.status(503).json({ error: 'File storage is not set up yet' });
  const owner = !k.of ? {} : await get(k.of === 'bus' ? 'SELECT id AS owner_id, branch_id FROM buses WHERE id = ? AND org_id = ? AND guest = FALSE' : 'SELECT id AS owner_id, branch_id, role AS owner_role FROM users WHERE id = ? AND org_id = ? AND guest = FALSE', idOf(req.params.owner), u.orgId);
  if (!owner) return missing(res);
  const r = rights(u, kind, owner);
  if (!r.edit) return r.see || !k.of ? res.status(403).json({ error: 'Your role does not allow this' }) : missing(res);
  req.owner = owner.owner_id ?? null;
  next();
}
const about = z.object({ title: z.string().trim().max(80).default(''), until: z.coerce.number().int().min(0).max(4_102_444_800_000).optional() });
// Pictures and papers each have their own room: big papers on a slow connection must not keep a driver's photo waiting.
const raw = (limit) => {
  const read = express.raw({ type: () => true, limit }), roomIn = room();
  return async (req, res, next) => {
    const size = Number(req.headers['content-length']) || limit;
    if (size > limit || (await roomIn(res, size))) read(req, res, next); // one that is too big is refused there, unread
  };
};
export const rawPicture = raw(MAX_PICTURE);
const rawPaper = raw(MAX_PAPER);
/** Keeps the bytes for the organization of `user`: { id }, or an error to answer. */
export async function addFile(user, kind, { bus = null, person = null, bytes, title = '', until = null, paidFor = null }) {
  const k = KINDS[kind], org = user.orgId, type = typeOf(bytes), owner = bus ?? person;
  if (!filesOn) return { status: 503, error: 'File storage is not set up yet' };
  if (!type || (!k.paper && !type.startsWith('image/'))) return { status: 400, error: k.paper ? 'Send a JPEG or PNG picture, or a PDF' : 'Send a JPEG or PNG picture' };
  const { used } = await get('SELECT COALESCE(SUM(size), 0) AS used FROM files WHERE org_id = ?', org);
  if (Number(used) + bytes.length > ORG_LIMIT) return { status: 409, error: 'Your organization has used all its room for files. Delete old papers first.' };
  const name = await saveFile(`${org}/${kind}${owner ? `/${owner}` : ''}`, kind, { bytes, type });
  try {
    return await get('INSERT INTO files (org_id,kind,bus_id,user_id,name,type,size,title,wish,until_at,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id',
      org, kind, bus, person, name, type, bytes.length, title, paidFor && JSON.stringify(paidFor), until, user.id, Date.now());
  } catch (e) { await removeFiles([name]).catch(() => {}); throw e; }
}
/** Files by their ids; null and undefined are none. */
export async function dropFiles(ids) {
  for (const id of ids.filter(Boolean)) await drop(await all('SELECT id, name FROM files WHERE id = ?', id)).catch((e) => console.error('[files] clean-up:', e.message)); // it must not undo what the person did
}
mediaApi.post('/files/:kind/:owner', login, uploads, mayAdd, (req, res, next) => (KINDS[req.params.kind].paper ? rawPaper : rawPicture)(req, res, next), async (req, res) => {
  const { kind } = req.params, k = KINDS[kind], org = req.user.orgId, d = about.safeParse(req.query);
  if (!d.success || (k.paper && !d.data.title)) return res.status(400).json({ error: kind === 'receipt' ? 'Write the transaction ID' : 'Say what it is' });
  // What they paid for, so the owner does not have to guess. Older apps do not say.
  const paidFor = kind === 'receipt' && req.query.buses != null ? wish.safeParse(req.query) : null;
  if (paidFor && !paidFor.success) return res.status(400).json({ error: 'Choose a plan' });
  // Which deactivated vehicles this pays for: they are turned on when the owner approves. The price is worked out here.
  let asked = paidFor?.data;
  if (kind === 'receipt' && req.query.vehicles != null) {
    const ids = /^\d{1,9}(,\d{1,9}){0,199}$/.test(req.query.vehicles) ? [...new Set(req.query.vehicles.split(',').map(Number))] : [];
    if (asked?.kind !== 'add' || !ids.length || ids.length > asked.buses) return res.status(400).json({ error: 'Choose the vehicles' });
    for (const id of ids) if (!(await get('SELECT 1 AS x FROM buses WHERE id = ? AND org_id = ? AND guest = FALSE AND off_at IS NOT NULL', id, org))) return res.status(404).json({ error: 'No such bus' });
    const q = quoteMore(orgOf(org), asked);
    if (q.error) return res.status(400).json({ error: q.error, code: q.code });
    asked = { ...asked, vehicles: ids, amount: q.amount };
  }
  const bus = k.of === 'bus' ? req.owner : null, person = k.of === 'user' ? req.owner : null;
  const { id, error, status } = await addFile(req.user, kind, { bus, person, bytes: req.body, title: d.data.title, until: d.data.until, paidFor: asked });
  if (error) return res.status(status).json({ error });
  if (k.one) await drop(await all(`SELECT id, name FROM files WHERE org_id = ? AND kind = ? AND id < ?${bus ? ' AND bus_id = ?' : person ? ' AND user_id = ?' : ''}`, org, kind, id, ...(req.owner ? [req.owner] : [])));
  if (kind === 'logo') toOrg(org, 'config:changed');
  if (kind === 'receipt') mailReceipt({ organization: orgOf(org).name, transactionId: d.data.title, type: typeOf(req.body), bytes: req.body });
  res.status(201).json({ id });
});

mediaApi.delete('/files/:id', login, async (req, res) => {
  const f = await reach(req, 'edit');
  if (!f) return missing(res);
  await drop([f]);
  if (f.kind === 'logo') toOrg(f.org_id, 'config:changed');
  res.status(204).end();
});

/** The bytes first: a row without bytes shows "not found", bytes without a row would cost room for ever. */
async function drop(files) {
  if (!files.length) return;
  await removeFiles(files.map((f) => f.name));
  for (const f of files) await run('DELETE FROM files WHERE id = ?', f.id);
}
/** Files of buses and people that are gone, or that left the organization. */
export async function forgetLostFiles() {
  await drop((await all(`${SELECT} WHERE f.kind IN ('avatar','bus','bus_paper','person_paper','cost') AND b.id IS NULL AND u.id IS NULL LIMIT 5000`)));
}
