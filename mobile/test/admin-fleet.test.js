// The sums of the vehicle and people pages of the admin app (src/admin/pages/fleet.sums.js), without a phone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DAY, endOfDay, lastDayOf, shiftDay, endState, thirtyMore, lastMonths, numberFault, phoneFault, busBody, seatsOutAfter, typeBody, vendorBody,
  spendBody, timeOn, fuelLook, perTrip, margin, kindsOf, csv, endCounts, splitPeople, countRole, personFits, driverBody, notNamed, busesHere, serviceSoon, factsOf,
} from '../src/admin/pages/fleet.sums.js';

test('a last day is kept as the next midnight, and read back as that day', () => {
  const until = endOfDay('2026-12-31');
  assert.equal(until, new Date(2027, 0, 1).getTime());
  assert.equal(lastDayOf(until), '2026-12-31');
  assert.equal(lastDayOf(null), '');
  assert.equal(endOfDay('২০২৬-১২-৩১'), until, 'Bangla digits');
  assert.equal(shiftDay('2026-12-31', 1), '2027-01-01');
});

test('how near an end is', () => {
  const now = new Date(2026, 5, 1, 12).getTime();
  assert.deepEqual(endState(now - 1, now), ['bad', 'ended', 0]);
  assert.deepEqual(endState(now + 3 * 3600_000, now), ['bad', 'last', 0]);
  assert.deepEqual(endState(now + 5 * DAY, now), ['bad', 'left', 5]);
  assert.deepEqual(endState(now + 20 * DAY, now), ['warn', 'left', 20]);
  assert.deepEqual(endState(now + 40 * DAY, now), ['ok', 'left', 40]);
  assert.equal(lastDayOf(thirtyMore(now - 10 * DAY, now)), shiftDay(lastDayOf(now + DAY), 30), 'from today when it ended');
  assert.equal(lastDayOf(thirtyMore(endOfDay('2026-07-10'), now)), '2026-08-09');
});

test('the last twelve months, this one first', () => {
  const m = lastMonths(new Date(2026, 0, 15).getTime());
  assert.equal(m.length, 12);
  assert.deepEqual(m.slice(0, 3), ['2026-01', '2025-12', '2025-11']);
});

test('typed numbers and phones are checked', () => {
  assert.equal(numberFault(''), '');
  assert.equal(numberFault('', { need: true }), 'required');
  assert.equal(numberFault('abc'), 'badNumber');
  assert.equal(numberFault('2.5', { whole: true }), 'flWhole');
  assert.equal(numberFault('0', { min: 0.1 }), 'flRange');
  assert.equal(numberFault('৪৫', { min: 1, max: 100, whole: true }), '');
  assert.equal(phoneFault(''), '');
  assert.equal(phoneFault('', true), 'required');
  assert.equal(phoneFault('017-1100 0000'), '');
  assert.equal(phoneFault('call me'), 'badPhone');
});

test('a new vehicle: needs a name and a plate, sends only what the server takes', () => {
  assert.deepEqual(busBody({ name: ' ', plate: 'DHA' }, 1), { fault: 'required' });
  assert.deepEqual(busBody({ name: 'Bus', plate: 'D' }, 1), { fault: 'flPlateShort' });
  assert.deepEqual(busBody({ name: ' Bus 3 ', plate: ' DHA-3 ', icon: 'mini', audience: 'priority', type_id: 4 }, 2).body, { name: 'Bus 3', plate: 'DHA-3', icon: 'mini', audience: 'priority', branch_id: 2, type_id: 4, default_route_id: null, default_driver_id: null });
});

test('seats out of use after one is pressed: spare seats of a short trip are not out for good', () => {
  const seats = [{ seat: '1A', state: 'free' }, { seat: '1B', state: 'out' }, { seat: '1C', state: 'out', spare: true }, { seat: '1D', state: 'boarded' }];
  assert.deepEqual(seatsOutAfter(seats, '1A', true), ['1A', '1B']);
  assert.deepEqual(seatsOutAfter(seats, '1B', false), []);
});

