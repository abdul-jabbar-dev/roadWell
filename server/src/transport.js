// What a vehicle carries: transport types, seats on a trip, and parcels.
import { randomInt } from 'node:crypto';
import express from 'express';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { all, get, run, isDuplicate, bool } from './db.js';
import { orgOf } from './orgs.js';
import { requireAuth } from './auth.js';
import { may, inScope, scopeSql, isRider } from './scope.js';
import { seesTrip } from './sight.js';
import { pickBranch } from './branches.js';
import { reload, activeTrip, parsePlan, refreshLoad, seatsChanged, loadOfTrip, typeOfBus } from './tracking.js';
import { seatLabels, seatsOut, offeredSeats, freeSeats } from './seats.js';
import { toOrg, busUpdate } from './realtime.js';
import { rulesOf, routeRules } from './rules.js';
import { note, diff } from './activity.js';
import { ridersOn, provenOn, seated, unseated } from './riders.js';
import { gotOff, countOff, parcelBack } from './carried.js';
import { sendFile, removeFiles } from './files.js';
import { rawPicture, addFile, dropFiles } from './media.js';
import { goodsField, countField, goodsOf, goodsIn, itemView, titleOf, listOf, saveGoods, counted, offIn, writeCount, forgetCount, pictureIn, picturesOf } from './goods.js';

export const transportApi = express.Router();
const anyUser = requireAuth(), adminLogin = requireAuth(['admin']);
const need = (what) => (req, res, next) => adminLogin(req, res, () => (may(req.user, what) ? next() : res.status(403).json({ error: 'Your role does not allow this' })));
const driver = requireAuth(['driver']);
export const parse = (schema, body, res) => {
  const r = schema.safeParse(body ?? {});
  if (r.success) return r.data;
  res.status(400).json({ error: 'Invalid input', details: r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) });
  return null;
};
/** `code`: a short name for the screens that say it in their own words. */
export const no = (status, error, code) => ({ status, error, code });
export const answer = (res, r) => (r?.error ? res.status(r.status).json({ error: r.error, code: r.code }) : res.status(r?.status ?? 200).json(r?.data ?? { ok: true }));
export const idOf = (v) => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : 0; };

// "Is there still room?" and "take it" must not be interrupted by the same question from someone else.
// One server process owns the live state, so a queue per trip (or parcel) is enough.
const queues = new Map();
export function inTurn(key, work) {
  const mine = (queues.get(key) ?? Promise.resolve()).then(work, work);
  const quiet = mine.catch(() => {}).then(() => { if (queues.get(key) === quiet) queues.delete(key); });
  queues.set(key, quiet);
  return mine;
}

// ---------- transport types ----------
const NEEDS = ['seats', 'cod'];
const CARRIES = { passenger: ['seats'], parcel: ['load_kg'], mixed: ['seats', 'load_kg'] };
const USUAL = [
  ['Bus', 'passenger', 52, null, ['seats']], ['Minibus', 'passenger', 32, null, ['seats']], ['Microbus', 'passenger', 12, null, ['seats']],
  ['Pickup', 'parcel', null, 1000, ['cod']], ['Covered van', 'parcel', null, 3000, ['cod']], ['Staff bus with parcel', 'mixed', 52, 500, ['seats']],
];
const typeFields = {
  name: z.string().trim().min(2).max(60), category: z.enum(['passenger', 'parcel', 'mixed']),
  seats: z.number().int().min(1).max(200).nullable(), load_kg: z.number().int().min(1).max(100_000).nullable(),
  needs: z.array(z.enum(NEEDS)).max(NEEDS.length), status: z.enum(['active', 'draft']),
};
const typeView = (t) => ({ id: t.id, name: t.name, category: t.category, seats: t.seats, loadKg: t.load_kg, needs: JSON.parse(t.needs).filter((n) => NEEDS.includes(n)), status: t.status });
/** The type as it is stored: only what its category carries. */
function tidyType(t) {
  const missing = CARRIES[t.category].find((k) => t[k] == null);
  if (missing) return no(400, missing === 'seats' ? 'How many seats does it have?' : 'How many kg may it carry?');
  const passengers = t.category !== 'parcel', parcels = t.category !== 'passenger';
  return { ...t, seats: passengers ? t.seats : null, load_kg: parcels ? t.load_kg : null, needs: JSON.stringify([...new Set(t.needs)].filter((n) => NEEDS.includes(n) && (n === 'seats' ? passengers : parcels))) };
}
const ownType = (req) => get('SELECT * FROM transport_types WHERE id = ? AND org_id = ?', idOf(req.params.id), req.user.orgId);
const saveType = (orgId, t) => get('INSERT INTO transport_types (org_id,name,category,seats,load_kg,needs,status,created_at) VALUES (?,?,?,?,?,?,?,?) RETURNING id', orgId, t.name, t.category, t.seats, t.load_kg, t.needs, t.status, Date.now());
const changed = async (orgId) => { await reload(); toOrg(orgId, 'config:changed'); };
const sameName = (e) => { if (isDuplicate(e)) return no(409, 'Another type has this name'); throw e; };

