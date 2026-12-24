// How things belong together: the rules, the check before a trip, changes to a running trip, regular riders, and what is connected to what.
import express from 'express';
import { gotOff } from './carried.js';
import { spentOn } from './expenses.js';
import { orgOf } from './orgs.js';
import { z } from 'zod';
import { all, get, run, isDuplicate } from './db.js';
import { requireAuth } from './auth.js';
import { may, inScope, isScoped, scopeSql, forRiders } from './scope.js';
import { loadOrgs } from './orgs.js';
import { RULES, LEVELS, rulesOf, routeRules } from './rules.js';
import { examine, choices } from './checks.js';
import { note, diff, activity } from './activity.js';
import { overAt } from './schedule.js';
import { reload, snapshot, parsePlan, stopsFor, activeTrip, legOf, handOver, refreshLoad, loadOfTrip } from './tracking.js';
import { goodsIn, UNITS } from './goods.js';
import { TRIP_TYPES, parse, no, answer, idOf, inTurn, runs, layout, taken, ownParcel, putOn, whyNot } from './transport.js';
import { seatLabels, seatsOut } from './seats.js';
import { toOrg, busUpdate } from './realtime.js';
import { haversine } from './geo.js';

export const relationsApi = express.Router();
const login = requireAuth(['admin']);
const need = (what) => (req, res, next) => login(req, res, () => (may(req.user, what) ? next() : res.status(403).json({ error: 'Your role does not allow this' })));
const id = z.number().int().positive();
const OWN = new Set(['routes', 'buses', 'dispatches', 'users']);
/** The row, if it is of this organization and of a branch where this person works. */
async function own(table, value, user) {
  if (!OWN.has(table)) throw new Error(`no branch in ${table}`);
  const row = await get(`SELECT * FROM ${table} WHERE id = ? AND org_id = ?`, idOf(value), user.orgId);
  return row && !row.guest && inScope(user, row.branch_id) ? row : null; // a guest of an instant trip has no page of its own
}
const missing = no(404, 'Not found');
async function changed(orgId) {
  await reload();
  toOrg(orgId, 'config:changed');
  toOrg(orgId, 'buses:snapshot', snapshot(orgId));
}
const nameOf = async (sql, value) => (value == null ? null : (await get(sql, value))?.name ?? null);
const BUS = 'SELECT name FROM buses WHERE id = ?', ROUTE = 'SELECT name FROM routes WHERE id = ?', PERSON = 'SELECT name FROM users WHERE id = ?', TYPE = 'SELECT name FROM transport_types WHERE id = ?';

// ---------- rules ----------
relationsApi.get('/admin/rules', need('view'), (req, res) => res.json(rulesOf(req.user.orgId)));
const oneRule = (k) => z.strictObject({ level: z.enum(LEVELS), ...(RULES[k].value && { value: z.number().int().min(1).max(1440) }) }).partial();
relationsApi.put('/admin/rules', need('company'), async (req, res) => {
  const d = parse(z.strictObject(Object.fromEntries(Object.keys(RULES).map((k) => [k, oneRule(k)]))).partial(), req.body, res);
  if (!d) return;
  const old = rulesOf(req.user.orgId), now = Object.fromEntries(Object.entries(old).map(([k, r]) => [k, { ...r, ...d[k] }]));
  await run('UPDATE organizations SET rules = ? WHERE id = ?', JSON.stringify(now), req.user.orgId);
  await loadOrgs();
  toOrg(req.user.orgId, 'config:changed');
  const word = (r) => `${r.level}${r.value && r.level !== 'off' ? ` ${r.value}` : ''}`;
  const what = Object.keys(now).filter((k) => word(old[k]) !== word(now[k])).map((k) => `${k.replaceAll('_', ' ')}: ${word(old[k])} → ${word(now[k])}`);
  if (what.length) await note(req.user, null, `Changed the rules. ${what.join('. ')}`);
  answer(res);
});

