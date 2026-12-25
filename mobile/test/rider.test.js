// The rider's side: what is near, which bus, and when to go. All without a phone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { atOnce, isNew, leftOver, newer, onReturn } from '../src/common/version.js';
import { advice, around, besideBus, codeIn, dayKey, inDays, keyOf, lineAt, linesOn, look, plannedAt, remindAt, routesOn, samePlace, stopsLeft, timesAt, tripTo, viewOf, waitPoint, walkMinutes, wayLeft, withPassed } from '../src/rider/pick.js';
import { makeWalks, roughWalk, walkKey } from '../src/rider/walks.js';
import { linesOf } from '../src/common/line.js';
import { allWords, LANGS } from '../src/rider/words.js';

const at = (lat, lng = 90.4) => ({ lat, lng });
const stops = [{ id: 1, name: 'Tongi', ...at(23.8) }, { id: 2, name: 'Airport', ...at(23.85) }, { id: 3, name: 'Base', ...at(23.9) }];
const north = { id: 7, name: 'North', color: '#dc2626', stops, path: [[23.8, 90.4], [23.85, 90.4], [23.9, 90.4]] };
const west = { id: 8, name: 'West', color: '#2563eb', stops: [{ id: 11, name: 'Savar', ...at(23.9, 90.2) }, { id: 12, name: 'Base', ...at(23.9003) }], path: [[23.9, 90.2], [23.9, 90.4]] };
const bus = (o) => ({ busId: 1, name: 'One', routeId: 7, online: true, lat: 23.81, lng: 90.4, trip: { id: 50 }, etas: [{ stopId: 2, seconds: 600 }, { stopId: 3, seconds: 1200 }], ...o });
const trip = (o) => ({ id: 50, routeId: 7, routeName: 'North', active: true, direction: 'incoming', stops: stops.map((s, i) => ({ ...s, at: 1_000_000 + i * 600_000 })), path: null, ...o });
const seen = (o = {}, now = 0) => { const trips = o.trips ?? [trip()], routes = [north, west]; return look({ lines: linesOf(routes, trips).lines, routes, trips, buses: [bus()], here: null, route: null, stopId: null, picked: null, walk: 5, ...o }, now); };