transportApi.get('/admin/types', need('view'), async (req, res) => {
  res.json((await all('SELECT * FROM transport_types WHERE org_id = ? ORDER BY id', req.user.orgId)).map(typeView));
});
transportApi.post('/admin/types', need('company'), async (req, res) => {
  const d = parse(z.object({ ...typeFields, seats: typeFields.seats.default(null), load_kg: typeFields.load_kg.default(null), needs: typeFields.needs.default([]), status: typeFields.status.default('active') }), req.body, res);
  if (!d) return;
  const t = tidyType(d);
  if (t.error) return answer(res, t);
  const row = await saveType(req.user.orgId, t).catch(sameName);
  if (!row.error) { await changed(req.user.orgId); await note(req.user, null, `Added the transport type ${t.name}`, ['type', row.id, t.name]); }
  answer(res, row.error ? row : { status: 201, data: { id: row.id } });
});
// A start for someone who has none: the vehicles most people here have.
transportApi.post('/admin/types/usual', need('company'), async (req, res) => {
  if (await get('SELECT 1 AS x FROM transport_types WHERE org_id = ? LIMIT 1', req.user.orgId)) return answer(res, no(409, 'You already have transport types'));
  for (const [name, category, seats, load, needs] of USUAL) {
    await run('INSERT INTO transport_types (org_id,name,category,seats,load_kg,needs,created_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT DO NOTHING', req.user.orgId, name, category, seats, load, JSON.stringify(needs), Date.now());
  }
  await changed(req.user.orgId);
  answer(res, { status: 201 });
});
transportApi.patch('/admin/types/:id', need('company'), async (req, res) => {
  const d = parse(z.object(typeFields).partial(), req.body, res);
  if (!d) return;
  const cur = await ownType(req);
  if (!cur) return answer(res, no(404, 'No such type'));
  const t = tidyType({ ...cur, needs: JSON.parse(cur.needs), ...d });
  if (t.error) return answer(res, t);
  if (t.status === 'draft' && (await get('SELECT 1 AS x FROM buses WHERE type_id = ? AND guest = FALSE AND off_at IS NULL LIMIT 1', cur.id))) return answer(res, no(409, 'Vehicles use this type. Give them another one first.'));
  const failed = await run('UPDATE transport_types SET name=?, category=?, seats=?, load_kg=?, needs=?, status=? WHERE id=?', t.name, t.category, t.seats, t.load_kg, t.needs, t.status, cur.id).catch(sameName);
  if (!failed) {
    await changed(req.user.orgId); // a running trip keeps what it started with
    const what = await diff(cur, t, { name: 'Name', category: 'Made for', seats: 'Seats', load_kg: 'Kilos', needs: ['What it needs', 'hidden'], status: 'Status' });
    if (what) await note(req.user, null, `Changed the transport type ${t.name}. ${what}`, ['type', cur.id, t.name]);
  }
  answer(res, failed);
});
transportApi.delete('/admin/types/:id', need('company'), async (req, res) => {
  const cur = await ownType(req);
  if (!cur) return answer(res, no(404, 'No such type'));
  if (await get('SELECT 1 AS x FROM buses WHERE type_id = ? AND guest = FALSE AND off_at IS NULL LIMIT 1', cur.id)) return answer(res, no(409, 'Vehicles use this type. Give them another one first.'));
  await run('DELETE FROM transport_types WHERE id = ?', cur.id);
  await changed(req.user.orgId);
  await note(req.user, null, `Deleted the transport type ${cur.name}`);
  res.status(204).end();
});

// ---------- the kind of a trip ----------
export const TRIP_TYPES = ['passenger', 'parcel', 'mixed', 'charter'];
/** What a new trip of this bus carries: {type, seats, load, capacity, needs}, or {error}. The trip keeps it, so later changes of the type do not touch it. */
export function kindOf(bus, d) {
  const t = typeOfBus(bus);
  const type = d.type ?? t?.category ?? 'passenger';
  if (type === 'charter') return { type, seats: null, load: null }; // the whole vehicle is hired: nothing to count
  if (type !== 'passenger' && !t) return { error: 'Give this vehicle a transport type first, so that its limit is known' };
  if (t && t.category !== 'mixed' && t.category !== type) return { error: `${t.name} is not made for this kind of trip` };
  const out = { type, seats: null, load: type === 'passenger' ? null : t.load_kg, needs: t ? JSON.parse(t.needs) : [] };
  if (type === 'parcel' || !t) return d.seats != null ? { error: 'This vehicle has no seats to offer. Give it a transport type with seats.' } : out;
  const works = t.seats - seatsOut(bus.seats_out, t.seats).length;
  if ((d.seats ?? 0) > works) return { error: `This vehicle has ${works} working seats` };
  return { ...out, seats: d.seats ?? works, capacity: t.seats };
}

// ---------- seats ----------
export const runs = (d) => activeTrip(d.bus_id)?.id === d.id;
const seen = (u, d) => seesTrip(u, { id: d.id, busId: d.bus_id, routeId: d.route_id, type: d.trip_type });
/** May this person look at the seats of the trip? `manage`: or change them, which its driver and the office may. */
function mayTouch(u, d, manage) {
  if (d?.org_id !== u.orgId) return false;
  if (isRider(u)) return !manage && seen(u, d);
  if (u.role === 'driver' && !u.developer) return d.driver_id === u.id;
  return may(u, manage ? 'trips' : 'view') && inScope(u, d.branch_id);
}
const noTrip = no(404, 'No such trip'), overNow = no(409, 'This trip is over');
/** The seats that the vehicle of a trip has, or null when they are not counted. */
function layoutOf(d, seatsOutText) {
  const { capacity, needs = [] } = parsePlan(d.plan) ?? {};
  if (!capacity) return null;
  const offered = offeredSeats(d, { capacity }, seatsOutText), labels = seatLabels(capacity), broken = seatsOut(seatsOutText, capacity);
  // Fewer on offer than the vehicle has: then it is the first ones, so that nobody gets seat 7C on a trip with five.
  const out = offered == null ? broken : [...broken, ...labels.filter((s) => !broken.includes(s)).slice(offered)];
  return { labels, out, spare: (s) => !broken.includes(s), booking: needs.includes('seats'), offered, free: (load, walkOn = d.walk_on) => freeSeats(offered, load, walkOn) };
}
export const layout = async (d) => layoutOf(d, (await get('SELECT seats_out FROM buses WHERE id = ?', d.bus_id)).seats_out);
export const taken = (tripId) => all("SELECT * FROM trip_seats WHERE trip_id = ? AND state <> 'absent'", tripId);

// The database can be far away: every question that waits for the one before costs its full way there and back.
// So a trip is read in one go, written once, and the answer comes from what we have. That is safe because all changes
// of the seats of a trip are made here (and in relations.js) in the turn of that trip, by this one process.
/** A trip and all its bookings: {d, plan, rows}, or null. */
async function aboard(tripId) {
  const [d, rows] = await Promise.all([get('SELECT d.*, b.seats_out FROM dispatches d JOIN buses b ON b.id = d.bus_id WHERE d.id = ?', tripId), all('SELECT * FROM trip_seats WHERE trip_id = ? ORDER BY id', tripId)]);
  return d ? { d, rows, plan: layoutOf(d, d.seats_out) } : null;
}
const present = (t) => t.rows.filter((r) => r.state !== 'absent');
const loadOfRows = (t) => ({ boarded: t.rows.filter((r) => r.state === 'boarded').length, reserved: t.rows.filter((r) => r.state === 'reserved').length });
/** On board without a seat of their own: as many as the driver counted, or more when more phones say so. `but`: not this one, who gets a seat now. */
const unseatedPhones = (t, but) => ridersOn(t.d.id).filter((id) => id !== but && !present(t).some((r) => r.user_id === id)).length;
const nameless = (t) => t.rows.filter((r) => r.state === 'boarded' && !r.user_id && !r.name).length;
const standing = (t, walkOn = t.d.walk_on, but = null) => Math.max(walkOn, unseatedPhones(t, but) - nameless(t));
const freeNow = (t, walkOn, but) => t.plan.free(loadOfRows(t), standing(t, walkOn, but));
/** Tell the open screens what `t` has now. */
const publish = (t) => busUpdate(seatsChanged(t.d, { ...loadOfRows(t), standing: standing(t) }));
/** `work(t)` changes the seats of the trip in the address, in the database and in `t`. It returns an error, or what to answer; nothing: the new seat map. */
const inTrip = (req, res, work, manage = true) => {
  const id = idOf(req.params.id);
  return inTurn(`trip${id}`, async () => {
    const t = await aboard(id);
    return mayTouch(req.user, t?.d, manage) ? (await work(t)) ?? seatMap(t, req.user) : noTrip;
  }).then((r) => answer(res, r));
};

