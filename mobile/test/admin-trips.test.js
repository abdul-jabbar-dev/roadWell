// The sums of the trip pages of the admin app (src/admin/pages/trips.sums.js), without a phone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { badTimeAt, billText, checkBody, dayFigures, endOf, fromInput, historyCsv, judged, lateAt, movable, passesAt, smsOf, startBody, stopNames, suits, timesOf, toInput, tripState, whatsappOf } from '../src/admin/pages/trips.sums.js';

const at = (h, m) => new Date(2026, 11, 24, h, m).getTime();

test('a typed time is on the day nearest to the time it is near', () => {
  assert.equal(fromInput('07:30', at(7, 0)), at(7, 30));
  assert.equal(fromInput('০৭:৩০', at(7, 0)), at(7, 30), 'Bangla digits');
  assert.equal(fromInput('00:10', at(23, 50)), new Date(2026, 11, 25, 0, 10).getTime(), 'after midnight is tomorrow');
  assert.equal(fromInput('23:50', new Date(2026, 11, 25, 0, 10).getTime()), at(23, 50), 'before midnight is yesterday');
  assert.equal(fromInput('25:00', at(7, 0)), null);
  assert.equal(fromInput('soon', at(7, 0)), null);
  assert.equal(toInput(at(7, 5)), '07:05');
});

test('the times of the stops follow the one typed before them', () => {
  const stops = [{ id: 1, offset: 0 }, { id: 2, offset: 600 }, { id: 3, offset: 1500 }];
  assert.deepEqual(timesOf(stops, {}, at(8, 0)), [at(8, 0), at(8, 10), at(8, 25)]);
  assert.deepEqual(timesOf(stops, { 2: '09:00' }, at(8, 0)), [at(8, 0), at(9, 0), at(9, 15)]);
  assert.deepEqual(timesOf(stops, { 1: 'x' }, at(8, 0)), [at(8, 0), at(8, 10), at(8, 25)], 'a wrong time counts as not typed');
  assert.equal(badTimeAt(stops, { 3: '9.75' }), 2);
  assert.equal(lateAt([at(8, 0), at(7, 0)]), 1);
  assert.equal(lateAt([at(8, 0), at(8, 0), at(9, 0)]), -1);
});

test('which vehicle may make which kind of trip', () => {
  assert.ok(suits('charter', null));
  assert.ok(suits('passenger', null));
  assert.ok(!suits('parcel', null));
  assert.ok(suits('parcel', { category: 'mixed' }));
  assert.ok(!suits('passenger', { category: 'parcel' }));
});

test('the state of a running trip, in the order of the web', () => {
  const now = 1_000_000;
  assert.deepEqual(tripState({ status: 'broken', paused: true }), ['trStopped', 'done']);
  assert.deepEqual(tripState({ paused: true, waiting: true }), ['trPaused', 'warn']);
  assert.deepEqual(tripState({ waiting: true }), ['trWaitDriver', 'warn']);
  assert.deepEqual(tripState({ link: { kind: 'net' }, lostAt: now - 180_000, online: true }, now), ['trNoNet', 'bad', 3]);
  assert.deepEqual(tripState({ link: { kind: 'gps' }, online: true }, now), ['trNoGps', 'bad', 0]);
  assert.deepEqual(tripState({ online: false }), ['trNoSignal', 'bad']);
  assert.deepEqual(tripState({ online: true, offRoute: true }), ['trOffRoute', 'warn']);
  assert.deepEqual(tripState({ online: true, delaySec: 600 }), ['late', 'warn']);
  assert.deepEqual(tripState({ online: true, delaySec: 60 }), ['trOnWay', 'ok']);
});

test('the judgement of the server on a vehicle or a driver', () => {
  const fit = { buses: [{ id: 3, level: 'stop', why: ['Broken'] }, { id: 4, level: 'warn', why: ['Papers end'] }], drivers: [] };
  assert.deepEqual(judged(fit, 'buses', 3), { stop: true, warn: false, why: ['Broken'] });
  assert.deepEqual(judged(fit, 'buses', '4'), { stop: false, warn: true, why: ['Papers end'] });
  assert.deepEqual(judged(null, 'drivers', 1), { stop: false, warn: false, why: [] });
});