test('nothing chosen and no place known: no stop is guessed', () => { const v = seen(); assert.equal(v.stop, null); assert.equal(v.bus, null); assert.equal(v.planned, null); assert.equal(v.near.length, 0); });
test('from the place of the rider: the nearest stop, the walk and the bus', () => {
  const v = seen({ here: at(23.852) });
  assert.equal(v.stop.name, 'Airport'); assert.equal(v.own, null); assert.equal(v.known, walkMinutes(222.6)); assert.equal(v.bus.eta.seconds, 600); assert.equal(v.walk, v.known);
  assert.deepEqual(v.near.map((r) => r.name), ['North', 'West']);
});
test('beside the road between two stops: when the bus passes there', () => {
  const [r] = around(at(23.83, 90.4005), linesOf([north, west], [trip()]).lines, [bus()], 0);
  assert.ok(r.roadWalk < 60); assert.ok(r.atRoad.seconds > 200 && r.atRoad.seconds < 400, `${r.atRoad.seconds}`);
  const v = seen({ here: at(23.83, 90.4005) }); assert.ok(Math.abs(v.walkTo.lat - 23.83) < 0.001);
});
test('my own stop wins over the nearest, and a place with several routes counts for all of them', () => {
  const far = seen({ here: at(23.8), stopId: 3 }); assert.equal(far.stop.name, 'Base'); assert.equal(far.known, null); assert.equal(far.walk, 5);
  assert.deepEqual([...samePlace(stops[2], [north, west])], [3, 12]);
  const v = seen({ stopId: 12 }); assert.equal(v.bus.busId, 1); assert.equal(v.bus.eta.seconds, 1200);
  assert.equal(seen({ stopId: 12, route: 8 }).bus, null); // I only take my route
});
test('a stop that no longer exists is as if none was chosen', () => assert.equal(seen({ stopId: 999 }).stop, null));
test('the advice is for a bus that still has room; one without signal or not started gives no time', () => {
  const two = [bus({ status: 'full' }), bus({ busId: 2, name: 'Two', trip: { id: 51 }, etas: [{ stopId: 2, seconds: 900 }] })];
  const v = seen({ stopId: 2, trips: [trip(), trip({ id: 51 })], buses: two }); assert.equal(v.bus.name, 'Two'); assert.equal(v.after, null, 'the full one comes before it, not after');
  assert.equal(seen({ stopId: 2, trips: [trip(), trip({ id: 51 })], buses: [bus(), two[1]] }).after.name, 'Two');
  assert.equal(seen({ stopId: 2, buses: [two[0]] }).bus.name, 'One');
  assert.equal(seen({ stopId: 2, buses: [bus({ online: false })] }).bus, null); assert.equal(seen({ stopId: 2, buses: [bus({ waiting: true })] }).bus, null);
});
test('without a bus the timetable: the next time that is still to come, in the right direction', () => {
  const trips = [trip(), trip({ id: 51, stops: stops.map((s) => ({ ...s, at: 5_000_000 })), direction: 'outgoing' }), trip({ id: 52, endedAt: 1, stops: stops.map((s) => ({ ...s, at: 1_700_000 })) })], ids = new Set([2]);
  assert.equal(plannedAt(trips, ids, {}, 0).at, 1_600_000); assert.equal(plannedAt(trips, ids, {}, 1_650_000).at, 5_000_000);
  assert.equal(plannedAt(trips, ids, { direction: 'outgoing' }, 0).at, 5_000_000); assert.equal(plannedAt(trips, ids, { routeId: 8 }, 0), null); assert.equal(plannedAt(null, ids), null);
});
test('an early bus that has been at the stop is not the next one any more, live or from the board', () => {
  const later = trip({ id: 51, active: false, stops: stops.map((s) => ({ ...s, at: 5_000_000 })) }), gone = bus({ passed: [1, 2], etas: [{ stopId: 3, seconds: 300 }] });
  for (const o of [{ trips: [trip(), later], buses: [gone] }, { trips: [trip({ passed: [1, 2] }), later], buses: [] }]) {
    const v = seen({ stopId: 2, ...o }); assert.equal(v.bus, null); assert.equal(v.mine, null); assert.equal(v.planned.at, 5_000_000);
    assert.equal(seen({ here: at(23.8502), ...o }).near[0].planned, null, 'nor in the list of what is near');
  }
  assert.equal(seen({ stopId: 2, trips: [trip({ passed: [1, 2] })], buses: [bus({ waiting: true })] }).mine.line.tripId, 50, 'started again: it is at the beginning');
  const all = [trip(), later]; assert.equal(withPassed(all, [bus()]), all); assert.equal(withPassed(undefined, [gone]), undefined);
});
test('when to go: later, now, run, or it is there', () => {
  assert.deepEqual(advice(1200, 5), { say: 'later', minutes: 14, go: false });
  assert.equal(advice(400, 5).say, 'now'); assert.equal(advice(200, 5).say, 'run'); assert.deepEqual(advice(30, 5), { say: 'there', go: false });
  assert.deepEqual(advice(30, 0), { say: 'soon', go: true });
});
test('the alarm is a minute before the time to go, and none when it is too late', () => {
  assert.equal(remindAt(1200, 5, 0), 840_000); assert.equal(remindAt(300, 5, 0), null);
});
test('every word of the rider app is there in every language', () => { for (const [k, v] of allWords()) assert.ok(v.length === LANGS.length && v.every((x) => typeof x === 'string' && x.trim()), k); });
test('five hundred riders\' worth of drawing: many routes and vehicles are quick', () => {
  const routes = Array.from({ length: 40 }, (_, i) => ({ ...north, id: i, stops: stops.map((s) => ({ ...s, id: s.id + i * 10, lng: s.lng + i * 0.01 })), path: Array.from({ length: 600 }, (_x, k) => [23.8 + k * 0.0002, 90.4 + i * 0.01]) }));
  const { lines } = linesOf(routes, []), buses = Array.from({ length: 200 }, (_, i) => bus({ busId: i, routeId: i % 40, trip: null, etas: [{ stopId: 2 + (i % 40) * 10, seconds: 60 + i }] }));
  const one = () => look({ lines, routes, trips: [], buses, here: at(23.852), route: null, stopId: null, picked: null, walk: 5 }, 0);
  one(); const t0 = performance.now(); for (let i = 0; i < 10; i++) one(); const ms = (performance.now() - t0) / 10; assert.ok(ms < 60, `${ms} ms`);
});
test('a trip that has ended since the timetable came is not the next one', async () => {
  const { withEnded } = await import('../src/common/ended.js');
  const trips = [trip(), trip({ id: 51 })]; assert.equal(withEnded(trips, []), trips); assert.equal(withEnded(trips, [99]), trips); assert.equal(withEnded(undefined, [50]), undefined);
  assert.equal(plannedAt(withEnded(trips, [50, 51]), new Set([2]), {}, 0), null); assert.equal(plannedAt(withEnded(trips, [50]), new Set([2]), {}, 0).at, 1_600_000);
});
test('the phone only tells the server its place beside a bus: wide for a fast one, never from a rough place', () => {
  const me = { ...at(23.8), accuracy: 10 }, b = (m, speed) => ({ lat: 23.8 + m / 111_320, lng: 90.4, speed });
  assert.ok(besideBus(me, [b(50)])); assert.ok(!besideBus(me, [b(90)])); assert.ok(besideBus(me, [b(110, 15)])); assert.ok(!besideBus({ ...me, accuracy: 100 }, [b(5)])); assert.ok(!besideBus(me, []));
});

