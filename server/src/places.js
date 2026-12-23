// Saved places: a branch, a depot, a factory. They seldom change and are only there to choose from.
// A route or trip copies the name and the point, so changing a place never moves something that exists.
import express from 'express';
import { z } from 'zod';
import { all, get, run } from './db.js';
import { requireAuth } from './auth.js';
import { may, inScope } from './scope.js';
import { pickBranch } from './branches.js';
import { parse, no, answer, idOf } from './transport.js';
import { toOrg } from './realtime.js';
import { note, diff } from './activity.js';

export const placesApi = express.Router();
const login = requireAuth(['admin']);
const need = (what) => (req, res, next) => login(req, res, () => (may(req.user, what) ? next() : res.status(403).json({ error: 'Your role does not allow this' })));
export const KINDS = ['branch', 'depot', 'factory', 'office', 'school', 'station', 'customer', 'other'];
const fields = {
  name: z.string().trim().min(1).max(80), kind: z.enum(KINDS), lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180),
  note: z.string().trim().max(200), branch_id: z.number().int().positive().nullable(),
};
const own = async (req) => { const p = await get('SELECT * FROM places WHERE id = ? AND org_id = ?', idOf(req.params.id), req.user.orgId); return p && inScope(req.user, p.branch_id) ? p : null; };
const missing = no(404, 'No such place');

// One without a branch is for everybody of the office, but only the company admin changes it.
placesApi.get('/places', need('view'), async (req, res) => {
  const rows = await all('SELECT * FROM places WHERE org_id = ? ORDER BY name, id', req.user.orgId);
  res.json(rows.filter((p) => p.branch_id == null || inScope(req.user, p.branch_id)).map((p) => ({ id: p.id, branchId: p.branch_id ?? null, name: p.name, kind: p.kind, lat: p.lat, lng: p.lng, note: p.note, mine: inScope(req.user, p.branch_id) })));
});
placesApi.post('/admin/places', need('trips'), async (req, res) => {
  const d = parse(z.object({ ...fields, note: fields.note.default(''), branch_id: fields.branch_id.optional() }), req.body, res);
  if (!d) return;
  const branch = await pickBranch(d.branch_id, req, res);
  if (branch === undefined) return;
  if (Number((await get('SELECT COUNT(*) AS n FROM places WHERE org_id = ?', req.user.orgId)).n) >= 1000) return answer(res, no(409, 'You have 1000 places. Delete some first.'));
  const { id } = await get('INSERT INTO places (org_id,branch_id,name,kind,lat,lng,note,created_at) VALUES (?,?,?,?,?,?,?,?) RETURNING id', req.user.orgId, branch, d.name, d.kind, d.lat, d.lng, d.note, Date.now());
  toOrg(req.user.orgId, 'config:changed');
  await note(req.user, branch, `Added the place ${d.name}`);
  answer(res, { status: 201, data: { id } });
});
placesApi.patch('/admin/places/:id', need('trips'), async (req, res) => {
  const d = parse(z.object(fields).partial(), req.body, res);
  if (!d) return;
  const cur = await own(req);
  if (!cur) return answer(res, missing);
  const branch = d.branch_id === undefined ? cur.branch_id : await pickBranch(d.branch_id, req, res);
  if (branch === undefined) return;
  const now = { ...cur, ...d, branch_id: branch };
  await run('UPDATE places SET name = ?, kind = ?, lat = ?, lng = ?, note = ?, branch_id = ? WHERE id = ?', now.name, now.kind, now.lat, now.lng, now.note, branch, cur.id);
  toOrg(req.user.orgId, 'config:changed');
  const what = [await diff(cur, now, { name: 'Name', kind: 'Kind', branch_id: ['Branch', 'branches'], note: 'Note' }), (cur.lat !== now.lat || cur.lng !== now.lng) && 'It was moved'].filter(Boolean).join('. ');
  if (what) await note(req.user, branch, `Changed the place ${now.name}. ${what}`);
  answer(res);
});
placesApi.delete('/admin/places/:id', need('trips'), async (req, res) => {
  const cur = await own(req);
  if (!cur) return answer(res, missing);
  await run('DELETE FROM places WHERE id = ?', cur.id);
  toOrg(req.user.orgId, 'config:changed');
  await note(req.user, cur.branch_id, `Deleted the place ${cur.name}`);
  res.status(204).end();
});