const list = (of) => z.array(of).max(500).transform((l) => (l.length ? [...new Set(l)] : null)).nullable(); // an empty list means anything, like null
relationsApi.put('/admin/routes/:id/rules', need('routes'), async (req, res) => {
  const d = parse(z.strictObject({ kinds: list(z.enum(TRIP_TYPES)), types: list(id), drivers: list(id), auto_seats: z.boolean(), auto_parcels: z.boolean(), members_only: z.boolean() }).partial(), req.body, res);
  if (!d) return;
  const route = await own('routes', req.params.id, req.user);
  if (!route) return answer(res, missing);
  for (const [ids, sql, why] of [[d.types, 'SELECT id FROM transport_types WHERE org_id = ?', 'No such transport type'], [d.drivers, "SELECT id FROM users WHERE org_id = ? AND role = 'driver' AND guest = FALSE", 'No such driver']]) {
    if (!ids) continue;
    const known = new Set((await all(sql, req.user.orgId)).map((r) => r.id));
    if (ids.some((x) => !known.has(x))) return answer(res, no(400, why));
  }
  const old = routeRules(route), now = { ...old, ...d };
  await run('UPDATE routes SET rules = ? WHERE id = ?', JSON.stringify(now), route.id);
  await changed(req.user.orgId);
  const names = async (ids, sql) => (ids ? (await Promise.all(ids.map((x) => nameOf(sql, x)))).filter(Boolean).join(', ') : 'any');
  const show = async (r) => ({ kinds: r.kinds?.join(', ') ?? 'any', types: await names(r.types, TYPE), drivers: await names(r.drivers, PERSON), seats: r.auto_seats, parcels: r.auto_parcels, members: r.members_only });
  const what = await diff(await show(old), await show(now), { kinds: 'Kinds of trip', types: 'Vehicles', drivers: 'Drivers', seats: ['Regular riders get a seat by themselves', 'yes'], parcels: ['Its parcels get on by themselves', 'yes'], members: ['Only regular riders book', 'yes'] });
  if (what) await note(req.user, route.branch_id, `Changed the rules of ${route.name}. ${what}`, ['route', route.id, route.name]);
  answer(res);
});

// ---------- before a trip ----------
/** The same judgement that the start of a trip uses, for a form that is not complete yet. */
relationsApi.post('/admin/trips/check', need('trips'), async (req, res) => {
  const d = parse(z.object({ route_id: id.nullable().optional(), type: z.enum(TRIP_TYPES).optional(), seats: z.number().int().min(0).max(200).optional(), bus_id: id.optional(), driver_id: id.optional(), direction: z.enum(['incoming', 'outgoing']).optional(), start_at: z.number().int().optional(), expected_end: z.number().int().optional(), running: z.boolean().optional() }), req.body, res);
  if (!d) return;
  const { running, ...trip } = d, x = await examine(req.user, trip, { running });
  if (!x.facts) return answer(res, x.checks[0]);
  answer(res, { data: { checks: x.checks.map(({ rule, level, text }) => ({ rule, level, text })), ...(await choices(req.user, x)) } });
});

