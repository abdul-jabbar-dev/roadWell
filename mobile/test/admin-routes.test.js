// The sums of the pages of routes, places, schedules and instant trips (src/admin/pages/routes.sums.js), without a phone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addStop, busyUntil, changesToday, dayCounts, dayNeed, wrongWith, dayState, flipDay, metres, moveStop, planBody, planForm, planReady, removeStop, renameStop, routeBody, routeFault, rulesFault, shiftStop, sightBody, splitRoute, usualName, waypointsOf, weekFrom } from '../src/admin/pages/routes.sums.js';

const BASE = { name: 'Campus', lat: 23.75, lng: 90.39 };
const ROUTE = { id: 5, branch_id: 1, stops: [{ id: 51, name: 'Depot', lat: 23.87, lng: 90.4 }, { id: 52, name: 'Mirpur', lat: 23.8, lng: 90.36, via: [[23.82, 90.37]] }, { id: 53, name: 'Farmgate', lat: 23.76, lng: 90.39 }, { id: 54, name: 'Campus', lat: 23.7501, lng: 90.3901 }] };

test('a route is split into depot and stops; the end at the base is the server\'s', () => {
  const { depot, stops } = splitRoute(ROUTE, BASE);
  assert.equal(depot.name, 'Depot');
  assert.deepEqual(stops.map((s) => s.id), [52, 53]);
  assert.deepEqual(stops[0].via, [[23.82, 90.37]]);
  assert.equal(splitRoute({ stops: ROUTE.stops.slice(0, 3) }, BASE).stops.length, 2, 'an end far from the base stays a stop');
  assert.deepEqual(splitRoute(null, BASE), { depot: null, stops: [] });
  assert.ok(metres(BASE, ROUTE.stops[3]) < 200);
});

test('a leg whose ends change loses its dragged road points', () => {
  const p = splitRoute(ROUTE, BASE);
  const down = shiftStop(p, 0, 1);
  assert.deepEqual(down.stops.map((s) => s.name), ['Farmgate', 'Mirpur']);
  assert.ok(down.stops.every((s) => !s.via.length) && !down.depot.via.length);
  assert.deepEqual(shiftStop(p, 0, -1), p, 'the first cannot go higher');
  const added = addStop(p, { name: 'Shahbag', lat: 23.74, lng: 90.39 });
  assert.equal(added.stops.length, 3);
  assert.equal(added.stops[1].via.length, 0);
  assert.equal(added.stops[0].via.length, 1, 'other legs keep theirs');
  const gone = removeStop(p, 1);
  assert.deepEqual(gone.stops.map((s) => s.name), ['Mirpur']);
  assert.equal(gone.stops[0].via.length, 0);
  assert.equal(removeStop(p, -1).depot, null);
  const first = addStop({ depot: null, stops: [] }, { name: 'D', lat: 1, lng: 1 });
  assert.equal(first.depot.name, 'D');
  const moved = moveStop({ ...p, stops: [{ ...p.stops[0], back: [23.8, 90.361] }, p.stops[1]] }, 0, { lat: 23.9, lng: 90.5 });
  assert.equal(moved.stops[0].back, null, 'far away: its other side is somewhere else');
  assert.equal(moved.stops[0].lat, 23.9);
  assert.equal(renameStop(p, -1, 'Gate').depot.name, 'Gate');
});

test('what the server gets for a route', () => {
  const p = splitRoute(ROUTE, BASE), f = { name: ' Uttara ', color: '#2563eb', branch: 1, ...p };
  const body = routeBody(f, ROUTE, 1);
  assert.equal(body.name, 'Uttara');
  assert.equal('branch_id' in body, false, 'the branch only when it changed');
  assert.equal(routeBody({ ...f, branch: 2 }, ROUTE, 1).branch_id, 2);
  assert.equal(routeBody(f, null, null).branch_id, 1, 'a new route always says where it belongs');
  assert.equal('key' in body.depot, false);
  assert.equal(body.stops[0].id, 52);
  assert.equal(routeFault({ name: '', ...p }), 'rtNeedName');
  assert.equal(routeFault({ name: 'x', depot: null, stops: [] }), 'rtNeedDepot');
  assert.equal(routeFault({ name: 'x', depot: p.depot, stops: [{ ...p.stops[0], name: ' ' }] }), 'rtNeedStopNames');
  const way = waypointsOf([p.depot, ...p.stops, BASE]);
  assert.deepEqual(way.map((w) => w.through), [false, false, true, false, false]);
});