/** The seats as they are now. Whoever changes one gets this as the answer; `rev` is the one of the live trip, so a page knows if it has the newest. */
function seatMap(t, user) {
  const { d, plan, rows } = t, load = loadOfRows(t), rider = isRider(user);
  if (!plan) return no(409, 'This trip has no seat map. Its vehicle needs a transport type with seats.');
  const show = (r) => ({ id: r.id, seat: r.seat, name: r.name, memberId: r.member_id, stop: r.stop_name, state: r.state, at: r.created_at, boardedAt: r.boarded_at });
  const mine = rows.findLast((r) => r.user_id === user.id && r.state !== 'absent');
  return { status: 200, data: {
    tripId: d.id, rev: activeTrip(d.bus_id)?.rev, active: runs(d), booking: plan.booking, offered: plan.offered, ...load, walkOn: d.walk_on, phones: unseatedPhones(t), free: freeNow(t),
    seats: plan.labels.map((seat) => {
      const r = rows.find((x) => x.seat === seat && x.state !== 'absent');
      return { seat, state: r?.state ?? (plan.out.includes(seat) ? 'out' : 'free'), ...(!r && plan.out.includes(seat) && plan.spare(seat) && { spare: true }), ...(r && !rider && { booking: show(r) }) }; // riders are not told who sits where
    }),
    mine: mine ? { seat: mine.seat, state: mine.state, stop: mine.stop_name } : null,
    ...(!rider && { absent: rows.filter((r) => r.state === 'absent').map(show) }),
  } };
}
const showSeats = async (req, res) => {
  const t = await aboard(idOf(req.params.id));
  answer(res, mayTouch(req.user, t?.d, false) ? seatMap(t, req.user) : noTrip);
};
transportApi.get('/trips/:id/seats', anyUser, showSeats);

/** Give someone a seat: this one, or the first that is free. The caller holds the turn of the trip. */
async function seat(t, who, wanted) {
  const { d, plan } = t;
  if (!runs(d)) return overNow;
  if (!plan) return no(409, 'This trip has no seat map');
  if (wanted && !plan.labels.includes(wanted)) return no(400, 'No such seat');
  if (who.user_id && !plan.booking) return no(409, 'Seats are not booked on this trip. Just get on.');
  const rows = present(t);
  if (who.user_id && rows.some((r) => r.user_id === who.user_id)) return no(409, 'You already have a seat on this trip');
  const room = freeNow(t, d.walk_on, who.user_id), stands = !room && who.here && d.walk_on > 0 && freeNow(t, d.walk_on - 1, who.user_id); // one who stood sits down now
  if (!room && !stands) return no(409, 'No seat is free any more', 'full');
  const used = new Set([...plan.out, ...rows.map((r) => r.seat)]), label = wanted ?? plan.labels.find((s) => !used.has(s));
  if (!label || used.has(label)) return no(409, 'This seat is taken. Choose another one.');
  if (stands) { await run('UPDATE dispatches SET walk_on = walk_on - 1 WHERE id = ?', d.id); d.walk_on--; }
  const row = await get('INSERT INTO trip_seats (org_id,trip_id,seat,user_id,name,member_id,stop_name,state,created_at,boarded_at) VALUES (?,?,?,?,?,?,?,?,?,?) RETURNING *', d.org_id, d.id, label, who.user_id ?? null, who.name, who.member_id ?? null, who.stop ?? null, who.here ? 'boarded' : 'reserved', Date.now(), who.here ? Date.now() : null);
  t.rows.push(row);
  publish(t);
  return { status: 201, data: { id: row.id, seat: row.seat } };
}
const giveSeat = (tripId, who, wanted) => inTurn(`trip${tripId}`, async () => seat(await aboard(tripId), who, wanted));
const stopName = (d, id) => parsePlan(d.plan)?.stops?.find((s) => s.id === id)?.name ?? null;
const seatSchema = z.string().trim().toUpperCase().max(4);

transportApi.post('/trips/:id/seat', requireAuth(['rider']), async (req, res) => {
  const b = parse(z.object({ seat: seatSchema.optional(), stop_id: z.number().int().optional() }), req.body, res);
  if (b) await inTrip(req, res, async (t) => {
    const { d } = t;
    const [me, route, regular] = await Promise.all([get('SELECT id, name, member_id, priority FROM users WHERE id = ?', req.user.id), d.route_id && get('SELECT rules FROM routes WHERE id = ?', d.route_id), d.route_id && get('SELECT 1 AS x FROM route_riders WHERE route_id = ? AND user_id = ?', d.route_id, req.user.id)]);
    if (route && routeRules(route).members_only && !regular) return no(403, 'Seats on this route are for its regular riders. Ask the office to add you.');
    if (parsePlan(d.plan)?.audience === 'priority' && !me.priority) return no(403, 'This trip is for priority riders');
    return seat(t, { user_id: me.id, name: me.name, member_id: me.member_id, stop: stopName(d, b.stop_id), here: provenOn(me.id, d.id) }, b.seat);
  }, false);
});
/** Takes one booking away. */
async function free(t, row) {
  await run('DELETE FROM trip_seats WHERE id = ?', row.id);
  if (row.state === 'boarded') {
    await gotOff(t.d.id, row.boarded_at);
    if (row.user_id) unseated(row.user_id, t.d.id);
  }
  t.rows = t.rows.filter((r) => r !== row);
  publish(t);
}
const done = { status: 200, data: { ok: true } };
transportApi.delete('/trips/:id/seat', requireAuth(['rider']), (req, res) => inTrip(req, res, async (t) => {
  const mine = t.rows.find((r) => r.user_id === req.user.id && r.state === 'reserved');
  if (!mine) return no(409, 'You have no booking that can be cancelled');
  await free(t, mine);
  return done;
}, false));