// ---------- a trip that is running ----------
const people = (n) => `${n} ${n === 1 ? 'person is' : 'people are'}`;
/** Can the new vehicle take everyone and everything? {seats, move: [[booking id, new seat]]} or an error. */
async function takesAll(d, plan, bus, kind) {
  const rows = await taken(d.id), load = await loadOfTrip(d.id);
  if (rows.length && kind.type !== 'charter' && kind.seats == null) return no(409, `${people(rows.length)} booked on this trip, and ${bus.name} has no seat map`);
  let seats = kind.seats, move = [];
  if (seats != null) {
    const before = plan.capacity ? plan.capacity - seatsOut((await get('SELECT seats_out FROM buses WHERE id = ?', d.bus_id)).seats_out, plan.capacity).length : null;
    if (before != null && d.seats < before) seats = Math.min(d.seats, seats); // the office offered fewer on purpose
    if (rows.length + d.walk_on > seats) return no(409, `${people(rows.length + d.walk_on)} on this trip, and ${bus.name} has ${seats} seats`);
    const out = seatsOut(bus.seats_out, kind.capacity), good = seatLabels(kind.capacity).filter((s) => !out.includes(s)), used = new Set(rows.map((r) => r.seat));
    const free = good.filter((s) => !used.has(s));
    move = rows.filter((r) => !good.includes(r.seat)).map((r) => [r.id, free.shift()]);
  }
  if (load.kg > (kind.load ?? 0) + 0.001) return no(409, `${Math.round(load.kg * 10) / 10} kg of parcels are on this trip, and ${bus.name} may carry ${kind.load ?? 0} kg`);
  if (!kind.needs?.includes('cod') && (await get("SELECT 1 AS x FROM parcels WHERE trip_id = ? AND status <> 'delivered' AND cod_amount > 0 LIMIT 1", d.id))) return no(409, `A parcel on this trip needs cash on delivery, and ${bus.name} does not take it`);
  return { seats, move };
}
/** Another vehicle or driver goes on with the trip, after a breakdown for example. Riders and parcels stay on it. */
relationsApi.patch('/admin/trips/:id', need('trips'), async (req, res) => {
  const b = parse(z.object({ bus_id: id.optional(), driver_id: id.optional(), reason: z.string().trim().max(200).default(''), notice: z.boolean().default(false) }), req.body, res);
  if (!b) return;
  const first = await own('dispatches', req.params.id, req.user);
  if (!first) return answer(res, missing);
  answer(res, await inTurn(`trip${first.id}`, async () => {
    const d = await get('SELECT * FROM dispatches WHERE id = ?', first.id), over = no(409, 'This trip is over');
    if (!runs(d)) return over;
    if (parsePlan(d.plan)?.instant) return no(409, 'An instant trip keeps its vehicle and driver. End it and make a new one.');
    const newBus = b.bus_id != null && b.bus_id !== d.bus_id, newDriver = b.driver_id != null && b.driver_id !== d.driver_id;
    if (!newBus && !newDriver) return no(400, 'Choose another vehicle or driver');
    const left = overAt(snapshot(req.user.orgId).find((v) => v.trip?.id === d.id) ?? { trip: { arrival: d.expected_end } });
    const x = await examine(req.user, { route_id: d.route_id, direction: d.direction, type: d.trip_type, expected_end: left, ...(newBus && { bus_id: b.bus_id }), ...(newDriver && { driver_id: b.driver_id }) }, { branch: d.branch_id, running: true });
    const stop = x.checks.find((c) => c.level === 'stop');
    if (stop) return no(stop.status, stop.text);
    const plan = parsePlan(d.plan) ?? { stops: stopsFor(d.route_id, d.direction) };
    const fit = newBus ? await takesAll(d, plan, x.bus, x.kind) : { seats: d.seats, move: [] };
    if (fit.error) return fit;

    const now = Date.now(), leg = legOf(d.bus_id), was = { bus: await nameOf(BUS, d.bus_id), driver: await nameOf(PERSON, d.driver_id) };
    Object.assign(plan, newBus && { capacity: x.kind.capacity, needs: x.kind.needs, from: leg.from ?? undefined }, { legs: [...(plan.legs ?? []), { busId: d.bus_id, bus: was.bus, driver: was.driver, started: leg.started, until: now, reason: b.reason }] });
    const next = { bus_id: newBus ? b.bus_id : d.bus_id, driver_id: newDriver ? b.driver_id : d.driver_id, seats: fit.seats, load_kg: newBus ? x.kind.load : d.load_kg };
    try {
      await run('UPDATE dispatches SET bus_id = ?, driver_id = ?, seats = ?, load_kg = ?, plan = ?, paused_at = NULL WHERE id = ?', next.bus_id, next.driver_id, next.seats, next.load_kg, JSON.stringify(plan), d.id);
    } catch (e) {
      if (isDuplicate(e)) return no(409, 'This bus or driver is already on a trip');
      throw e;
    }
    if (activeTrip(d.bus_id)?.id !== d.id) { // it arrived while we were busy: leave it as it was
      await run('UPDATE dispatches SET bus_id = ?, driver_id = ?, seats = ?, load_kg = ?, plan = ? WHERE id = ?', d.bus_id, d.driver_id, d.seats, d.load_kg, d.plan, d.id);
      return over;
    }
    handOver(d.bus_id, { ...next, plan, paused_at: null });
    for (const [booking, seat] of fit.move) await run('UPDATE trip_seats SET seat = ? WHERE id = ?', seat, booking);
    await run('UPDATE buses SET driver_id = NULL WHERE driver_id = ? OR id = ?', next.driver_id, d.bus_id);
    await run("UPDATE buses SET status = NULL, status_at = NULL WHERE id = ? AND status <> 'broken'", d.bus_id);
    await run('UPDATE buses SET route_id = ?, driver_id = ? WHERE id = ?', d.route_id, next.driver_id, next.bus_id);
    const line = x.route?.name ?? plan.title, why = b.reason ? ` Reason: ${b.reason}` : '';
    if (b.notice && newBus && x.route && forRiders(d.trip_type)) await run('INSERT INTO notices (org_id,branch_id,text,route_id,created_at) VALUES (?,?,?,?,?)', d.org_id, d.branch_id, `${line}: ${x.bus.name} (${x.bus.plate}) drives now instead of ${was.bus}.${why}`, d.route_id, now);
    await changed(d.org_id);
    const what = [newBus && `${was.bus} → ${x.bus.name}`, newDriver && `${was.driver} → ${x.driver.name}`].filter(Boolean).join(', ');
    await note(req.user, d.branch_id, `Changed the running trip on ${line}: ${what}.${why}${x.checks.map((c) => ` Warning: ${c.text}`).join('')}`,
      ['trip', d.id, `Trip ${d.id}`], ['route', d.route_id, line], ['bus', d.bus_id, was.bus], ['bus', next.bus_id, x.bus?.name ?? was.bus], ['person', d.driver_id, was.driver], ['person', next.driver_id, x.driver?.name ?? was.driver]);
    return { data: { ok: true, warnings: x.checks.map((c) => c.text) } };
  }));
});

/** Where a trip really drove, from the phone's own record. Kept for 30 days, see sync.js. */
relationsApi.get('/admin/trips/:id/path', need('view'), async (req, res) => {
  const d = await own('dispatches', req.params.id, req.user);
  if (!d) return answer(res, missing);
  const points = await all('SELECT lat, lng, ts, speed FROM trip_path WHERE trip_id = ? ORDER BY ts', d.id);
  const meters = points.reduce((n, p, i) => (i ? n + haversine(points[i - 1], p) : 0), 0);
  answer(res, { data: { points: points.map((p) => [p.lat, p.lng, p.ts]), km: Math.round(meters / 100) / 10, topSpeed: points.reduce((n, p) => Math.max(n, p.speed ?? 0), 0) || null, stops: (parsePlan(d.plan)?.stops ?? []).map((s) => ({ name: s.name, lat: s.lat, lng: s.lng })) } });
});

