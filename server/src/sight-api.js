// The office chooses who sees a route, a vehicle or a trip (sight.js), and what a rider gets of a delivery that is shown to them:
// the way and the times, nothing to press.
import express from 'express';
import { z } from 'zod';
import { all, get, run } from './db.js';
import { requireAuth } from './auth.js';
import { inScope, may, scopeSql } from './scope.js';
import { own, need, changed } from './relations.js';
import { parse, no, answer, idOf } from './transport.js';
import { goodsRoute, goodsBus, parsePlan } from './tracking.js';
import { KINDS, ruleOf, setRule, showRoute, naming, seesDelivery, forRiders } from './sight.js';
import { newJoinCode } from './orgs.js';
import { reseat, reseatUser } from './realtime.js';
import { trackOf } from './track.js';
import { note } from './activity.js';

export const sightApi = express.Router();
const RIGHT = { route: 'routes', bus: 'buses', trip: 'trips' };
const ids = z.array(z.number().int().positive()).max(20_000);
const missing = no(404, 'Not found');
const when = (t) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const TRIP = `SELECT d.id, d.org_id, d.branch_id, d.route_id, d.bus_id, d.trip_type, d.plan, d.start_at, d.expected_end, d.ended_at, b.name AS bus_name, r.name AS route_name
  FROM dispatches d JOIN buses b ON b.id = d.bus_id LEFT JOIN routes r ON r.id = d.route_id`;
const lineOf = (d) => d.route_name ?? parsePlan(d.plan)?.title ?? d.bus_name;
/** The thing a rule is about, with its name and if it is only for parcels. */
async function thing(kind, value, user) {
  if (!Object.hasOwn(KINDS, kind)) return null;
  const x = await own(KINDS[kind], value, user);
  if (!x) return null;
  if (kind !== 'trip') return { kind, id: x.id, branchId: x.branch_id, name: x.name, goods: kind === 'route' ? goodsRoute(x.id) : goodsBus(x.id) };
  const d = await get(`${TRIP} WHERE d.id = ?`, x.id);
  return { kind, id: d.id, branchId: d.branch_id, name: `${lineOf(d)}, ${when(d.start_at)}`, goods: !forRiders(d.trip_type) };
}
const ridersOf = (user) => { const [sql, ...args] = scopeSql(user, 'branch_id'); return all(`SELECT id, name, member_id, email FROM users WHERE org_id = ? AND role = 'rider'${sql} ORDER BY name, id`, user.orgId, ...args); };
const setTo = async (req, x, rule, text, ...items) => {
  await setRule(req.user.orgId, x.kind, x.id, rule);
  reseat(req.user.orgId);
  await changed(req.user.orgId);
  await note(req.user, x.branchId, text, [x.kind, x.id, x.name], ...items);
};

// ---------- from the page of a rider ----------
const rider = async (req) => { const u = await own('users', req.params.id, req.user); return u?.role === 'rider' ? u : null; };
sightApi.get('/admin/sight/person/:id', need('view'), async (req, res) => {
  const u = await rider(req);
  if (!u) return answer(res, missing);
  const things = await Promise.all(naming({ id: u.id, orgId: u.org_id }).map(async (n) => { const x = await thing(n.kind, n.id, req.user); return x && { ...n, name: x.name, goods: x.goods }; }));
  const [sql, ...args] = scopeSql(req.user, 'd.branch_id');
  const trips = await all(`${TRIP} WHERE d.org_id = ? AND d.trip_type IN ('parcel','charter')${sql} ORDER BY d.start_at DESC LIMIT 40`, req.user.orgId, ...args);
  answer(res, { data: { things: things.filter(Boolean), trips: trips.map((d) => ({ id: d.id, name: `${lineOf(d)}, ${when(d.start_at)}` })) } });
});
sightApi.put('/admin/sight/person/:id', need('view'), async (req, res) => {
  const b = parse(z.object({ kind: z.enum(Object.keys(KINDS)), ref_id: z.number().int().positive(), says: z.enum(['show', 'hide']).nullable() }), req.body, res);
  if (!b) return;
  if (!may(req.user, RIGHT[b.kind])) return answer(res, no(403, 'Your role does not allow this'));
  const [u, x] = [await rider(req), await thing(b.kind, b.ref_id, req.user)];
  if (!u || !x) return answer(res, missing);
  const r = ruleOf(req.user.orgId, x.kind, x.id), without = (list) => list.filter((n) => n !== u.id);
  await setTo(req, x, { ...r, show: [...without(r.show), ...(b.says === 'show' ? [u.id] : [])], hide: [...without(r.hide), ...(b.says === 'hide' ? [u.id] : [])] },
    b.says ? `${u.name} ${b.says === 'show' ? 'sees' : 'does not see'} ${x.name}` : `No own rule for ${u.name} to see ${x.name}`, ['person', u.id, u.name]);
  answer(res);
});