test('where to wait: a stop when it is near, else the very point of the road, and only for a trip that runs', () => {
  const lines = linesOf([north, west], [trip()]).lines;
  const road = waitPoint(at(23.83, 90.4005), lines, [bus()], 80);
  assert.equal(road.stopId, null); assert.equal(road.tripId, 50); assert.ok(Math.abs(road.lat - 23.83) < 1e-4 && Math.abs(road.lng - 90.4) < 1e-6);
  const stop = waitPoint(at(23.8503, 90.4001), lines, [bus()], 80); assert.equal(stop.stopId, 2); assert.equal(stop.name, 'Airport'); assert.equal(stop.lat, 23.85);
  assert.equal(waitPoint(at(23.83, 90.41), lines, [bus()], 80), null, 'a kilometre beside the road');
  assert.equal(waitPoint(at(23.83), lines, [], 80), null, 'no trip'); assert.equal(waitPoint(at(23.83), lines, [bus({ trip: null })], 80), null);
  assert.equal(waitPoint(at(23.8503), lines, [bus({ passed: [1, 2] })], 80).stopId, null, 'that stop is behind the bus');
});
test('the trip that comes to my stop first; none after the bus has been there', () => {
  const lines = linesOf([north, west], [trip()]).lines, line = lines.find((l) => l.tripId === 50);
  assert.deepEqual(tripTo(new Set([2]), lines, [bus()]), { tripId: 50, stopId: 2, seconds: 600 });
  assert.equal(tripTo(new Set([2]), lines, [bus({ passed: [1, 2] })]), null); assert.equal(tripTo(new Set([11]), lines, [bus()]), null);
  assert.equal(stopsLeft(line, bus({ waiting: true, passed: [1] })).length, 3);
});
test('on a bus nothing is near any more: no stop is guessed, only one that was chosen counts', () => {
  const v = seen({ here: at(23.852), riding: true }); assert.deepEqual([v.near.length, v.stop, v.walkTo, v.bus], [0, null, null, null]);
  const own = seen({ here: at(23.852), riding: true, stopId: 3 }); assert.equal(own.stop.name, 'Base'); assert.equal(own.walkTo, null); assert.equal(own.list[0].eta.seconds, 1200);
});
test('straight across: 4.5 km an hour, as the crow flies', () => { assert.equal(walkMinutes(75), 1); assert.equal(walkMinutes(450), 6); assert.equal(walkMinutes(20), 0); });
test('the real way counts while the rider walks along it, and only for that place', () => {
  const to = stops[1], way = { from: at(23.846), to, path: [[23.846, 90.4], [23.85, 90.4]], meters: 900, seconds: 720, at: 0 };
  assert.deepEqual(wayLeft(way, at(23.846), to, 1000), { minutes: 12, meters: 900 }); assert.equal(wayLeft(way, at(23.848), to, 1000).minutes, 6);
  assert.equal(wayLeft(way, at(23.846, 90.403), to, 1000), null, 'gone another way'); assert.equal(wayLeft(way, at(23.846), stops[0], 1000), null); assert.equal(wayLeft(way, at(23.846), to, 700_000), null, 'old'); assert.equal(wayLeft(null, at(23.846), to), null);
  assert.equal(seen({ here: at(23.846), stopId: 2, way }, 1000).known, 12); assert.equal(seen({ here: at(23.846), stopId: 2 }, 1000).known, walkMinutes(445.3));
});