test('what goes to the check and to the start of a trip', () => {
  const f = { type: 'passenger', route: '5', direction: 'outgoing', bus: 7, driver: 9, seats: '২০', note: ' x ', audience: 'all' };
  const plan = { custom: false, stops: [{ id: 1, name: 'A', lat: 1, lng: 2, via: [], offset: 0 }, { id: 2, name: 'B', lat: 3, lng: 4, via: [], offset: 600 }] };
  assert.deepEqual(checkBody(f, plan, {}, { seats: 40 }), { route_id: 5, direction: 'outgoing', type: 'passenger', bus_id: 7, driver_id: 9, seats: 20 });
  assert.deepEqual(checkBody({ ...f, route: 'none', bus: null, seats: '' }, null, {}, null), { route_id: null, direction: 'outgoing', type: 'passenger', driver_id: 9 });
  const typed = checkBody(f, plan, { 1: '08:00' }, null, at(7, 0));
  assert.equal(typed.start_at, at(8, 0)); assert.equal(typed.expected_end, at(8, 10));
  const body = startBody(f, plan, {}, { seats: 40 }, [], at(8, 0));
  assert.deepEqual(body, { type: 'passenger', seats: 20, driver_id: 9, route_id: 5, bus_id: 7, direction: 'outgoing', audience: 'all', note: '', stops: [{ id: 1, name: 'A', lat: 1, lng: 2, via: [], at: at(8, 0) }, { id: 2, name: 'B', lat: 3, lng: 4, via: [], at: at(8, 10) }] });
  const own = startBody({ ...f, route: 'none', type: 'charter' }, plan, {}, null, [' Gate ', 'Shop'], at(8, 0));
  assert.equal(own.route_id, null); assert.equal(own.note, 'x'); assert.deepEqual(own.stops.map((s) => s.name), ['Gate', 'Shop']); assert.equal(own.seats, undefined);
});

test('the figures of a day, the stops and the table', () => {
  const trips = [
    { bus_id: 1, started: at(8, 0), ended: at(9, 0), route_name: 'R1', bus_name: 'Bus 1', riders: { carried: 30, gotOff: 1, absent: 2, seats: 40 }, stops: [{ stop_name: 'Gate', ts: at(8, 30), delay_sec: 60 }], spent: { total: 500, toll: 200, fuel: 300 } },
    { bus_id: 2, started: at(10, 0), last_seen: at(10, 40), route_name: 'R2, "east"', bus_name: 'Van', parcels: { delivered: 3, total: 4, kg: 12.5, cash: 900, failed: 1, open: 0, differ: 0 }, stops: [{ stop_name: 'Gate', ts: at(10, 20), delay_sec: null }, { stop_name: 'Mall', ts: at(10, 30) }] },
    { bus_id: 3, started: at(11, 0), went_on: true, stops: [] },
  ];
  assert.deepEqual(dayFigures(trips), { trips: 2, riders: 30, riderTrips: 1, delivered: 3, parcels: 4, kg: 12.5, cash: 900, paid: 500, cases: 0 });
  assert.deepEqual(stopNames(trips), ['Gate', 'Mall']);
  assert.deepEqual(passesAt(trips, 'Gate').map((x) => x.at), [at(8, 30), at(10, 20)]);
  assert.equal(endOf(trips[1]), at(10, 40));
  const csv = historyCsv(trips).split('\n');
  assert.equal(csv.length, 4);
  assert.ok(csv[2].includes('"R2, ""east"""'), 'a comma and quotes are kept in one cell');
  assert.ok(csv[1].startsWith('08:00,09:00,60,'));
  assert.equal(dayFigures([]).riders, null);
});

test('the bill in words, phone links and what can move to another trip', () => {
  const b = { id: 12, name: null, bus: 'Bus 1', driver: 'Rahim', total: 700, lines: [{ kind: 'fuel', litres: 20, amount: 500 }, { kind: 'toll', note: 'bridge', amount: 200 }] };
  const text = billText(b, { word: (k) => k.toUpperCase(), money: (n) => `৳${n}`, litres: 'l', total: 'Total', trip: 'Trip', noRoute: 'No route', when: 'today' });
  assert.equal(text, 'Trip 12: No route\ntoday\nBus 1, Rahim\n\nFUEL 20 l: ৳500\nTOLL (bridge): ৳200\nTotal: ৳700');
  assert.equal(smsOf('017 1234-5678', 'hi there'), 'sms:01712345678?body=hi%20there');
  assert.equal(whatsappOf('01712345678', 'a'), 'https://wa.me/8801712345678?text=a');
  const x = { facts: [['Left', '…']], groups: [{ title: 'Riders', items: [{ booking: 4, name: 'A' }, { id: 9, name: 'no booking' }] }, { title: 'Parcels', items: [{ id: 1, more: 'Mall, delivered' }, { id: 2, more: 'Mall, not delivered' }, { id: 3, more: 'Mall, on a trip' }] }] };
  assert.deepEqual(movable(x).riders.map((r) => r.booking), [4]);
  assert.deepEqual(movable(x).parcels.map((p) => p.id), [2, 3]);
  assert.deepEqual(movable({ ...x, facts: [['Ended', '24 Dec, 09:00, arrived']] }).riders, []);
  assert.deepEqual(movable(null), { riders: [], parcels: [] });
});
