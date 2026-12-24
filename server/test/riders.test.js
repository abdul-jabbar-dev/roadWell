import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as riders from '../src/riders.js';
import { setWaiting, waitingOf } from '../src/waiting.js';

// 0.0001 degree of latitude is about 11 m.
const at = (metres) => ({ lat: 23.9 + metres / 111_320, lng: 90.3 });
const bus = (over = {}) => ({ busId: 1, name: 'Bus 1', online: true, trip: { id: 5 }, ...at(0), ...over });
const rider = { id: 7, name: 'Rahim', email: 'rahim@example.com', profile: { memberId: '2630cse50466', priority: false } };
const T0 = 1_000_000;

beforeEach(() => riders._reset());

test('a rider far from every bus is only waiting', () => {
  const r = riders.update(rider, at(500), [bus()], T0);
  assert.equal(r.state, 'waiting');
  assert.equal(riders.summary().waiting.count, 1);
});

/** Every 5 s from `from` to `to`: `me` and `it` say where the rider and the bus are, in metres along the road. Returns the last answer. */
const go = (from, to, me, it = () => 0, over = {}, fix = {}) => { let r; for (let s = from; s <= to; s += 5) r = riders.update(rider, { ...at(me(s)), accuracy: 8, ...fix }, [bus({ ...at(it(s)), ...over })], T0 + s * 1000); return r; };
const still = (m) => () => m;