// ---------- the map of one day ----------
test('a road point on another route than the chosen one: that route becomes the one the stop, the bus and the walk are of', () => {
  const lines = linesOf([north, west], [trip()]).lines, here = at(23.9001, 90.3);
  assert.equal(seen({ here, route: 7 }).chosen.routeId, 7, 'before: the chosen route keeps its own corner');
  const hit = lineAt(here, lines, 150); assert.equal(hit.routeId, 8); assert.equal(hit.key, '8-incoming'); assert.equal(hit.stop.name, 'Savar'); assert.ok(hit.off < 20);
  const v = seen({ here, route: 8, picked: hit.key }); assert.equal(v.chosen.routeId, 8); assert.equal(v.stop.name, 'Savar');
  assert.equal(lineAt(at(23.85, 90.3), lines, 150), null, 'far from every road');
  assert.equal(lineAt(at(23.83, 90.4001), lines, 150).tripId, 50, 'a running trip is its route');
  const road = waitPoint(at(23.83, 90.4005), lines, [bus()], 80); assert.equal(road.routeId, 7); assert.equal(road.key, keyOf(lines.find((l) => l.tripId === 50)));
});
test('the map of a day: only routes that have a trip or a schedule that day; another day is drawn from its own board', () => {
  const now = linesOf([north, west], [trip()]);
  assert.equal(routesOn(null), null); assert.deepEqual([...routesOn({ trips: [trip()], planned: [{ routeId: 8 }, { routeId: null }] })], [7, 8]);
  assert.equal(linesOn(null, now, true), now.lines, 'no board yet: nothing is hidden');
  assert.deepEqual(linesOn({ trips: [trip()], planned: [] }, now, true).map((l) => l.tripId ?? l.id), [50], 'West does not run today');
  assert.deepEqual(linesOn({ trips: [], planned: [{ routeId: 8 }] }, linesOf([north, west], []), true).map((l) => l.id), [8]);
  const quiet = linesOf([north, west], []);
  assert.deepEqual(linesOn({ trips: [trip({ active: false, endedAt: 1 })], planned: [{ routeId: 7 }] }, quiet, false).map((l) => l.key), ['route-7']);
  const own = linesOn({ trips: [trip({ id: 60, custom: true, routeId: null })] }, quiet, false); assert.equal(own[0].key, 'trip-60'); assert.equal(own[0].stops.length, 3);
  assert.deepEqual(linesOn(null, quiet, false), []); assert.deepEqual(linesOn({ trips: [], planned: [] }, quiet, false), []);
});
test('another day at one place: the times of its trips there, and the schedules at their departure', () => {
  const { byId } = linesOf([north, west], []), board = { trips: [trip({ busName: 'One' })], planned: [{ key: 'a', routeId: 7, routeName: 'North', busName: 'Two', startAt: 500 }, { key: 'b', routeId: 8, routeName: 'West', startAt: 1 }] };
  assert.deepEqual(timesAt(board, new Set([2]), byId).map((x) => [x.name, x.at, x.starts]), [['North', 500, true], ['North', 1_600_000, false]]);
  assert.deepEqual(timesAt(null, new Set([2]), byId), []);
});
test('days by the clock of the phone', () => {
  assert.equal(dayKey(new Date(2026, 0, 5, 23, 59).getTime()), '2026-01-05');
  const now = new Date(2026, 11, 31, 0, 30).getTime(); assert.equal(dayKey(inDays(1, now)), '2027-01-01'); assert.equal(dayKey(inDays(-7, now)), '2026-12-24');
});
test('the walk to a tapped place: the real minutes when they come in time, kept; else straight across, always "about"', async () => {
  let asks = 0, clock = Date.UTC(2026, 11, 24, 6);
  const from = at(23.8), to = at(23.81), now = () => clock;
  const w = makeWalks({ ask: async () => { asks++; return { meters: 1400, seconds: 1080 }; }, now });
  assert.deepEqual(await w.time(from, to), { minutes: 18, real: true, at: clock }); assert.equal((await w.time(at(23.80001), to)).minutes, 18, 'a little away: the same');
  assert.equal(asks, 1); assert.equal(w.get(from, to).minutes, 18);
  clock += 86_400_000; assert.equal(w.get(from, to), null, 'a new day'); w.clear();
  const broken = makeWalks({ ask: async () => { throw Object.assign(new Error('no'), { status: 503 }); }, now });
  assert.deepEqual(await broken.time(from, to), { ...roughWalk(from, to), at: clock }); assert.equal(roughWalk(from, to).minutes, 15); assert.equal(roughWalk(from, at(23.80001)).minutes, 1);
});
test('the walk: too slow, too often or too far is straight across, and a late real answer is kept for next time', async () => {
  let clock = 1_000_000, asks = 0; const now = () => clock, to = at(23.81);
  const slow = makeWalks({ ask: () => new Promise((ok) => setTimeout(() => ok({ seconds: 600 }), 60)), slow: 20, now });
  assert.equal((await slow.time(at(23.8), to)).real, false); await new Promise((ok) => setTimeout(ok, 80)); assert.deepEqual(slow.get(at(23.8), to).minutes, 10);
  const often = makeWalks({ ask: async () => { asks++; return { seconds: 60 }; }, now });
  for (let i = 0; i < 8; i++) await often.time(at(23.8), at(23.81 + i * 0.001));
  assert.equal(asks, 6, 'six a minute, as the server allows'); clock += 61_000; await often.time(at(23.8), at(23.82)); assert.equal(asks, 7);
  const far = makeWalks({ ask: async () => { asks++; return { seconds: 60 }; }, now }), before = asks;
  assert.equal((await far.time(at(23.8), at(23.9))).real, false); assert.equal(asks, before, 'over 5 km nobody is asked');
  assert.notEqual(walkKey(at(23.8), to), walkKey(at(23.802), to));
});