const MOVE_WITHIN = 2 * 86_400_000;
/** Riders and parcels of a trip get on another one. What does not fit stays, and `left` says why. Without a list: all. */
relationsApi.post('/admin/trips/:id/move', need('trips'), async (req, res) => {
  const b = parse(z.object({ to: id, seats: z.array(id).max(300).optional(), parcels: z.array(id).max(1000).optional() }), req.body, res);
  if (!b) return;
  const [from, to] = [await own('dispatches', req.params.id, req.user), await own('dispatches', b.to, req.user)];
  if (!from) return answer(res, missing);
  if (!to || to.id === from.id) return answer(res, no(400, 'Choose another trip'));
  if (!runs(to)) return answer(res, no(409, 'The other trip is over'));
  if (!runs(from) && from.ended_at < Date.now() - MOVE_WITHIN) return answer(res, no(409, 'This trip is over since more than two days'));
  const out = { seats: 0, parcels: 0, left: [] };
  const [low, high] = [from.id, to.id].sort((x, y) => x - y); // always in this order, so that two moves cannot wait for each other
  await inTurn(`trip${low}`, () => inTurn(`trip${high}`, async () => {
    const [a, z2] = await Promise.all([from.id, to.id].map((t) => get('SELECT * FROM dispatches WHERE id = ?', t)));
    if (a.end_reason === 'arrived') return; // they are where they wanted to go
    const rows = (await taken(a.id)).filter((r) => !b.seats || b.seats.includes(r.id));
    if (!rows.length) return;
    const plan = await layout(z2);
    if (!plan || !runs(z2)) { out.left.push(...rows.map((r) => `${r.name || 'A passenger'}: the other trip has no seat map`)); return; }
    for (const r of rows) {
      const there = await taken(z2.id), used = new Set([...plan.out, ...there.map((x) => x.seat)]);
      const seat = [r.seat, ...plan.labels].find((s) => plan.labels.includes(s) && !used.has(s));
      if (r.user_id && there.some((x) => x.user_id === r.user_id)) out.left.push(`${r.name}: has a seat there already`);
      else if (!seat || !plan.free(await loadOfTrip(z2.id))) out.left.push(`${r.name || 'A passenger'}: no seat is free`);
      else { await run("UPDATE trip_seats SET trip_id = ?, seat = ?, state = ?, boarded_at = ? WHERE id = ?", z2.id, seat, ...(r.name ? ['reserved', null] : ['boarded', r.boarded_at]), r.id); if (r.state === 'boarded') await gotOff(a.id); out.seats++; }
    }
  }));
  for (const p0 of await all("SELECT id FROM parcels WHERE trip_id = ? AND status IN ('on_trip','failed') ORDER BY id", from.id)) {
    if (b.parcels && !b.parcels.includes(p0.id)) continue;
    await inTurn(`parcel${p0.id}`, async () => {
      const p = await get("SELECT * FROM parcels WHERE id = ? AND trip_id = ? AND status IN ('on_trip','failed')", p0.id, from.id);
      const failed = p && (await putOn(p, to.id));
      if (failed) out.left.push(`#${p.id} ${p.item}: ${failed.error}`); else if (p) out.parcels++;
    });
  }
  for (const t of [from.id, to.id]) busUpdate(await refreshLoad(t));
  if (out.seats || out.parcels) {
    const [a, c] = [await nameOf(BUS, from.bus_id), await nameOf(BUS, to.bus_id)];
    await note(req.user, from.branch_id, `Moved ${[out.seats && many(out.seats, 'rider'), out.parcels && many(out.parcels, 'parcel')].filter(Boolean).join(' and ')} from ${a} to ${c}`, ['trip', from.id, `Trip ${from.id}`], ['trip', to.id, `Trip ${to.id}`], ['bus', from.bus_id, a], ['bus', to.bus_id, c]);
  }
  answer(res, { data: out });
});

/** The running trips for a parcel: those that can take it first, and why the others cannot. */
relationsApi.get('/admin/parcels/:id/trips', need('trips'), async (req, res) => {
  const p = await ownParcel(req);
  if (!p) return answer(res, missing);
  const [scope, ...args] = scopeSql(req.user, 'd.branch_id'), to = p.dropoff.toLowerCase();
  const trips = (await all(`SELECT d.*, b.name AS bus_name, r.name AS route_name FROM dispatches d JOIN buses b ON b.id = d.bus_id LEFT JOIN routes r ON r.id = d.route_id WHERE d.org_id = ? AND d.ended_at IS NULL AND d.load_kg IS NOT NULL${scope}`, req.user.orgId, ...args)).filter((d) => runs(d) && d.id !== p.trip_id);
  const rows = await Promise.all(trips.map(async (d) => {
    const { kg } = await loadOfTrip(d.id), why = whyNot(p, d, kg), plan = parsePlan(d.plan);
    const passes = (plan?.stops ?? []).slice(1).find((s) => { const n = s.name.toLowerCase(); return to.includes(n) || n.includes(to); })?.name ?? null;
    return { tripId: d.id, bus: d.bus_name, line: d.route_name ?? plan?.title ?? null, ok: !why, why, kg, limit: d.load_kg, passes, sameRoute: p.route_id != null && p.route_id === d.route_id && (p.direction == null || p.direction === d.direction) };
  }));
  answer(res, { data: rows.sort((a, b) => b.ok - a.ok || b.sameRoute - a.sameRoute || !!b.passes - !!a.passes || (b.limit - b.kg) - (a.limit - a.kg)) });
});