test('driving together counts as on the bus after 30 seconds, and it is sure', () => {
  assert.equal(go(0, 25, (s) => 10 + s * 8, (s) => s * 8).state, 'waiting', 'not yet 30 s');
  const r = go(30, 30, (s) => 10 + s * 8, (s) => s * 8);
  assert.deepEqual([r.state, r.busId, r.tripId, r.sure], ['onboard', 1, 5, true]);
  const s = riders.summary(); assert.equal(s.waiting.count, 0); assert.equal(s.onboard[1].count, 1);
});
test('standing beside a bus that stands counts after a minute; when it leaves without them it is taken back and they wait again', () => {
  setWaiting(7, { orgId: 1, stopId: 42 });
  assert.equal(go(0, 55, still(12)).state, 'waiting', 'not yet a minute');
  const r = go(60, 60, still(12)); assert.deepEqual([r.state, r.sure], ['onboard', false]); assert.equal(waitingOf(7).stopId, null);
  assert.equal(go(65, 75, still(12), (s) => (s - 60) * 8).state, 'onboard', 'one reading away is not enough');
  assert.equal(go(80, 85, still(12), (s) => (s - 60) * 8).state, 'waiting');
  assert.equal(riders.summary().waiting.count, 1); assert.equal(waitingOf(7).stopId, 42); setWaiting(7, null);
});
test('standing beside it first and then driving along makes it sure', () => {
  go(0, 60, still(12)); assert.equal(go(65, 90, (s) => 12 + (s - 60) * 8, (s) => (s - 60) * 8).sure, true);
});
test('a bus that pulls out slowly without them never makes it sure', () => {
  for (const [speed, late] of [[4, 0], [6, 3], [8, 3], [12, 3]]) {
    riders._reset(); go(0, 60, still(12));
    for (let s = 65; s <= 130; s += 5) assert.equal(riders.update(rider, { ...at(12), accuracy: 8 }, [bus({ ...at((s - 60) * speed), speed, ts: T0 + (s - late) * 1000 })], T0 + s * 1000).sure, false, `${speed} m/s after ${s} s`);
  }
});
test('a bus that drives past, one that stops for half a minute, or one across the road is not boarded', () => {
  assert.equal(go(0, 120, still(0), (s) => -300 + s * 5).state, 'waiting', 'slowly past');
  riders._reset(); assert.equal(go(0, 40, still(10)).state, 'waiting'); assert.equal(go(45, 120, still(10), (s) => (s - 40) * 8).state, 'waiting', 'it stopped and left');
  riders._reset(); assert.equal(go(0, 300, still(60)).state, 'waiting', 'too far for a bus');
});
test('one jump of the place changes nothing; two begin again; a rough one does not count', () => {
  const jump = (at_) => (s) => (at_.includes(s) ? 400 : 10) + s * 8;
  assert.equal(go(0, 30, jump([15]), (s) => s * 8).state, 'onboard');
  riders._reset(); assert.equal(go(0, 35, jump([15, 20]), (s) => s * 8).state, 'waiting');
  riders._reset(); assert.equal(go(0, 300, still(5), still(0), {}, { accuracy: 200 }).state, 'waiting');
});
test('a pause between the places begins again, and few places are not enough', () => {
  go(0, 5, still(5)); assert.equal(go(65, 65, still(5)).state, 'waiting'); assert.equal(go(70, 120, still(5)).state, 'waiting'); assert.equal(go(125, 125, still(5)).state, 'onboard');
});
test('the place of a fast bus is some seconds old: still together', () => {
  assert.equal(go(0, 40, (s) => s * 16, (s) => s * 16 - 64).state, 'waiting', 'when the place is new, 64 m is another car behind it');
  riders._reset(); let r; for (let s = 0; s <= 30; s += 5) r = riders.update(rider, { ...at(s * 16), accuracy: 8 }, [bus({ ...at(s * 16 - 64), speed: 16, ts: T0 + s * 1000 - 4000 })], T0 + s * 1000);
  assert.equal(r.state, 'onboard');
});
test('two buses side by side: nothing until one is clearly closer', () => {
  const two = (s, a, b) => riders.update(rider, { ...at(10), accuracy: 8 }, [bus({ ...at(a) }), bus({ busId: 2, trip: { id: 6 }, ...at(b) })], T0 + s * 1000);
  let r; for (let s = 0; s <= 90; s += 5) r = two(s, 0, 21); assert.equal(r.state, 'waiting');
  for (let s = 95; s <= 105; s += 5) r = two(s, 0, 21 + (s - 90) * 20); assert.equal(r.busId, 1, 'the other one has left');
});
test('a bus that is not running a trip cannot be boarded', () => {
  assert.equal(go(0, 90, still(5), still(0), { trip: null }).state, 'waiting'); assert.equal(go(95, 180, still(5), still(0), { online: false }).state, 'waiting');
});
test('by hand: at once, also without a location, but not from far away and not on a bus without a trip', () => {
  assert.equal(riders.boardByHand(rider, 1, { ...at(5_000), accuracy: 8 }, [bus()], T0), null); assert.equal(riders.boardByHand(rider, 1, null, [bus({ trip: null })], T0), null); assert.equal(riders.boardByHand(rider, 9, null, [bus()], T0), null);
  assert.equal(riders.mine(7), null, 'nothing is kept of a refusal');
  const r = riders.boardByHand(rider, 1, null, [bus()], T0); assert.deepEqual([r.state, r.sure, r.busName], ['onboard', true, 'Bus 1']);
  assert.equal(riders.prune([bus({ online: false })], T0 + 30 * 60_000), false, 'a phone in the pocket and a bus without signal are still on the way');
  assert.equal(riders.prune([bus({ trip: { id: 6 } })], T0 + 31 * 60_000), true, 'the trip is over');
});
const ride = () => riders.boardByHand(rider, 1, null, [bus()], T0);
test('staying with the bus keeps the rider on it; far away for 30 seconds gets them off; no signal says nothing', () => {
  ride();
  assert.equal(go(10, 35, still(5), still(2_000)).state, 'onboard', 'brief gap is ignored'); assert.equal(go(40, 40, still(5), still(2_000)).state, 'waiting');
  ride(); assert.equal(go(10, 90, still(5), still(2_000), { online: false }).state, 'onboard');
  ride(); assert.equal(go(10, 90, still(900), still(0), { ts: T0 - 5_000 }).state, 'onboard', 'the bus was last heard of long ago');
});
test('when the trip ends the rider is no longer on the bus', () => {
  ride(); assert.equal(riders.prune([bus({ trip: null })], T0 + 11_000), true); assert.equal(riders.summary().onboard[1], undefined);
  ride(); assert.equal(go(10, 10, still(5), still(0), { trip: { id: 6 } }).state, 'waiting');
});

test('a quiet phone is dropped after 3 minutes', () => {
  riders.update(rider, at(500), [bus()], T0);
  assert.equal(riders.prune([bus()], T0 + 60_000), false);
  assert.equal(riders.prune([bus()], T0 + 181_000), true);
  assert.equal(riders.summary().waiting.count, 0);
});