test('1.0.10 is newer than 1.0.9', () => {
  assert.deepEqual([newer('1.0.10', '1.0.9'), newer('1.0.9', '1.0.10'), newer('1.0.2', '1.0.2'), newer('2.0.0', '1.9.9'), newer('1.1', '1.0.9')], [true, false, false, true, true]);
});

test('what the server is asked for: the chosen route, else those of the stop, and never all', () => {
  const routes = [north, west], { lines } = linesOf(routes, [trip(), trip({ id: 60, routeId: null, routeName: null, custom: true, stops: [{ id: -1, name: 'Gate', ...at(23.8501) }] })]), ask = (o) => viewOf({ lines, routes, route: null, stop: null, ...o });
  assert.deepEqual(ask(), { routes: [], trips: [] }, 'nothing chosen');
  assert.deepEqual(ask({ route: 8, stop: stops[0] }), { routes: [8], trips: [] }, 'my route, whatever is near');
  assert.deepEqual(ask({ stop: stops[0] }), { routes: [7], trips: [] });
  assert.deepEqual(ask({ stop: stops[2] }), { routes: [7, 8], trips: [] }, 'both come to the base');
  assert.deepEqual(ask({ stop: stops[1] }), { routes: [7], trips: [60] }, 'also a trip without a route');
  assert.deepEqual(ask({ route: 7, at: west.stops[0], trips: [null, 99, undefined, 99] }), { routes: [7, 8], trips: [99] }, 'and what was opened');
});