// ---------- the regular riders of a route ----------
const regulars = (routeId) => all('SELECT u.id, u.name, u.member_id, x.stop_id, x.direction, s.name AS stop FROM route_riders x JOIN users u ON u.id = x.user_id LEFT JOIN stops s ON s.id = x.stop_id WHERE x.route_id = ? ORDER BY u.name, u.id', routeId);
relationsApi.get('/admin/routes/:id/riders', need('view'), async (req, res) => {
  const route = await own('routes', req.params.id, req.user);
  answer(res, route ? { data: (await regulars(route.id)).map((r) => ({ id: r.id, name: r.name, memberId: r.member_id ?? null, stopId: r.stop_id ?? null, stop: r.stop ?? null, direction: r.direction ?? null })) } : missing);
});
relationsApi.put('/admin/routes/:id/riders/:person', need('trips'), async (req, res) => {
  const b = parse(z.object({ stop_id: id.nullable().default(null), direction: z.enum(['incoming', 'outgoing']).nullable().default(null) }), req.body, res);
  if (!b) return;
  const [route, u] = [await own('routes', req.params.id, req.user), await own('users', req.params.person, req.user)];
  if (!route || u?.role !== 'rider' || u.status !== 'active') return answer(res, missing);
  if (b.stop_id && !(await get('SELECT 1 AS x FROM stops WHERE id = ? AND route_id = ?', b.stop_id, route.id))) return answer(res, no(400, 'No such stop on this route'));
  await run('INSERT INTO route_riders (route_id,user_id,org_id,stop_id,direction,created_at) VALUES (?,?,?,?,?,?) ON CONFLICT (route_id, user_id) DO UPDATE SET stop_id = excluded.stop_id, direction = excluded.direction', route.id, u.id, req.user.orgId, b.stop_id, b.direction, Date.now());
  toOrg(req.user.orgId, 'config:changed');
  await note(req.user, route.branch_id, `${u.name} is a regular rider of ${route.name}`, ['route', route.id, route.name], ['person', u.id, u.name]);
  answer(res);
});
relationsApi.delete('/admin/routes/:id/riders/:person', need('trips'), async (req, res) => {
  const route = await own('routes', req.params.id, req.user);
  const gone = route && (await get('DELETE FROM route_riders WHERE route_id = ? AND user_id = ? RETURNING user_id', route.id, idOf(req.params.person)));
  if (!gone) return answer(res, missing);
  toOrg(req.user.orgId, 'config:changed');
  const name = await nameOf(PERSON, gone.user_id);
  await note(req.user, route.branch_id, `${name} is no longer a regular rider of ${route.name}`, ['route', route.id, route.name], ['person', gone.user_id, name]);
  answer(res);
});