test('public list shows name and ID, priority first, and no e-mail or position', () => {
  riders.update({ ...rider, id: 1, name: 'A Rider' }, at(500), [bus()], T0);
  riders.update({ id: 2, name: 'B Priority', email: 'f@example.com', profile: { memberId: 'FAC-001', priority: true } }, at(600), [bus()], T0 + 1);
  const pub = riders.summary().waiting.people;
  assert.deepEqual(pub.map((p) => p.name), ['B Priority', 'A Rider']);
  assert.equal(pub[1].memberId, '2630CSE50466', 'IDs are tidied to capitals');
  assert.equal(JSON.stringify(riders.summary()).includes('example.com'), false);
  assert.equal(riders.detail()[0].email, 'f@example.com', 'the driver detail has it');
});

test('a bad rider ID is not shown', () => {
  riders.update({ ...rider, profile: { memberId: '<script>' } }, at(500), [bus()], T0);
  assert.equal(riders.summary().waiting.people[0].memberId, null);
});

test('stopping removes the rider', () => {
  riders.update(rider, at(500), [bus()], T0);
  riders.remove(7);
  assert.equal(riders.summary().waiting.count, 0);
});

test('watching without waiting: invisible until on a bus, then shown on it', () => {
  const quiet = { id: 9, name: 'Quiet', wants: false };
  riders.update(quiet, at(20), [bus()], T0);
  assert.equal(riders.summary().waiting.count, 0, 'not listed as waiting');
  assert.equal(riders.detail().length, 0, 'the driver does not see them either');
  for (let s = 5; s <= 60; s += 5) riders.update(quiet, at(20), [bus()], T0 + s * 1000);
  assert.equal(riders.summary().onboard[1].count, 1, 'but on the bus they count');
});

test('getting off does not make them wait again', () => {
  go(0, 0, still(20)); assert.equal(riders.summary().waiting.count, 1);
  ride(); assert.equal(riders.summary().waiting.count, 0); assert.equal(riders.summary().onboard[1].count, 1);
  go(20, 51, still(500));
  assert.equal(riders.summary().waiting.count, 0, 'arrived people are not in the waiting list'); assert.equal(riders.summary().onboard[1], undefined);
});

test('"I am not on this bus" takes them off, and that bus does not count them again for 5 minutes', () => {
  ride(); assert.equal(riders.missed(rider.id, T0), true); assert.equal(riders.summary().onboard[1], undefined);
  assert.equal(go(5, 295, still(20)).state, 'waiting', 'still not counted on that bus');
  assert.equal(go(300, 365, still(20)).state, 'onboard', 'later it may count again');
});