test('a type sends only what its category carries', () => {
  assert.deepEqual(typeBody({ name: 'Van', category: 'parcel', seats: '', load: '3000', needs: ['seats', 'cod'] }).body, { name: 'Van', category: 'parcel', seats: null, load_kg: 3000, needs: ['cod'], status: 'active' });
  assert.deepEqual(typeBody({ name: 'Van', category: 'parcel', load: '3000', needs: ['cod'] }, false).body.needs, [], 'no cash on delivery without costs');
  assert.equal(typeBody({ name: 'Bus', category: 'passenger', seats: '' }).fault, 'required');
  assert.equal(typeBody({ name: 'B', category: 'passenger', seats: '4' }).fault, 'flNameShort');
  assert.equal(typeBody({ name: 'Bus', category: 'mixed', seats: '300', load: '10' }).fault, 'flRange');
  assert.deepEqual(typeBody({ name: 'Mixed', category: 'mixed', seats: '40', load: '500', needs: ['seats'], status: 'draft' }).body, { name: 'Mixed', category: 'mixed', seats: 40, load_kg: 500, needs: ['seats'], status: 'draft' });
});

test('a vendor: whole numbers, a target of 1 to 100', () => {
  assert.deepEqual(vendorBody({ name: 'Rahman', phone: '', target: '95', penalty: '', rate: '3000' }).body, { name: 'Rahman', phone: '', target: 95, penalty: 0, rate: 3000 });
  assert.equal(vendorBody({ name: 'Rahman', target: '120' }).fault, 'flRange');
  assert.equal(vendorBody({ name: 'Rahman', target: '95', rate: '10.5' }).fault, 'flWhole');
  assert.equal(vendorBody({ name: 'Rahman', target: '95', phone: 'x' }).fault, 'badPhone');
});

test('fuel and costs: the day, the amount and the vehicle', () => {
  const now = new Date(2026, 5, 10, 15).getTime();
  assert.equal(timeOn('2026-06-10', now), undefined, 'today: the server takes now');
  assert.equal(timeOn('2026-06-09', now), new Date(2026, 5, 9, 12).getTime());
  assert.deepEqual(spendBody({ bus: 5, litres: '40', amount: '4300', odometer: '', on: '2026-06-10' }, { fuel: true, now }), { path: '/admin/fuel', body: { bus_id: 5, at: undefined, litres: 40, cost: 4300, odometer: null } });
  assert.deepEqual(spendBody({ bus: 5, amount: '200', kind: 'toll', note: ' bridge ', on: '2026-06-09' }, { now }), { path: '/admin/costs', body: { bus_id: 5, at: new Date(2026, 5, 9, 12).getTime(), kind: 'toll', amount: 200, note: 'bridge' } });
  assert.deepEqual(spendBody({ amount: '200', kind: 'toll' }, { trip: { id: 7, busId: 5 }, now }).body, { bus_id: 5, trip_id: 7, kind: 'toll', amount: 200, note: '' });
  assert.equal(spendBody({ bus: 5, amount: '0', kind: 'toll' }, { now }).fault, 'flRange');
  assert.equal(spendBody({ bus: null, amount: '5' }, { now }).fault, 'flPickBus');
  assert.equal(spendBody({ bus: 5, amount: '5', kind: 'toll', on: '2026-06-12' }, { now }).fault, 'flFuture');
});