// ---------- the link of a route ----------
// Who opens it sees the route from then on, like somebody whom the office has chosen. It lets nobody into the organization:
// a stranger asks to join with it, and the office lets them in as always.
const linkOf = async (id) => (await get('SELECT code FROM route_links WHERE route_id = ?', id))?.code ?? null;
/** { id, name, org_id, branch_id } of the route with this link, or null. */
export async function routeByLink(code) {
  const r = await get('SELECT r.id, r.name, r.org_id, r.branch_id FROM route_links l JOIN routes r ON r.id = l.route_id WHERE l.code = ?', code);
  return r && !goodsRoute(r.id) ? r : null; // a route that carries only parcels by now is nothing for riders
}
/** A rider comes with the link. False: the office has hidden the route from this very person. */
export async function openRoute(r, userId) {
  if (ruleOf(r.org_id, 'route', r.id).hide.includes(userId)) return false;
  await showRoute(r.org_id, r.id, userId);
  reseatUser(userId);
  return true;
}
sightApi.put('/admin/sight/route/:id/link', need('routes'), async (req, res) => {
  const b = parse(z.object({ on: z.boolean() }), req.body, res);
  if (!b) return;
  const x = await thing('route', req.params.id, req.user);
  if (!x || x.goods) return answer(res, missing);
  const had = await linkOf(x.id), code = b.on ? newJoinCode() : null;
  if (code) await run('INSERT INTO route_links (route_id, org_id, code, created_at) VALUES (?,?,?,?) ON CONFLICT (route_id) DO UPDATE SET code = excluded.code, created_at = excluded.created_at', x.id, req.user.orgId, code, Date.now());
  else await run('DELETE FROM route_links WHERE route_id = ?', x.id);
  if (code || had) await note(req.user, x.branchId, code ? `${had ? 'New link' : 'Link'} for ${x.name}` : `No link for ${x.name} any more`, ['route', x.id, x.name]);
  answer(res, { data: { link: code } });
});
/** For the settings: every route that carries people, and who sees it. */
sightApi.get('/admin/sight/routes', need('view'), async (req, res) => {
  const [sql, ...args] = scopeSql(req.user, 'branch_id');
  const rows = await all(`SELECT id, name, color, (SELECT 1 FROM route_links l WHERE l.route_id = routes.id) AS link FROM routes WHERE org_id = ?${sql} ORDER BY name`, req.user.orgId, ...args);
  answer(res, { data: rows.filter((r) => !goodsRoute(r.id)).map((r) => { const { others, show } = ruleOf(req.user.orgId, 'route', r.id); return { id: r.id, name: r.name, color: r.color, others, chosen: show.length, link: !!r.link }; }) });
});

