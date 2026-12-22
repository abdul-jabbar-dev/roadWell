import test from 'node:test';
import assert from 'node:assert/strict';
import { around } from '../src/rider/near.js';

const stops = [{ id: 1, name: 'A', lat: 23.90, lng: 90.40 }, { id: 2, name: 'B', lat: 23.91, lng: 90.40 }];
const trip = { key: 'trip-9', id: 3, tripId: 9, name: 'Other road', color: '#0a0', stops: stops.map((s) => ({ ...s, at: 1 })) }; // planned times already past

test('a trip whose driver has not started yet can still be caught', () => {
  const waiting = { busId: 4, trip: { id: 9 }, waiting: true, online: false, lat: 23.90, lng: 90.40, etas: [] };
  const [r] = around({ lat: 23.905, lng: 90.401 }, [trip], [waiting], 1_000);
  assert.equal(r.notStarted, true);
  assert.equal(r.planned, null, 'its planned times have passed, but it has not started');
});

test('without such a bus the trip is not counted as coming', () => {
  const [r] = around({ lat: 23.905, lng: 90.401 }, [trip], [], 1_000);
  assert.equal(r.notStarted, false);
});

test('at the university only rides that leave it are listed; elsewhere only rides to it', () => {
  const to = { key: 'a', id: 1, name: 'To campus', color: '#0a0', direction: 'incoming', stops };
  const from = { key: 'b', id: 1, name: 'From campus', color: '#0a0', direction: 'outgoing', stops };
  const campus = { lat: 23.8779, lng: 90.3124 }, away = { lat: 23.905, lng: 90.401 };
  assert.deepEqual(around(campus, [to, from], []).map((e) => e.name), ['From campus']);
  assert.deepEqual(around(away, [to, from], []).map((e) => e.name), ['To campus']);
  assert.equal(around(campus, [to], []).length, 1, 'when nothing leaves the campus, the others still show');
});