// The office or the driver writes down a person who has no account.
transportApi.post('/trips/:id/seats', anyUser, async (req, res) => {
  const b = parse(z.object({ seat: seatSchema.optional(), name: z.string().trim().min(1).max(80) }), req.body, res);
  if (b) await inTrip(req, res, (t) => seat(t, { name: b.name }, b.seat));
});
// One tap on the seat plan: somebody without a booking sits there, or not any more. Says how it is, not what to change, so a message that comes twice does no harm.
const tapSeat = async (req, res) => {
  const b = parse(z.object({ taken: z.boolean() }), req.body, res), label = String(req.params.seat).toUpperCase();
  if (b) await inTrip(req, res, async (t) => {
    const now = present(t).find((r) => r.seat === label);
    if (now && (now.user_id || now.name)) return no(409, 'Someone has booked this seat');
    if (b.taken && !now) {
      const r = await seat(t, { name: '', here: true }, label);
      if (r.error) return r;
    } else if (!b.taken && now) await free(t, now);
  });
};
transportApi.put('/trips/:id/seats/:seat', anyUser, tapSeat);
const markBooking = async (req, res) => {
  const b = parse(z.object({ seat: seatSchema.optional(), state: z.enum(['reserved', 'boarded', 'absent']).optional() }), req.body, res);
  if (b) await inTrip(req, res, async (t) => {
    const cur = t.rows.find((r) => r.id === idOf(req.params.booking));
    return cur && t.plan ? mark(t, cur, b) : no(404, 'No such booking');
  });
};
/** Another seat or another state for a booking. Returns an error, or nothing. The caller holds the turn of the trip. */
async function mark(t, cur, b) {
  const { d, plan } = t;
  if (!runs(d)) return overNow;
  let label = b.seat ?? cur.seat;
  const state = b.state ?? cur.state;
  if (!plan.labels.includes(label)) return no(400, 'No such seat');
  if (state !== 'absent') {
    const others = present(t).filter((r) => r !== cur), used = new Set([...plan.out, ...others.map((r) => r.seat)]);
    if (cur.state === 'absent' && !b.seat && used.has(label)) label = plan.labels.find((s) => !used.has(s)) ?? label; // came after all, but somebody else sits there now
    if (plan.out.includes(label)) return no(409, plan.spare(label) ? 'This seat is not offered on this trip' : 'This seat is out of service');
    if (others.some((r) => r.seat === label || (cur.user_id && r.user_id === cur.user_id))) return no(409, 'This seat is taken. Choose another one.');
    if (cur.state === 'absent' && !freeNow(t)) return no(409, 'No seat is free any more', 'full');
  }
  const was = cur.state, next = { seat: label, state, boarded_at: state === 'boarded' ? cur.boarded_at ?? Date.now() : null };
  await run('UPDATE trip_seats SET seat = ?, state = ?, boarded_at = ? WHERE id = ?', next.seat, next.state, next.boarded_at, cur.id);
  Object.assign(cur, next);
  if (cur.user_id && state === 'boarded') seated({ id: cur.user_id, orgId: d.org_id, name: cur.name, memberId: cur.member_id }, { busId: d.bus_id, trip: { id: d.id } }, cur.boarded_at);
  else if (cur.user_id && was === 'boarded') unseated(cur.user_id, d.id);
  publish(t);
}
/** The seat of a rider whose phone says they are on the bus, or that they are not after all (see riders.js). Only what nobody else has changed meanwhile. */
export const phoneSeats = {
  tick: (tripId, userId) => inTurn(`trip${tripId}`, async () => {
    const t = await aboard(tripId), cur = t?.plan && t.rows.findLast((r) => r.user_id === userId);
    if (!cur || cur.state === 'boarded' || await mark(t, cur, { state: 'boarded' })) return null;
    return cur.boarded_at;
  }),
  untick: (tripId, userId, at) => inTurn(`trip${tripId}`, async () => {
    const t = await aboard(tripId), cur = t?.plan && t.rows.find((r) => r.user_id === userId && r.state === 'boarded' && r.boarded_at === at);
    if (cur) await mark(t, cur, { state: 'reserved' });
  }),
  left: (tripId, userId) => inTurn(`trip${tripId}`, async () => {
    const t = await aboard(tripId), cur = t && runs(t.d) && t.rows.find((r) => r.user_id === userId && r.state === 'boarded');
    if (cur) await free(t, cur);
  }),
  recount: (tripId) => inTurn(`trip${tripId}`, async () => {
    const t = await aboard(tripId), live = t && activeTrip(t.d.bus_id);
    if (live?.id === tripId && (live.load.standing ?? live.walk_on) !== standing(t)) publish(t);
  }),
};
transportApi.patch('/trips/:id/seats/:booking', anyUser, markBooking);
transportApi.delete('/trips/:id/seats/:booking', anyUser, (req, res) => inTrip(req, res, async (t) => {
  const row = t.rows.find((r) => r.id === idOf(req.params.booking));
  if (!row) return no(404, 'No such booking');
  await free(t, row);
  return done;
}));
/** People on board who have no seat of their own. Sent as the whole number, so a message that comes twice does no harm. */
const countStanding = async (req, res) => {
  const b = parse(z.object({ count: z.number().int().min(0).max(300) }), req.body, res);
  if (b) await inTrip(req, res, async (t) => {
    if (!runs(t.d)) return overNow;
    await run('UPDATE dispatches SET walk_on = ? WHERE id = ?', b.count, t.d.id);
    await countOff(t.d.id, t.d.walk_on, b.count);
    t.d.walk_on = b.count;
    publish(t);
    return t.plan ? undefined : done; // people are counted on a trip without a seat plan too
  });
};
transportApi.post('/trips/:id/walk-on', anyUser, countStanding);
/** What a driver does with the seats, also for the one with a link (instant.js). They need `req.user` and the trip in `req.params.id`. */
export const driverSeats = { showSeats, tapSeat, markBooking, countStanding };

transportApi.put('/admin/buses/:id/seats-out', need('buses'), async (req, res) => {
  const b = parse(z.object({ seats: z.array(seatSchema).max(200) }), req.body, res);
  if (!b) return;
  const bus = await get('SELECT * FROM buses WHERE id = ? AND org_id = ?', idOf(req.params.id), req.user.orgId);
  if (!bus || !inScope(req.user, bus.branch_id)) return answer(res, no(404, 'No such bus'));
  const seats = [...new Set(b.seats)], labels = seatLabels(typeOfBus(bus)?.seats ?? 0);
  if (seats.some((s) => !labels.includes(s))) return answer(res, no(400, 'No such seat'));
  const d = activeTrip(bus.id);
  answer(res, await inTurn(d ? `trip${d.id}` : `bus${bus.id}`, async () => {
    if (d && (await taken(d.id)).some((r) => seats.includes(r.seat))) return no(409, 'Someone has this seat on the running trip. Move them first.');
    await run('UPDATE buses SET seats_out = ? WHERE id = ?', seats.length ? JSON.stringify(seats) : null, bus.id);
    if (d) busUpdate(await refreshLoad(d.id));
    return null;
  }));
});

