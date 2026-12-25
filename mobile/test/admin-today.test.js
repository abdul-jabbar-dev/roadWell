import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activity, comingOf, dayOf, endingPapers, gapsOf, liveList, lostDrivers, mayDrop, messageState, noticesOf, onTimeShare, presenceOf, speeding, stuckRuns, tripState, waitPlaces, waitingByRoute, whatsappLink, smsLink } from '../src/admin/pages/today.sums.js';

const NOW = 1_000_000_000;
const bus = (o) => ({ busId: 1, name: 'Bus 1', branchId: 1, online: true, seenAt: NOW, trip: { id: 10, driverName: 'Karim' }, ...o });

test('only vehicles of the place, a guest only on its trip, and online only when heard within a minute', () => {
  const buses = new Map([[1, bus()], [2, bus({ busId: 2, branchId: 2 })], [3, bus({ busId: 3, guest: true, trip: null })], [4, bus({ busId: 4, seenAt: NOW - 61_000 })]]);
  const list = liveList(buses, (b) => b === 1, NOW);
  assert.deepEqual(list.map((b) => [b.busId, b.online]), [[1, true], [4, false]]);
  assert.equal(liveList(buses, null, NOW).length, 3);
  assert.equal(liveList(null).length, 0);
});

test('the state of a trip, in the order the web judges it', () => {
  assert.equal(tripState(bus({ status: 'broken', paused: true })).key, 'tdStopped');
  assert.equal(tripState(bus({ paused: true })).key, 'tdPausedBy');
  assert.equal(tripState(bus({ waiting: true })).key, 'tdWaitDriver');
  assert.deepEqual(tripState(bus({ link: { kind: 'net' }, lostAt: NOW - 5 * 60_000 }), NOW), { key: 'tdNoNet', tone: 'bad', minutes: 5 });
  assert.equal(tripState(bus({ online: false })).key, 'tdNoSignal');
  assert.equal(tripState(bus({ offRoute: true })).key, 'tdOffRoute');
  assert.deepEqual(tripState(bus({ delaySec: 300 })), { key: 'delay', tone: 'warn', delay: 300 });
  assert.equal(tripState(bus({ delaySec: 60 })).tone, 'ok');
  assert.equal(tripState(bus()).key, 'tdOnWay');
});

test('the day at a glance counts late, lost, broken and reported vehicles once', () => {
  const list = [bus({ delaySec: 300 }), bus({ busId: 2, online: false }), bus({ busId: 3, status: 'broken' }), bus({ busId: 4, report: { kind: 'jam' } }), bus({ busId: 5, trip: null }), bus({ busId: 6, guest: true })];
  const d = dayOf(list);
  assert.equal(d.running.length, 5);
  assert.equal(d.guests, 1);
  assert.deepEqual(d.late.map((b) => b.busId), [1]);
  assert.deepEqual(d.lost.map((b) => b.busId), [2]);
  assert.deepEqual(d.broken.map((b) => b.busId), [3]);
  assert.deepEqual(d.reported.map((b) => b.busId), [4]);
  assert.equal(d.issues, 3);
  assert.equal(d.fleet.length, 5);
  const called = dayOf(list, [{ busId: 6 }, { busId: 99 }]); assert.deepEqual(called.sos.map((b) => b.busId), [6]); assert.equal(called.issues, 4, 'an emergency is one too, of the vehicles seen here');
});

test('what drivers did: started, lost, back, ended; a new vehicle tells nothing', () => {
  const seen = new Map();
  assert.deepEqual(activity(seen, [bus()], NOW), []);
  assert.deepEqual(activity(seen, [bus({ link: { kind: 'gps' } })], NOW).map((e) => e.what), ['noGps']);
  assert.deepEqual(activity(seen, [bus()], NOW).map((e) => e.what), ['back']);
  assert.deepEqual(activity(seen, [bus({ trip: { id: 11, driverName: 'Karim' } })], NOW).map((e) => e.what), ['ended', 'started']);
  assert.deepEqual(activity(seen, [], NOW).map((e) => [e.what, e.driver]), [['ended', 'Karim']]);
  assert.equal(presenceOf(bus({ waiting: true })).key, 'idle');
  assert.equal(presenceOf(bus({ online: false, seenAt: 5 })).since, 5);
});