test('the code in a link, or by itself', () => {
  for (const text of ['https://x.example/#route/AB2CD3EF', ' https://x.example/#/route/ab2cd3ef \n', 'Our bus: https://x.example/#route/AB2CD3EF, open it', 'ab2cd3ef', ' AB2CD3EF ']) assert.equal(codeIn(text), 'AB2CD3EF', text);
  for (const text of ['', 'AB2CD3E', 'AB2CD3EFG', 'https://x.example/#route/AB2CD3EFG', 'https://x.example/#go/AB2CD3EF', 'hello my friend']) assert.equal(codeIn(text), null, text);
});

test('updates: looked for when the app comes back, a restart only after a long time away and when nothing is going on', () => {
  const min = 60_000, back = (o) => onReturn({ away: 0, asked: 0, loaded: false, busy: false, ...o });
  assert.equal(back({ away: 5 * min, asked: 5 * min }), null, 'not at every look');
  assert.equal(back({ away: min, asked: 31 * min }), 'ask');
  assert.equal(back({ away: 31 * min, asked: 31 * min, loaded: true }), 'restart');
  assert.equal(back({ away: 5 * min, asked: 5 * min, loaded: true }), null, 'only a short while away: it stays as it is');
  assert.equal(back({ away: 31 * min, asked: 31 * min, loaded: true, busy: true }), 'ask', 'never during a trip');
});
test('a trip that the rider chose: the card is about that one, at their own stop when it goes there, else at its nearest', () => {
  const both = [trip(), trip({ id: 51, routeId: 8, routeName: 'West', stops: west.stops.map((s, i) => ({ ...s, at: 5000 + i })) })];
  const buses = [bus(), bus({ busId: 2, name: 'Two', routeId: 8, lat: 23.9, lng: 90.25, trip: { id: 51 }, etas: [{ stopId: 12, seconds: 300 }] })], v = (o) => seen({ trips: both, buses, here: at(23.852), ...o });
  assert.deepEqual([v({}).bus.name, v({}).mine.auto, v({ trip: 50 }).mine.auto], ['One', true, false], 'by itself the nearest');
  const two = v({ trip: 51 }); assert.deepEqual([two.mine.line.tripId, two.mine.bus.name, two.bus.name, two.stop.name, two.after, two.planned.at], [51, 'Two', 'Two', 'Base', null, 5001]);
  assert.equal(v({ trip: 51, stopId: 3 }).own.id, 3, 'the base is a stop of both'); assert.equal(v({ trip: 51, stopId: 2 }).own, null, 'it does not go to Airport'); assert.equal(v({ trip: 50, stopId: 2 }).bus.eta.seconds, 600);
  assert.equal(v({ trip: 51, riding: true }).mine, null); assert.deepEqual([v({ trip: 99 }).mine.auto, v({ trip: 99 }).bus.name], [true, 'One'], 'over: the nearest again');
  assert.equal(v({ trip: 51, here: null }).stop, null); assert.equal(v({ trip: 51, here: null }).mine.bus.name, 'Two');
  const again = [...both, trip({ id: 52 })], later = [...buses, bus({ busId: 3, name: 'Three', trip: { id: 52 }, etas: [{ stopId: 2, seconds: 3000 }] })], three = seen({ trips: again, buses: later, here: at(23.852), trip: 52 });
  assert.deepEqual([three.bus.name, three.chosen.atStop.seconds], ['Three', 3000], 'not the other bus of the same route');
});
test('off its route a bus has no time: it is never said to have arrived', () => {
  const v = seen({ here: at(23.852), buses: [bus({ offRoute: true, etas: [{ stopId: 2, seconds: null }, { stopId: 3, seconds: null }] })], trip: 50 });
  assert.deepEqual([v.list[0].eta, v.bus, v.mine.bus.eta, v.planned.at], [null, null, null, 1_600_000]);
});
test('by itself the nearest trip is on top; of equally near ones the route they ride most, then the soonest', () => {
  const trips = [trip(), trip({ id: 51, routeId: 8, routeName: 'West', stops: west.stops.map((s, i) => ({ ...s, at: 9_000_000 + i })) })];
  const buses = (o = {}, p = {}) => [bus(o), bus({ busId: 2, name: 'Two', routeId: 8, lat: 23.9, lng: 90.25, trip: { id: 51 }, etas: [{ stopId: 12, seconds: 300 }], ...p })], v = (o) => seen({ trips, buses: buses(), ...o });
  const top = (o) => { const x = v(o); return x.mine && x.mine.line.tripId; };
  assert.equal(top({ here: at(23.852) }), 50, 'nearest, though the other comes sooner to its own stop');
  assert.equal(top({ here: at(23.9) }), 51, 'both at the base: the soonest'); assert.equal(top({ here: at(23.9), used: { 7: 3 } }), 50, 'the route they use'); assert.equal(top({ here: at(23.852), used: { 8: 9 } }), 50, 'the nearest still goes first');
  assert.equal(top({ here: at(23.9), buses: buses({}, { status: 'full' }) }), 50, 'a full one cannot take them'); assert.equal(top({ here: at(23.9), buses: buses({}, { passed: [11, 12] }) }), 50, 'it has gone by');
  assert.equal(top({ here: at(23.9), stopId: 2 }), 50, 'only what comes to their own stop'); assert.equal(top({ here: at(23.9), route: 7 }), 50); assert.equal(top({ here: at(23.9), picked: '7-incoming' }), 50, 'the route that was tapped');
  assert.equal(top({ here: null }), null); assert.equal(top({ here: at(23.9), riding: true }), null); assert.deepEqual(v({ here: at(23.9), buses: [] }).first, [50, 51], 'both are to be known live');
  assert.equal(top({ here: at(23.852), stopId: 11 }), 51);
});
test('a trip that is far away does not take the place of the nearest stop, where one still comes today', () => {
  const west2 = trip({ id: 51, routeId: 8, stops: west.stops.map((s, i) => ({ ...s, at: 5000 + i })) }), later = trip({ id: 60, active: false, startAt: 1 });
  const v = (now) => seen({ trips: [later, west2], buses: [], here: at(23.8) }, now);
  assert.deepEqual([v(0).mine, v(0).stop.name, v(0).planned.at], [null, 'Tongi', 1_000_000]);
  assert.equal(v(1e9).mine.line.tripId, 51, 'nothing comes there any more');
});
test('an update is shown and started at once, but not on a trip, not when it was put away, and never a second time', () => {
  const go = (o) => atOnce({ id: 'b', tried: 'a', busy: false, ...o });
  assert.deepEqual([go({}), go({ tried: null }), go({ busy: true }), go({ hidden: true }), go({ tried: 'b' })], [true, true, false, false, false]);
  assert.deepEqual([isNew(null, '1.0.3'), isNew('1.0.3', '1.0.3'), isNew('1.0.3', '1.0.3-1'), isNew('1.0.3-9', '1.0.3-10'), isNew('1.0.3-10', '1.0.4'), isNew('1.0.3-10', '1.0.3')], [false, false, true, true, true, false]);
});
test('what may go from the phone: old copies of pictures and updates, and answers about one day; never what a start without internet needs', () => {
  const now = 1e12, h = 3_600_000, go = (kind, name, age, size = 1e6) => leftOver(kind, { name, size, at: now - age }, now);
  assert.deepEqual([go('picture', 'a.jpg', 2 * h), go('picture', 'a.jpg', h / 2)], [true, false]);
  assert.deepEqual([go('update', 'ab.1', h), go('update', 'ab.0', h, 900), go('update', 'journal', h), go('update', 'ab.1', h, 5000)], [true, false, false, false]);
  assert.deepEqual([go('answer', 'kept-_board_date_2026_12_01.json', 200 * h), go('answer', 'kept-_board_date_2026_12_01.json', 20 * h), go('answer', 'kept-_routes.json', 900 * h), go('answer', 'outbox-12.jsonl', 900 * h)], [true, false, false, false]);
  assert.equal(leftOver('picture', { name: 'a.jpg', size: 1, at: null }, now), false);
});