// ---------- parcels ----------
const text = (max) => z.string().trim().min(1).max(max);
const phoneNumber = z.string().trim().regex(/^\+?[\d -]{6,20}$/, 'Enter a valid phone number');
const parcelFields = {
  item: text(120), weight_kg: z.number().positive().max(100_000), sender_name: text(80), sender_phone: z.union([z.literal(''), phoneNumber]),
  receiver_name: text(80), receiver_phone: z.union([z.literal(''), phoneNumber]), pickup: text(120), dropoff: text(120), cod_amount: z.number().int().min(0).max(10_000_000),
  route_id: z.number().int().positive().nullable(), direction: z.enum(['incoming', 'outgoing']).nullable(),
  secure: z.boolean(), // the driver needs the code of the receiver
};
const COLUMNS = Object.keys(parcelFields);
/** A new parcel: named by the office, or by its list of goods. */
const newParcel = z.object({
  ...parcelFields, item: z.string().trim().max(120).default(''), items: goodsField.default([]), receiver_phone: phoneNumber, sender_phone: parcelFields.sender_phone.default(''), cod_amount: parcelFields.cod_amount.default(0),
  route_id: parcelFields.route_id.default(null), direction: parcelFields.direction.default(null), secure: parcelFields.secure.optional(), branch_id: z.number().int().nullable().optional(),
});
/** What a link of an instant trip can carry (instant.js). What is left out is known there. */
export const orderField = newParcel.pick({ weight_kg: true, receiver_name: true, cod_amount: true, secure: true }).extend({
  items: goodsField.min(1), receiver_phone: parcelFields.receiver_phone.default(''), pickup: z.string().trim().max(120).default(''), dropoff: z.string().trim().max(120).default(''),
});
const stored = (v) => (typeof v === 'boolean' ? bool(v) : v);
const nameOfRoute = async (id) => (id == null ? null : (await get('SELECT name FROM routes WHERE id = ?', id))?.name);
const MAX_TRIES = 5;
const JOINED = `SELECT p.*, d.ended_at AS trip_ended, d.driver_id, d.bus_id, d.plan AS trip_plan, b.name AS bus_name, u.name AS driver_name, r.name AS route_name,
    i.trip_id AS link_trip, i.cancelled_at AS link_cancelled, i.expires_at AS link_until FROM parcels p
  LEFT JOIN instant_trips i ON i.id = p.instant_id
  LEFT JOIN routes r ON r.id = p.route_id
  LEFT JOIN dispatches d ON d.id = p.trip_id LEFT JOIN buses b ON b.id = d.bus_id LEFT JOIN users u ON u.id = d.driver_id`;
const forDriver = (p, items) => ({
  id: p.id, item: p.item, weightKg: p.weight_kg, senderName: p.sender_name, senderPhone: p.sender_phone, receiverName: p.receiver_name, receiverPhone: p.receiver_phone,
  pickup: p.pickup, dropoff: p.dropoff, cod: p.cod_amount, status: p.status, note: p.note, receivedBy: p.received_by, cashTaken: p.cash_taken, doneAt: p.done_at,
  needsCode: !!p.secure, locked: p.code_tries >= MAX_TRIES, tripId: p.trip_id,
  items: items.map(itemView), loadedAt: p.loaded_at, loadNote: p.load_note, loadPhoto: p.load_file ?? null, gotNote: p.got_note, gotPhoto: p.got_file ?? null,
});
/** `forLink`: it gets on when the driver with its link starts. `differs`: 'open' until the office has seen it. */
const forOffice = (p, items) => ({ ...forDriver(p, items), differs: [null, 'open', 'seen'][p.differs], forLink: p.status === 'waiting' && p.instant_id != null && p.link_trip == null && p.link_cancelled == null && p.link_until > Date.now(), secure: !!p.secure, code: p.secure ? p.code : null, photo: !!p.proof_photo, sign: !!p.proof_sign, branchId: p.branch_id ?? null, createdAt: p.created_at, routeId: p.route_id ?? null, routeName: p.route_name, direction: p.direction, busName: p.bus_name, driverName: p.driver_name, tripOver: !!p.trip_ended });
/** Rows of parcels with their goods. `view`: forDriver or forOffice. */
const shown = async (rows, view) => { const goods = await goodsOf(rows.map((p) => p.id)); return rows.map((p) => view(p, goods.get(p.id))); };
export const ownParcel = async (req) => { const p = await get(`${JOINED} WHERE p.id = ? AND p.org_id = ?`, idOf(req.params.id), req.user.orgId); return p && inScope(req.user, p.branch_id) ? p : null; };
const label = (p) => `#${p.id} ${p.item}`;
const about = (p) => ['parcel', p.id, label(p)];
const onTrip = (d) => [['trip', d.id, `Trip ${d.id}`], ['bus', d.bus_id, d.bus_name]];
/** Is the route named here one that this person works with? Answers the request when not. */
async function badRoute(id, req, res) {
  if (id == null) return false;
  const r = await get('SELECT branch_id FROM routes WHERE id = ? AND org_id = ?', id, req.user.orgId);
  if (r && inScope(req.user, r.branch_id)) return false;
  answer(res, no(400, 'No such route'));
  return true;
}
const noParcel = no(404, 'No such parcel');
/** Tell the open screens, and the trip it was or is on. */
export async function moved(orgId, ...trips) {
  for (const view of await Promise.all([...new Set(trips.filter(Boolean))].map(refreshLoad))) busUpdate(view);
  toOrg(orgId, 'parcels', { trips: trips.filter(Boolean) }); // a driver asks again only for their own
}
/** `work(parcel)` for a parcel of this office, one at a time. */
const withParcel = (req, res, work) => inTurn(`parcel${idOf(req.params.id)}`, async () => { const p = await ownParcel(req); return p ? work(p) : noParcel; }).then((r) => answer(res, r));

// ---------- pictures of earlier deliveries: taken until the end of 2026, kept for 90 days ----------
const PROOF = { photo: 'proof_photo', sign: 'proof_sign' };
const proofColumn = (req) => (Object.hasOwn(PROOF, req.params.kind) ? PROOF[req.params.kind] : null);
const filesOf = (p) => [p.proof_photo, p.proof_sign].filter(Boolean);
/** A file that stays behind costs a little room; it must not undo what the person did. */
const forget = (names) => removeFiles(names).catch((e) => console.error('[files] clean-up:', e.message));
// Pictures of people's doors are not kept longer than a complaint needs, and storage is limited.
const KEEP_PROOF_MS = 90 * 86_400_000;
export async function forgetOldProof() {
  const old = await all('SELECT id, proof_photo, proof_sign FROM parcels WHERE done_at < ? AND (proof_photo IS NOT NULL OR proof_sign IS NOT NULL) LIMIT 5000', Date.now() - KEEP_PROOF_MS);
  await removeFiles(old.flatMap(filesOf));
  for (const p of old) await run('UPDATE parcels SET proof_photo = NULL, proof_sign = NULL WHERE id = ?', p.id);
}

