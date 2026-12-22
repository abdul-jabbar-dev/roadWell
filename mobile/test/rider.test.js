import test from 'node:test';
import assert from 'node:assert/strict';
import { advice, remindAt } from '../src/rider/advice.js';
import { around } from '../src/rider/near.js';
import { linesOf, plannedAt, samePlace } from '../src/rider/lines.js';

const stops = [{ id: 1, name: 'A', lat: 23.88, lng: 90.30 }, { id: 2, name: 'B', lat: 23.88, lng: 90.34 }, { id: 3, name: 'C', lat: 23.88, lng: 90.38 }];
const path = stops.map((s) => [s.lat, s.lng]);
const route = { id: 7, name: 'R', color: '#112233', stops, path, back: path.toReversed() };

test('the advice goes from later, to now, to run', () => {
  assert.equal(advice(1200, 5).go, false);
  assert.equal(advice(330, 5).text, 'Leave now');
  assert.match(advice(150, 5).text, /Run/);
});

test('the reminder for a closed app comes a minute before leaving, or not at all', () => {
  assert.equal(remindAt(1200, 5, 0), (1200 - 300 - 60) * 1000);
  assert.equal(remindAt(300, 5, 0), null);
});

test('a running trip replaces its route, with its own direction', () => {
  const trip = { id: 9, routeId: 7, active: true, direction: 'outgoing', routeName: 'R', color: '#112233', stops: stops.toReversed(), path: null };
  const { lines, lineOf } = linesOf([route], [trip, { ...trip, id: 8, active: false }]);
  assert.deepEqual(lines.map((l) => l.key), ['trip-9']);
  assert.deepEqual(lines[0].path, route.back);
  assert.equal(lineOf({ trip: { id: 9 } }).key, 'trip-9');
  assert.equal(lineOf({ routeId: 7 }).key, 'route-7');
});

test('the bus passes the road in front of you between the times of two stops', () => {
  const bus = { busId: 1, routeId: 7, online: true, lat: 23.88, lng: 90.30, etas: [{ stopId: 2, seconds: 600 }, { stopId: 3, seconds: 1200 }] };
  const [near] = around({ lat: 23.881, lng: 90.32 }, linesOf([route], []).lines, [bus]);
  assert.ok(Math.abs(near.atRoad.seconds - 300) < 10);
  assert.ok(near.roadWalk > 90 && near.roadWalk < 130);
});

test('the next planned time skips what is over', () => {
  const trips = [{ routeName: 'R', stops: [{ id: 2, at: 100 }] }, { routeName: 'Q', stops: [{ id: 2, at: 900 }] }];
  assert.deepEqual(plannedAt(trips, new Set([2]), 500), { at: 900, route: 'Q' });
  assert.equal(plannedAt(trips, new Set([2]), 1000), null);
});

test('no array functions that the phone engine (Hermes) does not have', async () => {
  const { readdirSync, readFileSync } = await import('node:fs');
  const src = new URL('../src/', import.meta.url);
  for (const f of readdirSync(src, { recursive: true }).filter((x) => /\.jsx?$/.test(x))) {
    assert.doesNotMatch(readFileSync(new URL(f, src), 'utf8'), /\.(toSorted|toReversed|toSpliced)\(/, f);
  }
});

test('the same place on another route counts as my stop', () => {
  const other = { ...route, id: 8, stops: [{ id: 11, lat: 23.8803, lng: 90.3801 }, { id: 12, lat: 23.9, lng: 90.3 }] };
  assert.deepEqual([...samePlace(stops[2], [route, other])], [3, 11]);
  assert.equal(samePlace(undefined, [route]).size, 0);
});
