import test from 'node:test';
import assert from 'node:assert/strict';
import { changes } from '../src/alerts.js';

const snap = (o = {}) => ({ buses: [{ busId: 1, name: 'Bus 1', status: 'ok', routeId: 7 }], notices: [], waitingAhead: 0, onboard: 0, mine: null, ...o });
const rider = { role: 'rider', route: 7 };

test('the first look says nothing', () => assert.deepEqual(changes(null, snap({ notices: [{ id: 1, text: 'x' }] }), rider), []));
test('a bus on my route breaking is told once', () => {
  const broke = snap({ buses: [{ busId: 1, name: 'Bus 1', status: 'broken', routeId: 7 }] });
  assert.match(changes(snap(), broke, rider)[0].title, /Bus 1 is broken/);
  assert.deepEqual(changes(broke, broke, rider), []);
});
test('another route is not my news', () => {
  const broke = snap({ buses: [{ busId: 1, name: 'Bus 1', status: 'broken', routeId: 9 }] });
  assert.deepEqual(changes(snap({ buses: [{ busId: 1, name: 'Bus 1', status: 'ok', routeId: 9 }] }), broke, rider), []);
});
test('a new notice, only for my route or for all', () => {
  const n = (route_id) => snap({ notices: [{ id: 5, text: 'Late', route_id }] });
  assert.equal(changes(snap(), n(null), rider).length, 1);
  assert.equal(changes(snap(), n(7), rider).length, 1);
  assert.equal(changes(snap(), n(8), rider).length, 0);
});
test('boarding is told when it starts', () => {
  const on = snap({ mine: { state: 'onboard', busName: 'Bus 1' } });
  assert.match(changes(snap({ mine: { state: 'waiting' } }), on, rider)[0].title, /on Bus 1/);
  assert.deepEqual(changes(on, on, rider), []);
});
test('a driver hears about riders waiting and boarding', () => {
  const out = changes(snap(), snap({ waitingAhead: 3, onboard: 2 }), { role: 'driver' });
  assert.deepEqual(out.map((x) => x.title), ['3 waiting ahead', '2 on your bus']);
  assert.deepEqual(changes(snap({ waitingAhead: 3 }), snap({ waitingAhead: 1 }), { role: 'driver' }), []);
});

test('kinds a person switched off are not told', () => {
  const broke = snap({ buses: [{ busId: 1, name: 'Bus 1', status: 'broken', routeId: 7 }], notices: [{ id: 9, text: 'x', route_id: null }], mine: { state: 'onboard', busName: 'Bus 1' } });
  const off = { ...rider, types: { problems: false, notices: false, boarding: false, started: false } };
  assert.deepEqual(changes(snap({ mine: { state: 'waiting' } }), broke, off), []);
  assert.equal(changes(snap({ mine: { state: 'waiting' } }), broke, rider).length, 3);
});
test('a bus whose driver starts is told once, for my route only', () => {
  const was = snap({ buses: [{ busId: 1, name: 'Bus 1', status: 'ok', routeId: 7, waiting: true }] });
  const now = snap({ buses: [{ busId: 1, name: 'Bus 1', status: 'ok', routeId: 7, waiting: false }] });
  assert.match(changes(was, now, rider)[0].title, /Bus 1 has started/);
  assert.deepEqual(changes(now, now, rider), []);
  assert.deepEqual(changes(was, now, { ...rider, route: 9 }), []);
});