const KEEP_LISTED_MS = 30 * 86_400_000;
transportApi.get('/admin/parcels', need('trips'), async (req, res) => {
  const [scope, ...args] = scopeSql(req.user, 'p.branch_id');
  res.json(await shown(await all(`${JOINED} WHERE p.org_id = ? AND (p.status <> 'delivered' OR p.done_at > ?)${scope} ORDER BY p.id DESC LIMIT 1000`, req.user.orgId, Date.now() - KEEP_LISTED_MS, ...args), forOffice));
});
/** Counts that differ and that nobody in the office has seen yet. */
transportApi.get('/admin/parcels/differing', need('trips'), async (req, res) => {
  const [scope, ...args] = scopeSql(req.user, 'p.branch_id');
  res.json(await shown(await all(`${JOINED} WHERE p.org_id = ? AND p.differs = 1${scope} ORDER BY p.id DESC LIMIT 100`, req.user.orgId, ...args), forOffice));
});
transportApi.post('/admin/parcels/:id/seen', need('trips'), (req, res) => withParcel(req, res, async (p) => {
  if (p.differs !== 1) return null;
  await run('UPDATE parcels SET differs = 2 WHERE id = ?', p.id);
  await note(req.user, p.branch_id, `Saw that the count of parcel ${label(p)} differs`, about(p));
  return moved(p.org_id);
}));
/** Writes down a new parcel and returns it as the office sees it. `d`: as in newParcel. */
export async function addParcel(user, branch, d, instantId = null) {
  const row = { ...d, item: d.item || titleOf(d.items), secure: d.secure ?? !!orgOf(user.orgId).secure_parcels };
  const { id } = await get(`INSERT INTO parcels (org_id,branch_id,instant_id,code,created_at,${COLUMNS.join(',')}) VALUES (?,?,?,?,?,${COLUMNS.map(() => '?').join(',')}) RETURNING id`,
    user.orgId, branch, instantId, String(randomInt(10_000)).padStart(4, '0'), Date.now(), ...COLUMNS.map((c) => stored(row[c])));
  await saveGoods(user.orgId, id, d.items.map((g) => ({ ...g, id: undefined })));
  await moved(user.orgId);
  await note(user, branch, `Added parcel #${id} ${row.item}`, about({ id, item: row.item }), ['route', d.route_id, await nameOfRoute(d.route_id)]);
  return (await shown([await get(`${JOINED} WHERE p.id = ?`, id)], forOffice))[0];
}
transportApi.post('/admin/parcels', need('trips'), async (req, res) => {
  const d = parse(newParcel, req.body, res);
  if (!d || (await badRoute(d.route_id, req, res))) return;
  if (!d.item && !d.items.length) return answer(res, no(400, 'Write what it is'));
  const branch = await pickBranch(d.branch_id, req, res);
  if (branch === undefined) return;
  answer(res, { status: 201, data: await addParcel(req.user, branch, d) });
});
transportApi.patch('/admin/parcels/:id', need('trips'), async (req, res) => {
  const d = parse(z.object({ ...parcelFields, item: z.string().trim().max(120), items: goodsField }).partial(), req.body, res);
  if (d && !(await badRoute(d.route_id, req, res))) await withParcel(req, res, async (p) => {
    if (p.status !== 'waiting') return no(409, 'Take it off the trip before you change it');
    const goods = await goodsIn(p.id), before = titleOf(goods), named = d.item ?? p.item;
    if (d.items && !(await saveGoods(p.org_id, p.id, d.items))) return no(400, 'This list has changed. Open it again.');
    d.item = !named || named === before ? titleOf(d.items ?? goods) || p.item : named; // a name that came from the list goes with it
    await run(`UPDATE parcels SET ${COLUMNS.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, ...COLUMNS.map((c) => stored(d[c] === undefined ? p[c] : d[c])), p.id);
    const what = await diff({ ...p, goods: listOf(goods) }, { ...d, ...(d.items && { goods: listOf(d.items) }) }, { item: 'Item', goods: 'Goods', weight_kg: 'Kilos', cod_amount: 'Cash to take', secure: ['Code of the receiver', 'yes'], pickup: 'From', dropoff: 'To', route_id: ['Route', 'routes'], direction: 'Direction', sender_name: ['Sender', 'hidden'], sender_phone: ['Sender’s phone', 'hidden'], receiver_name: ['Receiver', 'hidden'], receiver_phone: ['Receiver’s phone', 'hidden'] });
    if (what) await note(req.user, p.branch_id, `Changed parcel ${label(p)}. ${what}`, about(p));
    return moved(p.org_id);
  });
});
transportApi.delete('/admin/parcels/:id', need('trips'), (req, res) => withParcel(req, res, async (p) => {
  if (p.status !== 'waiting') return no(409, 'Only a waiting parcel can be deleted');
  const pictures = await picturesOf(p);
  await run('DELETE FROM parcels WHERE id = ?', p.id);
  await dropFiles(pictures);
  await forget(filesOf(p)); // from a delivery that failed
  await note(req.user, p.branch_id, `Deleted parcel ${label(p)}`);
  return moved(p.org_id);
}));

const kilos = (n) => Math.round(n * 10) / 10;
transportApi.post('/admin/parcels/:id/load', need('trips'), async (req, res) => {
  const b = parse(z.object({ trip_id: z.number().int().positive() }), req.body, res);
  if (b) await withParcel(req, res, async (p) => {
    const d = await get('SELECT d.*, b.name AS bus_name FROM dispatches d JOIN buses b ON b.id = d.bus_id WHERE d.id = ? AND d.org_id = ?', b.trip_id, req.user.orgId);
    if (!d || !inScope(req.user, d.branch_id)) return no(400, 'No such trip');
    if (p.status !== 'waiting') return no(409, 'It is already on a trip');
    const failed = await putOn(p, d.id);
    if (!failed) await note(req.user, p.branch_id, `Put parcel ${label(p)} on ${d.bus_name}`, about(p), ...onTrip(d));
    return failed;
  });
});
/** Why this trip cannot take the parcel, or null. `kg`: what is on it already. */
export function whyNot(p, d, kg) {
  if (!runs(d)) return 'This trip is over';
  if (d.load_kg == null) return 'This trip carries no parcels';
  if (p.branch_id != null && d.branch_id != null && p.branch_id !== d.branch_id && rulesOf(d.org_id).parcel_branch.level === 'stop') return 'The parcel and the trip belong to different branches';
  if (p.cod_amount > 0 && !parsePlan(d.plan)?.needs?.includes('cod')) return 'This vehicle does not take cash on delivery';
  const over = kg + p.weight_kg - d.load_kg;
  return over > 0.001 ? `Too heavy: ${kilos(over)} kg over the limit of ${d.load_kg} kg` : null;
}
/** The parcel gets on this trip, from the store or from another trip. The caller holds the turn of the parcel. */
export const putOn = (p, tripId) => inTurn(`trip${tripId}`, async () => {
  const [d, load] = await Promise.all([get('SELECT * FROM dispatches WHERE id = ?', tripId), loadOfTrip(tripId)]), why = whyNot(p, d, load.kg);
  if (why) return no(409, why);
  if (p.trip_id !== d.id) await forgetCount(p);
  if (p.trip_id && p.trip_id !== d.id) await parcelBack(p);
  await run("UPDATE parcels SET trip_id = ?, status = 'on_trip', code_tries = 0, note = '', done_at = NULL WHERE id = ?", d.id, p.id);
  return moved(p.org_id, d.id, p.trip_id);
});

/** What gets on a new trip by itself, when its route says so: the regular riders, and the parcels that wait for this route. */
export async function fillTrip(tripId, route) {
  const own = routeRules(route), out = { seats: 0, parcels: 0, left: [] };
  const d = own.auto_seats || own.auto_parcels ? await get('SELECT * FROM dispatches WHERE id = ?', tripId) : null, plan = d && parsePlan(d.plan);
  if (own.auto_seats && d.seats != null && plan.needs.includes('seats')) {
    const regulars = await all(`SELECT u.id, u.name, u.member_id, u.priority, x.stop_id FROM route_riders x JOIN users u ON u.id = x.user_id
      WHERE x.route_id = ? AND u.org_id = ? AND u.role = 'rider' AND u.status = 'active' AND (x.direction IS NULL OR x.direction = ?) ORDER BY u.priority DESC, x.created_at, u.id`, route.id, d.org_id, d.direction);
    for (const u of regulars) {
      if ((plan.audience === 'priority' && !u.priority) || !seen({ id: u.id, orgId: d.org_id }, d)) continue;
      const r = await giveSeat(d.id, { user_id: u.id, name: u.name, member_id: u.member_id, stop: stopName(d, u.stop_id) });
      if (r.error) out.left.push(`${u.name}: ${r.error}`); else out.seats++;
    }
  }
  if (own.auto_parcels && d.load_kg != null) {
    for (const { id } of await all("SELECT id FROM parcels WHERE org_id = ? AND route_id = ? AND status = 'waiting' AND (direction IS NULL OR direction = ?) ORDER BY id", d.org_id, route.id, d.direction)) {
      await inTurn(`parcel${id}`, async () => {
        const p = await get("SELECT * FROM parcels WHERE id = ? AND status = 'waiting'", id);
        const failed = p && (await putOn(p, d.id));
        if (failed) out.left.push(`${label(p)}: ${failed.error}`); else if (p) out.parcels++;
      });
    }
  }
  return out;
}
transportApi.post('/admin/parcels/:id/unload', need('trips'), (req, res) => withParcel(req, res, async (p) => {
  if (!['on_trip', 'failed'].includes(p.status)) return no(409, 'It is not on a trip');
  await parcelBack(p);
  await forgetCount(p);
  await run("UPDATE parcels SET trip_id = NULL, status = 'waiting', done_at = NULL WHERE id = ?", p.id);
  await note(req.user, p.branch_id, `Took parcel ${label(p)} off ${p.bus_name}`, about(p), ...onTrip({ id: p.trip_id, bus_id: p.bus_id, bus_name: p.bus_name }));
  return moved(p.org_id, p.trip_id);
}));

const handOver = z.object({ received_by: z.string().trim().max(80).default(''), code: z.string().trim().max(10).optional(), cash_taken: z.boolean().default(false), cash: z.number().int().min(0).max(10_000_000).optional(), items: countField.optional(), note: z.string().trim().max(200).default('') });
const EVERY_ITEM = no(400, 'Count every item of the list once');
/** `b.cash`: what was really taken. `b.cash_taken`: all that was asked. With a code only all of it will do. `got`: the goods as the receiver counted them. */
async function deliver(user, p, b, exact, got) {
  const cash = (exact ? null : b.cash) ?? (b.cash_taken && p.cod_amount ? p.cod_amount : null);
  if (p.cod_amount > 0 && cash == null) return no(409, `Take ৳${p.cod_amount} first`);
  if (got) await writeCount(got, 'received');
  const off = got ? offIn(got, 'received') : '';
  await run("UPDATE parcels SET status = 'delivered', received_by = ?, cash_taken = ?, done_at = ?, note = '', got_note = ?, differs = ? WHERE id = ?", b.received_by || p.receiver_name, cash, Date.now(), b.note, off ? 1 : p.differs, p.id);
  const written = note(user, p.branch_id, `Delivered parcel ${label(p)}${cash != null ? `, ৳${cash} taken${cash < p.cod_amount ? ` of ৳${p.cod_amount}` : ''}` : ''}${off && `. The receiver counted ${off}`}`, about(p), ...onTrip({ id: p.trip_id, bus_id: p.bus_id, bus_name: p.bus_name }));
  await Promise.all([written, moved(p.org_id, p.trip_id)]);
  return null;
}
// The office can finish one by hand, for a driver whose phone is off.
transportApi.post('/admin/parcels/:id/deliver', need('trips'), async (req, res) => {
  const b = parse(handOver, req.body, res);
  if (b) await withParcel(req, res, async (p) => {
    if (!['on_trip', 'failed'].includes(p.status)) return no(409, 'It is not on a trip');
    const got = b.items && counted(await goodsIn(p.id), b.items, 'received');
    return got === null ? EVERY_ITEM : deliver(req.user, p, b, false, got);
  });
});

// A trip ends by itself on arrival, and parcels are handed over after that: so the driver of the trip may still do it then.
// What was delivered today stays in the list, so that the driver knows how much cash they hold.
const SHIFT_MS = 12 * 3_600_000;
const listMine = async (req, res) => {
  const rows = await all(`${JOINED} WHERE d.driver_id = ? AND p.org_id = ? AND (p.status IN ('on_trip','failed') OR d.ended_at IS NULL OR p.done_at > ?) ORDER BY p.id`, req.user.id, req.user.orgId, Date.now() - SHIFT_MS);
  res.json(await shown(rows, (p, items) => ({ ...forDriver(p, items), now: p.trip_ended == null })));
};
const myParcel = (req) => get(`${JOINED} WHERE p.id = ? AND p.org_id = ? AND d.driver_id = ?`, idOf(req.params.id), req.user.orgId, req.user.id);
const withMine = (req, res, work) => inTurn(`parcel${idOf(req.params.id)}`, async () => {
  const p = await myParcel(req);
  if (!p) return noParcel;
  return p.status === 'on_trip' || p.status === 'failed' ? work(p) : no(409, 'It has already been delivered');
}).then((r) => answer(res, r));
const handOverMine = async (req, res) => {
  const b = parse(handOver, req.body, res);
  if (b) await withMine(req, res, async (p) => {
    const goods = await goodsIn(p.id), got = b.items ? counted(goods, b.items, 'received') : undefined;
    if (goods.length && p.loaded_at == null) return no(409, 'Count the goods before you hand them over', 'count');
    if (goods.length && !b.items) return no(409, 'Count the goods together with the receiver', 'count');
    if (got === null) return EVERY_ITEM;
    if (p.secure) {
      if (p.cod_amount > 0 && !b.cash_taken) return no(409, `Take ৳${p.cod_amount} first`); // before the code: this is no wrong try
      if (p.code_tries >= MAX_TRIES) return no(409, 'Too many wrong codes. Call the office.', 'locked');
      if (b.code !== p.code) {
        await run('UPDATE parcels SET code_tries = code_tries + 1 WHERE id = ?', p.id);
        return no(409, 'Wrong code. Ask the receiver again.', 'wrong_code');
      }
    }
    return deliver(req.user, p, b, !!p.secure, got);
  });
};
const couldNot = async (req, res) => {
  const b = parse(z.object({ reason: text(200) }), req.body, res);
  if (b) await withMine(req, res, async (p) => {
    await run("UPDATE parcels SET status = 'failed', note = ? WHERE id = ?", b.reason, p.id);
    await note(req.user, p.branch_id, `Could not deliver parcel ${label(p)}: ${b.reason}`, about(p), ...onTrip({ id: p.trip_id, bus_id: p.bus_id, bus_name: p.bus_name }));
    return moved(p.org_id, p.trip_id);
  });
};
/** The driver counts what gets on. Until it is handed over they can count again. */
const countMine = async (req, res) => {
  const b = parse(z.object({ items: countField.min(1), note: z.string().trim().max(200).default('') }), req.body, res);
  if (b) await withMine(req, res, async (p) => {
    const goods = counted(await goodsIn(p.id), b.items, 'loaded');
    if (!goods) return EVERY_ITEM;
    const off = offIn(goods, 'loaded');
    await writeCount(goods, 'loaded');
    await run('UPDATE parcels SET loaded_at = ?, load_note = ?, load_file = NULL, differs = ? WHERE id = ?', Date.now(), b.note, off ? 1 : 0, p.id);
    await dropFiles([p.load_file]); // of the count before
    await note(req.user, p.branch_id, `Counted parcel ${label(p)} when loading: ${off || 'all as ordered'}${b.note && ` (${b.note})`}`, about(p), ...onTrip({ id: p.trip_id, bus_id: p.bus_id, bus_name: p.bus_name }));
    return moved(p.org_id, p.trip_id);
  });
};
// A picture of what is missing, broken or too much. Its bytes come alone, after the count: when they do not get through, the count is safe.
const PICTURE_OF = { load: ['load_file', (p) => p.loaded_at != null && p.status !== 'delivered'], handover: ['got_file', (p) => p.status === 'delivered' && Date.now() - p.done_at < SHIFT_MS] };
const photoOfMine = [async (req, res, next) => {
  const p = await myParcel(req), step = Object.hasOwn(PICTURE_OF, req.params.step) && PICTURE_OF[req.params.step];
  if (!p || !step) return answer(res, noParcel);
  if (!step[1](p)) return answer(res, no(409, 'Count the goods first', 'count'));
  Object.assign(req, { parcel: p, column: step[0] });
  next();
}, rawPicture, async (req, res) => {
  const { parcel: p, column } = req, f = await addFile(req.user, 'goods', { bytes: req.body, title: label(p).slice(0, 80) });
  if (f.error) return answer(res, f);
  await run(`UPDATE parcels SET ${column} = ? WHERE id = ?`, f.id, p.id);
  await dropFiles([p[column]]);
  await moved(p.org_id);
  answer(res, { status: 201, data: { ok: true } });
}];
/** A picture of the goods. `find`: the parcel, if this person may see it. */
const showPicture = (find) => async (req, res) => {
  const p = await find(req), f = p && (await pictureIn(p, idOf(req.params.file)));
  await sendFile(res, f, 'private, max-age=86400, immutable', () => answer(res, no(404, 'There is no picture'))); // a new picture has a new id
};
const pictures = rateLimit({ windowMs: 15 * 60_000, limit: 200, keyGenerator: (r) => String(r.user.id), message: { error: 'Too many pictures at once. Try again in a few minutes.' } });
transportApi.get('/admin/parcels/:id/pictures/:file', need('trips'), showPicture(ownParcel));
transportApi.post('/admin/parcels/:id/items/:item/photo', need('trips'), pictures, async (req, res, next) => {
  const p = await ownParcel(req);
  req.line = p && p.status !== 'delivered' && (await get('SELECT id, name, file_id, org_id FROM parcel_items WHERE id = ? AND parcel_id = ?', idOf(req.params.item), p.id));
  if (req.line) next(); else answer(res, no(404, 'It is not on the list'));
}, rawPicture, async (req, res) => {
  const { line } = req, f = await addFile(req.user, 'goods', { bytes: req.body, title: line.name });
  if (f.error) return answer(res, f);
  await run('UPDATE parcel_items SET file_id = ? WHERE id = ?', f.id, line.id);
  await dropFiles([line.file_id]);
  await moved(line.org_id);
  answer(res, { status: 201, data: { id: f.id } });
});
transportApi.get('/driver/parcels', driver, listMine);
transportApi.post('/driver/parcels/:id/count', driver, countMine);
transportApi.post('/driver/parcels/:id/photo/:step', driver, pictures, photoOfMine);
transportApi.get('/driver/parcels/:id/pictures/:file', driver, showPicture(myParcel));
transportApi.post('/driver/parcels/:id/deliver', driver, handOverMine);
transportApi.post('/driver/parcels/:id/failed', driver, couldNot);
/** The same for the driver with a link (instant.js). They need `req.user`. */
export const driverParcels = { list: listMine, count: countMine, photo: photoOfMine, picture: showPicture(myParcel), handOver: handOverMine, giveBack: couldNot };
transportApi.get('/admin/parcels/:id/proof/:kind', need('trips'), async (req, res) => {
  const name = (await ownParcel(req))?.[proofColumn(req)];
  await sendFile(res, name && { name }, 'private, max-age=300', () => answer(res, no(404, 'There is no picture')));
});