// ---------- from the page of a route, vehicle or trip ----------
sightApi.get('/admin/sight/:kind/:id', need('view'), async (req, res) => {
  const x = await thing(req.params.kind, req.params.id, req.user);
  if (!x) return answer(res, missing);
  const r = ruleOf(req.user.orgId, x.kind, x.id), named = new Map([...r.show.map((n) => [n, 'show']), ...r.hide.map((n) => [n, 'hide'])]);
  const people = named.size ? (await ridersOf(req.user)).filter((u) => named.has(u.id)) : [];
  const link = x.kind === 'route' && !x.goods && may(req.user, 'routes') ? await linkOf(x.id) : null;
  answer(res, { data: { goods: x.goods, link, others: r.others, hideNew: r.newAfter != null, people: people.map((u) => ({ id: u.id, name: u.name, memberId: u.member_id ?? null, email: u.email, says: named.get(u.id) })) } });
});
sightApi.put('/admin/sight/:kind/:id', need('view'), async (req, res) => {
  const b = parse(z.object({ others: z.enum(['all', 'none']), hideNew: z.boolean(), show: ids, hide: ids, knew: ids.optional() }), req.body, res);
  if (!b) return;
  if (!may(req.user, RIGHT[req.params.kind])) return answer(res, no(403, 'Your role does not allow this'));
  const x = await thing(req.params.kind, req.params.id, req.user);
  if (!x) return answer(res, missing);
  const old = ruleOf(req.user.orgId, x.kind, x.id), mine = new Set((await ridersOf(req.user)).map((u) => u.id));
  // Riders of another branch, whom this person does not see here, stay as they are. And who came with the link while the page
  // was open (`knew`: who was on it) is not thrown out by saving something else.
  const knew = b.knew && new Set(b.knew), list = (given, was) => [...new Set([...given.filter((n) => mine.has(n)), ...was.filter((n) => !mine.has(n) || (knew && !knew.has(n)))])];
  const hide = list(b.hide, old.hide), show = list(b.show, old.show).filter((n) => !hide.includes(n));
  const last = b.hideNew && old.newAfter == null ? Number((await get('SELECT MAX(id) AS id FROM users')).id) : old.newAfter;
  await setTo(req, x, { others: b.others, newAfter: b.hideNew ? last : null, show, hide },
    `Who sees ${x.name}: ${b.others === 'none' ? `only ${show.length} chosen` : 'every rider'}${b.hideNew ? ', not new ones' : ''}${hide.length ? `, not ${hide.length} chosen` : ''}`);
  answer(res);
});

// ---------- the rider ----------
const forRider = (d) => ({ id: d.id, name: lineOf(d), bus: d.bus_name, startAt: d.start_at, expectedEnd: parsePlan(d.plan)?.open ? null : d.expected_end, endedAt: d.ended_at });
const seen = (u, d) => seesDelivery(u, { id: d.id, busId: d.bus_id, routeId: d.route_id, type: d.trip_type });
sightApi.get('/deliveries', requireAuth(['rider']), async (req, res) => {
  const mine = naming(req.user).filter((n) => n.says === 'show'), of = (kind) => mine.filter((n) => n.kind === kind).map((n) => n.id).slice(-200);
  const where = [['d.id', of('trip')], ['d.route_id', of('route')], ['d.bus_id', of('bus')]].filter(([, l]) => l.length);
  const rows = where.length ? await all(`${TRIP} WHERE d.org_id = ? AND d.trip_type IN ('parcel','charter') AND (${where.map(([c, l]) => `${c} IN (${l.map(() => '?')})`).join(' OR ')}) ORDER BY d.start_at DESC LIMIT 60`, req.user.orgId, ...where.flatMap(([, l]) => l)) : [];
  answer(res, { data: rows.filter((d) => seen(req.user, d)).map(forRider) });
});
sightApi.get('/deliveries/:id', requireAuth(['rider']), async (req, res) => {
  const d = await get(`${TRIP} WHERE d.id = ? AND d.org_id = ?`, idOf(req.params.id), req.user.orgId);
  if (!d || !seen(req.user, d)) return answer(res, missing);
  const [way, parcels] = await Promise.all([trackOf(d.id), all('SELECT item, status, done_at FROM parcels WHERE trip_id = ? ORDER BY done_at, id', d.id)]);
  // What it is and when it came: not to whom, that is somebody else's.
  answer(res, { data: { ...forRider(d), ...way, stops: (parsePlan(d.plan)?.stops ?? []).map((s) => ({ name: s.name, lat: s.lat, lng: s.lng })), parcels: parcels.map((p) => ({ item: p.item, status: p.status, at: p.status === 'delivered' ? p.done_at : null })) } });
});