test('schedules: days, the form, the body and whether the next run is ready', () => {
  assert.equal(flipDay('0123', 2), '013');
  assert.equal(flipDay('013', 6), '0136');
  const f = planForm(null, [{ id: 5, name: 'Uttara' }]);
  assert.equal(f.route, 5);
  assert.equal(usualName('Uttara', '07:00'), 'Uttara, 07:00');
  const body = planBody({ ...f, from: '2027-01-01' }, 'Uttara');
  assert.deepEqual(body, { name: 'Uttara, 07:00', route_id: 5, direction: 'incoming', bus_id: null, driver_id: null, days: '012346', departure: '07:00', from_date: '2027-01-01', until_date: null, skip_holidays: true, status: 'active' });
  const p = { id: 4, status: 'active', next: 10, busId: 2 }, bus = (id) => (id === 2 ? { status: null } : null), fact = () => null;
  assert.deepEqual(planReady(p, [], bus, fact, 7, 0), ['ok', 'rtReady']);
  assert.deepEqual(planReady(p, [], bus, fact, null, 0), ['warn', 'rtNoDriver']);
  assert.deepEqual(planReady({ ...p, status: 'paused' }, [], bus, fact, 7), ['done', 'paused']);
  assert.deepEqual(planReady({ ...p, clash: 'Night' }, [], bus, fact, 7), ['bad', 'rtClash', 'Night']);
  assert.deepEqual(planReady(p, [{ planId: 4, startAt: 5, state: 'skipped' }], bus, fact, 7, 0), ['done', 'rtSkipped']);
  assert.deepEqual(planReady(p, [], () => ({ status: 'broken' }), fact, 7, 0), ['bad', 'rtBusBroken']);
  assert.deepEqual(planReady({ ...p, busId: null }, [], bus, fact, 7, 0), ['warn', 'rtNoBus']);
});

test('one day: what needs somebody, the state, and who is busy', () => {
  const now = 1_000_000_000;
  assert.deepEqual(dayNeed({ problem: { kind: 'bus', text: 'No bus' } }, now), ['rtNoBus', 'rtPickBus']);
  assert.deepEqual([{ kind: 'driver', text: 'It has no driver' }, { kind: 'missed', text: 'It did not start in time' }, { kind: 'missed', text: 'Bus 3 is on another trip' }, { kind: 'other', text: 'Rain' }].map(wrongWith), ['rtNoDriver', 'rtMissed', 'Bus 3 is on another trip', 'Rain']);
  assert.deepEqual(dayNeed({ state: 'ready', from: now - 11 * 60_000 }, now), ['rtNotStarted', 'rtSeeTrip']);
  assert.equal(dayNeed({ state: 'waiting', from: now }, now), null);
  assert.deepEqual(dayState({ state: 'running', due: now, to: now + 10 * 60_000 }, now), ['warn', 'rtLate', 10]);
  assert.deepEqual(dayState({ state: 'over', reason: 'admin' }), ['done', 'rtEndedOffice']);
  assert.deepEqual(dayCounts([{ state: 'waiting' }, { state: 'running' }, { state: 'over' }, { state: 'planned' }]), { left: 2, road: 1, done: 1 });
  assert.equal(changesToday({ runId: 3, state: 'waiting', from: now }, now), true);
  assert.equal(changesToday({ runId: 3, tripId: 9, state: 'waiting', from: now }, now), false);
  const items = [{ key: 'a', busId: 1, leaves: 0, to: 100, state: 'waiting' }, { key: 'b', busId: 1, leaves: 50, to: 150, state: 'waiting' }];
  assert.equal(busyUntil(items, items[1], 'busId', 1), 100);
  assert.equal(busyUntil(items, items[1], 'busId', 2), null);
  assert.deepEqual(weekFrom('2026-12-30'), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05']);
});

test('rules and who sees', () => {
  assert.equal(rulesFault({ kinds: [], types: null }), 'rtRulesEmpty');
  assert.equal(rulesFault({ kinds: ['parcel'], types: null, drivers: null }), '');
  assert.deepEqual(sightBody({ others: 'none', hideNew: false, people: [{ id: 1, says: 'show' }, { id: 2, says: 'hide' }] }), { others: 'none', hideNew: false, show: [1], hide: [2] });
});