// ---------- what is connected to what ----------
const SOME = 10;
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const time = (ms) => new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
/** `total`: how many there are, when `items` are only the last of them. What is not set (no vehicle, no route) does not count. */
function group(title, all, total) {
  const items = all.filter((x) => x && x.id != null);
  return { title, items, total: total ?? items.length };
}
const thing = (kind, x, more = null, tone = null) => x && { kind, id: x.id, name: x.name, more, tone };
const one = async (kind, sql, value, more) => (value == null ? null : thing(kind, await get(sql.replace('SELECT name', 'SELECT id, name'), value), more));
const count = async (sql, ...args) => Number((await get(`SELECT COUNT(*) AS n FROM ${sql}`, ...args)).n);
const PAID = { fuel: 'fuel', toll: 'toll', case: 'traffic case', maintenance: 'repair', allowance: 'allowance', other: 'other' };
const PARCEL = { waiting: ['waiting', 'plan'], on_trip: ['on a trip', 'wait'], failed: ['not delivered', 'bad'], delivered: ['delivered', 'ok'] };
const parcelOf = (p) => ({ kind: 'parcel', id: p.id, name: `#${p.id} ${p.item}`, more: `${p.dropoff}, ${PARCEL[p.status][0]}`, tone: PARCEL[p.status][1] });
/** Trips of a route, a vehicle or a driver, newest first. */
async function tripsOf(column, value, user) {
  if (!['route_id', 'bus_id', 'driver_id'].includes(column)) throw new Error('column');
  const [scope, ...args] = scopeSql(user, 'd.branch_id'), where = `d.${column} = ? AND d.org_id = ?${scope}`;
  const rows = await all(`SELECT d.*, b.name AS bus_name, r.name AS route_name, u.name AS driver_name FROM dispatches d JOIN buses b ON b.id = d.bus_id LEFT JOIN routes r ON r.id = d.route_id JOIN users u ON u.id = d.driver_id WHERE ${where} ORDER BY d.start_at DESC LIMIT ${SOME}`, value, user.orgId, ...args);
  const show = (d) => ({ kind: 'trip', id: d.id, name: `${time(d.start_at)}, ${d.route_name ?? parsePlan(d.plan)?.title ?? 'no route'}`, more: `${d.bus_name} · ${d.driver_name}`, tone: d.ended_at ? null : 'ok' });
  const total = await count(`dispatches d WHERE ${where}`, value, user.orgId, ...args);
  return [group('On the road now', rows.filter((d) => !d.ended_at).map(show)), group('Earlier trips', rows.filter((d) => d.ended_at).map(show), total - rows.filter((d) => !d.ended_at).length)];
}
async function plansOf(column, value) {
  if (!['route_id', 'bus_id', 'driver_id'].includes(column)) throw new Error('column');
  return group('Schedules', (await all(`SELECT id, name, departure, status FROM trip_plans WHERE ${column} = ? ORDER BY departure`, value)).map((p) => thing('plan', p, `leaves at ${p.departure}${p.status === 'paused' ? ', paused' : ''}`)));
}
const LINKS = {
  async route(r, user) {
    const own2 = routeRules(r), [buses, riders, parcels, trips, plans, notices, stops] = await Promise.all([
      all('SELECT id, name, plate FROM buses WHERE default_route_id = ? ORDER BY id', r.id), regulars(r.id),
      all("SELECT * FROM parcels WHERE route_id = ? AND status <> 'delivered' ORDER BY id DESC", r.id), tripsOf('route_id', r.id, user), plansOf('route_id', r.id), count('notices WHERE route_id = ?', r.id), count('stops WHERE route_id = ?', r.id),
    ]);
    const past = trips[1].total;
    return {
      name: r.name, facts: [['Stops', String(stops)]],
      groups: [trips[0], group('Vehicles that usually drive it', buses.map((b) => thing('bus', b, b.plate))), group('Only these drivers', (await Promise.all((own2.drivers ?? []).map((x) => one('person', PERSON, x)))).filter(Boolean)), group('Only these types', (await Promise.all((own2.types ?? []).map((x) => one('type', TYPE, x)))).filter(Boolean)),
        group('Regular riders', riders.map((u) => thing('person', u, [u.stop, u.direction && (u.direction === 'incoming' ? 'to the base' : 'from the base')].filter(Boolean).join(', ') || null))), group('Parcels for this route', parcels.map(parcelOf)), plans, trips[1]],
      onDelete: [past && `${many(past, 'earlier trip')} with their bookings and costs`, plans.total && many(plans.total, 'schedule'), notices && many(notices, 'notice'), riders.length && `the list of ${many(riders.length, 'regular rider')}`],
      onKeep: [buses.length && `${many(buses.length, 'vehicle')} without a usual route`, parcels.length && `${many(parcels.length, 'parcel')} without a route`],
    };
  },
  async bus(b, user) {
    const [trips, plans, papers, fuel, costs] = await Promise.all([tripsOf('bus_id', b.id, user), plansOf('bus_id', b.id), count("files WHERE bus_id = ? AND kind = 'bus_paper'", b.id), count('fuel_logs WHERE bus_id = ?', b.id), count('trip_costs WHERE bus_id = ?', b.id)]);
    const past = trips[1].total;
    return {
      name: b.name, facts: [['Plate', b.plate], b.vendor_id && ['Owner', await nameOf('SELECT name FROM vendors WHERE id = ?', b.vendor_id)], ['Papers', String(papers)], b.status === 'broken' && ['Condition', 'Broken'], b.blocked && ['Trips', 'Blocked']],
      groups: [trips[0], group('Set up with', [await one('type', TYPE, b.type_id, 'transport type'), await one('route', ROUTE, b.default_route_id, 'usual route'), await one('person', PERSON, b.default_driver_id, 'usual driver')]), plans, trips[1]],
      onDelete: [past && `${many(past, 'earlier trip')} with their bookings`, fuel && many(fuel, 'fuel entry', 'fuel entries'), costs && many(costs, 'cost entry', 'cost entries'), papers && many(papers, 'paper')],
      onKeep: [plans.total && `${many(plans.total, 'schedule')} without a vehicle`],
    };
  },
  async person(u, user) {
    if (u.role === 'driver') {
      const [trips, plans, buses, routes] = await Promise.all([tripsOf('driver_id', u.id, user), plansOf('driver_id', u.id), all('SELECT id, name, plate FROM buses WHERE default_driver_id = ? ORDER BY id', u.id), all('SELECT * FROM routes WHERE org_id = ? ORDER BY name', u.org_id)]);
      const past = trips[1].total;
      return {
        name: u.name, facts: [['Role', 'Driver'], ['Contract', u.driver_type]],
        groups: [trips[0], group('Usual vehicles', buses.map((b) => thing('bus', b, b.plate))), group('Routes that name this driver', routes.filter((r) => routeRules(r).drivers?.includes(u.id)).map((r) => thing('route', r))), plans, trips[1]],
        onDelete: ['the account', past && `${many(past, 'earlier trip')} with their bookings`], onKeep: [plans.total && `${many(plans.total, 'schedule')} without a driver`, buses.length && `${many(buses.length, 'vehicle')} without a usual driver`],
      };
    }
    const [routes, seats] = await Promise.all([
      all('SELECT r.id, r.name, s.name AS stop FROM route_riders x JOIN routes r ON r.id = x.route_id LEFT JOIN stops s ON s.id = x.stop_id WHERE x.user_id = ? ORDER BY r.name', u.id),
      all(`SELECT s.trip_id, s.seat, s.state, d.start_at, d.ended_at, d.plan, r.name AS route_name FROM trip_seats s JOIN dispatches d ON d.id = s.trip_id LEFT JOIN routes r ON r.id = d.route_id WHERE s.user_id = ? ORDER BY d.start_at DESC LIMIT ${SOME}`, u.id),
    ]);
    return {
      name: u.name, facts: [['Role', u.priority ? 'Priority rider' : 'Rider'], u.member_id && ['ID', u.member_id]],
      groups: [group('Regular rider of', routes.map((r) => thing('route', r, r.stop))), group('Seats on trips', seats.map((s) => ({ kind: 'trip', id: s.trip_id, name: `${time(s.start_at)}, ${s.route_name ?? parsePlan(s.plan)?.title ?? 'no route'}`, more: `seat ${s.seat}, ${s.state}`, tone: s.ended_at ? null : 'ok' })), await count('trip_seats WHERE user_id = ?', u.id))],
      onDelete: ['the account', routes.length && `the place on ${many(routes.length, 'route')}`], onKeep: [seats.length && 'earlier bookings, with the name only'],
    };
  },
  async trip(d, user) {
    const spent = orgOf(d.org_id).costs && may(user, 'buses') ? (await spentOn('(?)', d.id)).get(d.id) : null;
    const plan = parsePlan(d.plan), [seats, parcels, planned] = await Promise.all([all("SELECT * FROM trip_seats WHERE trip_id = ? AND state <> 'absent' ORDER BY id", d.id), all('SELECT * FROM parcels WHERE trip_id = ? ORDER BY id', d.id), get('SELECT p.id, p.name FROM planned_runs r JOIN trip_plans p ON p.id = r.plan_id WHERE r.trip_id = ?', d.id)]);
    const who = plan?.instant && (await get('SELECT b.name AS bus, b.plate, u.name AS driver, u.phone FROM dispatches d JOIN buses b ON b.id = d.bus_id JOIN users u ON u.id = d.driver_id WHERE d.id = ?', d.id));
    const ENDS = { arrived: 'arrived', driver: 'ended by the driver', admin: 'ended by the office', silent: 'by itself, the phone was silent', idle: 'by itself, it never began' };
    return {
      name: `Trip ${d.id}`, active: runs(d), busId: d.bus_id, seats: d.seats != null, load: d.load_kg != null,
      instant: !!plan?.instant,
      facts: [['Left', time(d.start_at)], (d.ended_at || !plan?.open) && [d.ended_at ? 'Ended' : 'Should arrive', d.ended_at ? `${time(d.ended_at)}, ${ENDS[d.end_reason] ?? d.end_reason ?? 'ended'}` : time(d.expected_end)], ['Kind', plan?.instant ? 'instant trip from outside' : d.trip_type], ...(who ? [['Vehicle', `${who.bus}, ${who.plate}`], ['Driver', [who.driver, who.phone].filter(Boolean).join(', ')]] : []), plan?.note && ['Note', plan.note], d.walk_on && ['Without a booking', String(d.walk_on)], d.got_off && ['Got off on the way', String(d.got_off)], spent && ['Spent', `৳${spent.total} (${Object.entries(spent).filter(([k]) => k !== 'total').map(([k, n]) => `${PAID[k]} ৳${n}`).join(', ')})`],
        ...(plan?.legs ?? []).map((l) => ['Before that', `${l.bus} with ${l.driver}, until ${time(l.until)}${l.reason ? `: ${l.reason}` : ''}`])],
      groups: [group('Driven by', [await one('route', ROUTE, d.route_id, d.direction === 'outgoing' ? 'from the base' : 'to the base'), !who && (await one('bus', BUS, d.bus_id, 'vehicle')), !who && (await one('person', PERSON, d.driver_id, 'driver')), planned && thing('plan', planned, 'its schedule')]),
        { title: 'Riders', total: seats.length, items: seats.map((s) => ({ kind: s.user_id ? 'person' : null, id: s.user_id, booking: s.id, name: s.name || 'Passenger', more: [`seat ${s.seat}`, s.state, s.stop_name].filter(Boolean).join(', '), tone: s.state === 'boarded' ? 'ok' : null })) }, group('Parcels', parcels.map(parcelOf))],
      onDelete: [], onKeep: [],
    };
  },
  async parcel(p) {
    const goods = await goodsIn(p.id), counts = (g) => [`ordered ${g.qty} ${UNITS[g.unit][g.qty === 1 ? 0 : 1]}`, g.loaded != null && `loaded ${g.loaded}`, g.received != null && `received ${g.received}`].filter(Boolean).join(', ');
    const right = (g) => (g.loaded ?? g.qty) === g.qty && (g.received ?? g.loaded ?? g.qty) === (g.loaded ?? g.qty);
    const d = p.trip_id && (await get('SELECT * FROM dispatches WHERE id = ?', p.trip_id));
    return {
      name: `#${p.id} ${p.item}`, facts: [['Status', PARCEL[p.status][0]], ['From', p.pickup], ['To', p.dropoff], ['Weight', `${p.weight_kg} kg`], p.cod_amount > 0 && ['Cash to take', `৳${p.cod_amount}`], p.received_by && ['Received by', p.received_by], p.note && ['Note', p.note], p.load_note && ['Driver, when loading', p.load_note], p.got_note && ['Driver, at the hand-over', p.got_note]],
      groups: [{ title: 'Goods', total: goods.length, items: goods.map((g) => ({ kind: null, id: g.id, name: g.name, more: counts(g), tone: right(g) ? null : 'bad' })) }, group('Goes with', [await one('route', ROUTE, p.route_id, 'its route'), d && { kind: 'trip', id: d.id, name: `Trip ${d.id}`, more: time(d.start_at), tone: runs(d) ? 'ok' : null }, d && (await one('bus', BUS, d.bus_id, 'vehicle')), d && (await one('person', PERSON, d.driver_id, 'driver'))])], onDelete: [], onKeep: [],
    };
  },
  async type(t, user) {
    const [scope, ...args] = scopeSql(user, 'branch_id');
    const [buses, routes] = await Promise.all([all(`SELECT id, name, plate FROM buses WHERE type_id = ? AND guest = FALSE${scope} ORDER BY id`, t.id, ...args), all(`SELECT * FROM routes WHERE org_id = ?${scope} ORDER BY name`, t.org_id, ...args)]);
    return { name: t.name, facts: [['Made for', t.category], t.seats && ['Seats', String(t.seats)], t.load_kg && ['Carries', `${t.load_kg} kg`]], groups: [group('Vehicles', buses.map((b) => thing('bus', b, b.plate))), group('Routes that name this type', routes.filter((r) => routeRules(r).types?.includes(t.id)).map((r) => thing('route', r)))], onDelete: [], onKeep: [] };
  },
};
const FIND = {
  route: (req) => own('routes', req.params.id, req.user), bus: (req) => own('buses', req.params.id, req.user), trip: (req) => own('dispatches', req.params.id, req.user), parcel: ownParcel,
  person: async (req) => { const u = await own('users', req.params.id, req.user); return u && ['driver', 'rider'].includes(u.role) ? u : null; }, // the team has its own page
  type: (req) => (isScoped(req.user) && !req.user.branchIds.length ? null : get('SELECT * FROM transport_types WHERE id = ? AND org_id = ?', idOf(req.params.id), req.user.orgId)),
};
relationsApi.get('/admin/links/:kind/:id', need('view'), async (req, res) => {
  const { kind } = req.params, row = Object.hasOwn(FIND, kind) ? await FIND[kind](req) : null;
  if (!row) return answer(res, missing);
  const { facts, groups, onDelete, onKeep, ...x } = await LINKS[kind](row, req.user);
  answer(res, { data: { kind, id: row.id, branchId: row.branch_id ?? null, ...x, facts: facts.filter(Boolean), groups: groups.filter((g) => g.total), onDelete: onDelete.filter(Boolean), onKeep: onKeep.filter(Boolean) } });
});

relationsApi.get('/admin/activity', need('view'), async (req, res) => {
  const n = z.coerce.number().int().positive().optional();
  const d = parse(z.object({ kind: z.enum(['route', 'bus', 'person', 'trip', 'parcel', 'type', 'plan']).optional(), id: n, before: n, branch: n }), req.query, res);
  if (!d) return;
  if (d.branch && !inScope(req.user, d.branch)) return answer(res, missing);
  const scope = d.branch ? [' AND a.branch_id = ?', d.branch] : scopeSql(req.user, 'a.branch_id');
  answer(res, { data: await activity(req.user.orgId, scope, { ...d, kind: d.id ? d.kind : undefined }) });
});