// ---------- the driver's list of seats ----------
/** A seat list that only writes down what it is told. */
const list = () => { const said = []; return { said, tick: async (trip) => { said.push(`on ${trip}`); return 77; }, untick: async (trip, _user, mark) => { said.push(`off ${trip} ${mark}`); }, left: async (trip) => { said.push(`left ${trip}`); } }; };
const tell = (seats, s) => riders.tellSeats(7, seats, T0 + s * 1000);
test('a seat is ticked when they drive along, once, and not while they only stand beside the bus', async () => {
  const seats = list();
  go(0, 60, still(12)); await tell(seats, 60); assert.deepEqual(seats.said, [], 'on board, but not sure');
  go(65, 90, (s) => 12 + (s - 60) * 8, (s) => (s - 60) * 8); await tell(seats, 90); await tell(seats, 95); assert.deepEqual(seats.said, ['on 5']);
  assert.equal(riders.provenOn(7, 5), true); assert.equal(riders.provenOn(7, 6), false);
  go(500, 540, still(5_000), still(240)); await tell(seats, 540); assert.deepEqual(seats.said, ['on 5', 'left 5'], 'got off on the way: they did ride, and the seat is free');
  assert.equal(riders.boardByHand(rider, 1, { ...at(0), accuracy: 8 }, [bus()], T0 + 600_000).state, 'onboard'); await tell(seats, 600); assert.deepEqual(seats.said, ['on 5', 'left 5'], 'what the driver has changed since then stays');
});
test('by hand a seat is ticked at once, also without a place: the driver must not look for somebody who is on board', async () => {
  const seats = list(), by = (fix) => riders.boardByHand(rider, 1, fix, [bus()], T0);
  by(null); await tell(seats, 0); by({ ...at(300), accuracy: 8 }); await tell(seats, 0); assert.deepEqual(seats.said, ['on 5']);
});
test('"got off" gives the seat back at once, "wrong bus" opens the booking again however late it is said', async () => {
  const seats = list(), on = (s) => riders.boardByHand(rider, 1, null, [bus()], T0 + s * 1000);
  on(0); await tell(seats, 0); riders.missed(7, T0 + 10_000, 'off'); await tell(seats, 10); assert.deepEqual(seats.said, ['on 5', 'left 5']);
  riders._reset(); on(0); await tell(seats, 0); riders.missed(7, T0 + 900_000, 'wrong'); await tell(seats, 900); assert.deepEqual(seats.said.slice(2), ['on 5', 'off 5 77']);
});
test('who is on a bus is written down, comes back after a restart, and only the end of the trip or they themselves take them off', () => {
  const kept = new Map();
  riders.onRide((x) => (x.gone ? kept.delete(x.userId) : kept.set(x.userId, x)));
  go(0, 60, still(12)); assert.equal(JSON.parse(kept.get(7).state).sure, false);
  go(65, 90, (s) => 12 + (s - 60) * 8, (s) => (s - 60) * 8); const { orgId, tripId, busId, since, state } = kept.get(7); assert.equal(JSON.parse(state).sure, true);
  riders._reset();
  const hour = T0 + 4 * 3_600_000;
  riders.bringBack([{ user_id: 7, org_id: orgId, trip_id: tripId, bus_id: busId, since, state, name: 'Rahim', member_id: '2630CSE50466' }], hour - 3_700_000);
  riders.remove(7); assert.equal(riders.mine(7).state, 'onboard', 'an app that starts again does not put them off');
  riders.prune([bus()], hour); assert.equal(riders.mine(7).state, 'onboard', 'quiet for an hour: the phone is in a pocket');
  assert.deepEqual(riders.ridersOn(5, hour), [], 'but a seat is not kept for them that long'); assert.deepEqual(riders.ridersOn(5, hour - 3_600_000), [7]);
  assert.equal(riders.update(rider, { ...at(5), accuracy: 8 }, [bus()], hour).state, 'onboard');
  riders.prune([bus({ trip: { id: 6 } })], hour); assert.equal(riders.mine(7), null); assert.equal(kept.size, 0);
  riders.onRide(() => {});
});
test('the driver ticks a seat: that person is on board; the driver takes it back: they are not', () => {
  const who = { id: 7, orgId: 1, name: 'Rahim', memberId: '2630CSE50466' };
  setWaiting(7, { orgId: 1, stopId: 42 });
  riders.seated(who, { busId: 1, trip: { id: 5 } }, 77, T0); assert.deepEqual([riders.mine(7).state, waitingOf(7).stopId], ['onboard', null]);
  assert.equal(go(1, 1, still(10)).state, 'onboard');
  riders.unseated(7, 5, T0 + 2000); assert.equal(riders.mine(7).state, 'waiting');
  assert.equal(go(5, 200, still(10)).state, 'waiting', 'and the phone does not say otherwise at once');
});
test('off the bus soon after the tick, it is taken back; and ticked again when they do get on', async () => {
  const seats = list(), on = (s) => riders.boardByHand(rider, 1, { ...at(5), accuracy: 8 }, [bus()], T0 + s * 1000);
  on(0); await tell(seats, 0); go(10, 45, still(5), still(2_000)); await tell(seats, 45); assert.deepEqual(seats.said, ['on 5', 'off 5 77'], 'the bus left without them');
  on(50); await tell(seats, 50); riders.missed(7, T0 + 60_000); await tell(seats, 60); assert.deepEqual(seats.said.slice(2), ['on 5', 'off 5 77'], '"I am not on this bus"');
  on(70); await tell(seats, 70); riders.missed(7, T0 + 400_000); await tell(seats, 400); assert.deepEqual(seats.said.slice(4), ['on 5', 'left 5'], 'minutes later they got off');
});
test('a list that cannot be reached is told again with the next place', async () => {
  const seats = list(), broken = { tick: async () => { throw new Error('away'); }, untick: async () => { throw new Error('away'); } };
  ride(); go(5, 5, still(10)); await assert.rejects(tell(broken, 5)); await tell(seats, 10); assert.deepEqual(seats.said, ['on 5']);
  riders.missed(7, T0 + 20_000); await assert.rejects(tell(broken, 20)); await tell(seats, 25); assert.deepEqual(seats.said, ['on 5', 'off 5 77']);
});