test('the fuel check and the trip cost', () => {
  const look = fuelLook([{ id: 1, check: 'watch', over: 0.08 }, { id: 2, check: 'review', over: 0.3 }, { id: 3, check: 'unset' }, { id: 4, check: 'ok', over: 0 }]);
  assert.deepEqual(look.flagged.map((b) => b.id), [2, 1]);
  assert.deepEqual(look.unset.map((b) => b.id), [3]);
  assert.equal(perTrip({ cost: 1000, trips: 3 }), 333);
  assert.equal(margin({ cost: 1000, trips: 2, bill: 600 }), (600 - 500) / 600);
  assert.equal(margin({ cost: 1000, trips: 2, bill: null }), null);
  assert.deepEqual(kindsOf({ total: 400, kinds: { toll: 100, fuel: 300 } }), [{ kind: 'fuel', amount: 300, part: 75 }, { kind: 'toll', amount: 100, part: 25 }]);
  assert.equal(csv([['a', 'b,c'], [1, 'say "hi"']]), 'a,"b,c"\n1,"say ""hi"""');
});

test('papers that end are counted', () => {
  const now = 1000 * DAY;
  assert.deepEqual(endCounts([{ until: now - 1 }, { until: now + DAY }, { until: now + 30 * DAY }], now), { ended: 1, week: 1, later: 1 });
});

test('vehicles of the place: no guests, the newest live view', () => {
  const live = new Map([[1, { busId: 1, name: 'Bus 1 live', branchId: 1 }]]);
  const list = [{ busId: 1, name: 'Bus 1', branchId: 1 }, { busId: 2, name: 'Bus 2', branchId: 2 }, { busId: 3, guest: true, branchId: 1 }];
  assert.deepEqual(busesHere(list, live, (b) => b === 1).map((b) => b.name), ['Bus 1 live']);
  const facts = factsOf([{ id: 1, serviceDue: 5 * DAY }, { id: 2, serviceDue: 50 * DAY }]);
  assert.deepEqual(serviceSoon(list, facts, 0).map((b) => b.busId), [1]);
});

test('people: who waits, who is counted, a new driver', () => {
  const users = [{ id: 1, role: 'rider', status: 'pending' }, { id: 2, role: 'driver', status: 'active', name: 'Karim', phone: '0171' }, { id: 3, role: 'admin', status: 'active' }, { id: 4, role: 'rider', status: 'active', memberId: 'S-4' }];
  const { waiting, members } = splitPeople(users);
  assert.deepEqual(waiting.map((u) => u.id), [1]);
  assert.deepEqual(members.map((u) => u.id), [2, 4]);
  assert.equal(countRole(members, 'rider'), 1);
  assert.ok(personFits('s-4', users[3]) && personFits('0171', users[1]) && !personFits('zzz', users[1]));
  const now = new Date(2026, 5, 10).getTime();
  const f = { name: 'Jamal', phone: '01555000000', email: 'J@X.test ', password: 'secret12' };
  assert.deepEqual(driverBody(f, 1, now).body, { name: 'Jamal', email: 'j@x.test', phone: '01555000000', password: 'secret12', role: 'driver', branch_id: 1, driver_type: 'permanent' });
  assert.equal(driverBody({ ...f, password: 'short' }, 1, now).fault, 'flPasswordShort');
  assert.equal(driverBody({ ...f, email: 'nope' }, 1, now).fault, 'flBadEmail');
  assert.equal(driverBody({ ...f, kind: 'temporary' }, 1, now).fault, 'flUntilNeeded');
  assert.equal(driverBody({ ...f, kind: 'temporary', until: '2026-06-01' }, 1, now).fault, 'flUntilPast');
  assert.deepEqual(driverBody({ ...f, kind: 'contract', vendor: 2, until: '2026-07-01' }, null, now).body, { ...driverBody(f, null, now).body, driver_type: 'contract', vendor_id: 2, access_until: endOfDay('2026-07-01') });
});

test('what a rider sees: only what has no rule of theirs can be added', () => {
  assert.deepEqual(notNamed([{ kind: 'route', id: 1 }], 'route', [{ id: 1 }, { id: 2 }]), [{ id: 2 }]);
  assert.deepEqual(notNamed([{ kind: 'bus', id: 1 }], 'route', [{ id: 1 }]), [{ id: 1 }]);
});