test('riders waiting per route, coming trips by time, notices of the place', () => {
  const routes = [{ id: 1, name: 'A', stops: [{ id: 1 }, { id: 2 }] }, { id: 2, name: 'B', stops: [{ id: 3 }] }, { id: 3, name: 'C' }];
  const w = waitingByRoute(routes, { 1: 2, 2: 1, 3: 5 });
  assert.deepEqual(w.list.map((x) => [x.route.name, x.n]), [['B', 5], ['A', 3]]);
  assert.equal(w.total, 8);
  const board = { trips: [{ id: 1, startAt: NOW + 50, branchId: 1 }, { id: 2, startAt: NOW + 10, active: true }, { id: 3, startAt: NOW - 10 }, { id: 4, startAt: NOW + 20, branchId: 2 }], planned: [{ key: 'p', startAt: NOW + 30, name: 'Plan' }],
    notices: [{ id: 1, branch_id: null }, { id: 2, branch_id: 2 }, { id: 3, branch_id: 1 }] };
  assert.deepEqual(comingOf(board, (b) => b === 1, NOW).map((x) => x.key), ['pp', 't1']);
  assert.deepEqual(noticesOf(board, (b) => b === 1).map((n) => n.id), [1, 3]);
  const place = (company, can = true) => ({ company, can: () => can });
  assert.equal(mayDrop({ branch_id: null }, place(false)), false);
  assert.equal(mayDrop({ branch_id: 1 }, place(false)), true);
  assert.equal(mayDrop({ branch_id: null }, place(true)), true);
  assert.equal(mayDrop({ branch_id: 1 }, place(true, false)), false);
});

test('papers that end soon, the newest of a name only; stuck runs; on-time share', () => {
  const DAY = 86_400_000;
  const files = [{ id: 3, ownerId: 1, title: 'Insurance', until: NOW + 400 * DAY }, { id: 2, ownerId: 1, title: 'insurance', until: NOW - DAY }, { id: 1, ownerId: 1, title: 'Tax token', until: NOW + 5 * DAY }, { id: 4, ownerId: 9, title: 'Fitness', until: NOW - DAY }];
  const out = endingPapers([['transport', files, new Map([[1, 'Bus 1']])]], NOW);
  assert.deepEqual(out.map((x) => [x.file.id, x.state]), [[1, 'soon']]);
  const runs = [{ id: 1, problem: { text: 'x' }, state: 'waiting', startAt: NOW, branchId: 1 }, { id: 2, problem: { text: 'x' }, state: 'missed', startAt: NOW - 13 * 3_600_000, branchId: 1 }, { id: 3, problem: null, branchId: 1 }, { id: 4, problem: { text: 'y' }, branchId: 2 }];
  assert.deepEqual(stuckRuns(runs, (b) => b === 1, NOW).map((r) => r.id), [1]);
  assert.equal(onTimeShare({ measured: 3, onTime: 2 }), 66.7);
  assert.equal(onTimeShare({ measured: 0 }), null);
});

test('lost drivers newest first, closed ones stay away; speeding; message states; links', () => {
  const a = bus({ busId: 1, link: { kind: 'net', since: 5 } }), b = bus({ busId: 2, link: { kind: 'gps', since: 9 } }), c = bus({ busId: 3, link: { kind: 'net', since: 7 }, paused: true });
  assert.deepEqual(lostDrivers([a, b, c]).map((x) => x.busId), [2, 1]);
  assert.deepEqual(lostDrivers([a, b], ['2-9']).map((x) => x.busId), [1]);
  assert.deepEqual(speeding([bus({ speeding: { kmh: 90, since: 3, limit: 60 } }), bus({ busId: 2 })]).map((x) => [x.kmh, x.key]), [[90, 'fast-1-3']]);
  assert.deepEqual(messageState({ seenAt: 1 }), ['ok', 'tdSeen']);
  assert.deepEqual(messageState({ deliveredAt: 1 }), ['plan', 'tdOnPhone']);
  assert.deepEqual(messageState({}), ['warn', 'tdWaitsPhone']);
  assert.equal(whatsappLink('017-1100 0000', 'hi there'), 'https://wa.me/8801711000000?text=hi%20there');
  assert.equal(smsLink('+880 1711', ''), 'sms:+8801711');
});

test('where riders wait: one mark per stop, only for trips that are drawn; parcels whose count differs', () => {
  const spots = [{ id: 1, tripId: 5, stopId: 2, lat: 1, lng: 2, n: 2 }, { id: 2, tripId: 5, stopId: 2, lat: 1, lng: 2, n: 1 }, { id: 3, tripId: 5, stopId: null, lat: 3, lng: 4 }, { id: 4, tripId: 6, stopId: 9, lat: 5, lng: 6 }, { id: 5, tripId: 5, lat: null, lng: 1 }];
  assert.deepEqual(waitPlaces(spots, new Set([5])).map((s) => [s.key, s.n]), [['stop2', 3], ['at3', 1]]);
  assert.deepEqual(gapsOf({ items: [{ name: 'Thread', qty: 10, loaded: 8, received: 8 }, { name: 'Box', qty: 2, loaded: 2, received: 1 }] }).map((g) => [g.name, g.n, g.of, g.step]), [['Thread', 8, 10, 'loaded'], ['Box', 1, 2, 'received']]);
  assert.deepEqual(gapsOf(null), []);
});
