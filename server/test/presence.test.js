import test from 'node:test';
import assert from 'node:assert/strict';
import { presenceOf, activity } from '../../web/src/presence.js';

const trip = { id: 7, driverName: 'Rahim' };
const bus = (more = {}) => ({ busId: 1, name: 'Bus 2', online: true, waiting: false, paused: false, link: null, trip, ...more });

test('what a driver is now, in one word', () => {
  const key = (more) => presenceOf(bus(more)).key;
  assert.equal(key(), 'online');
  assert.equal(key({ waiting: true, online: false }), 'idle');
  assert.equal(key({ paused: true }), 'paused');
  assert.equal(key({ link: { kind: 'net' } }), 'offline');
  assert.equal(key({ link: { kind: 'gps' } }), 'nogps');
  assert.equal(key({ online: false }), 'offline');
});

test('activity: each change of a ride is told once, and what was already so when the page opened is not', () => {
  const seen = new Map();
  const after = (more) => activity(seen, [bus(more)], 1000).map((e) => e.text);
  assert.deepEqual(after({ waiting: true, online: false }), []);
  assert.deepEqual(after(), ['started the ride']);
  assert.deepEqual(after(), []);
  assert.deepEqual(after({ link: { kind: 'net' } }), ['went offline']);
  assert.deepEqual(after(), ['is back online']);
  assert.deepEqual(after({ link: { kind: 'gps' } }), ['lost the location']);
  assert.deepEqual(after({ paused: true }), ['paused the ride']);
  const [ended] = activity(seen, [bus({ trip: null })], 2000);
  assert.deepEqual([ended.text, ended.driver, ended.at, ended.busId], ['ended the ride', 'Rahim', 2000, 1]);
  assert.deepEqual(after({ trip: { id: 8, driverName: 'Karim' } }), ['started the ride']);
  assert.deepEqual(activity(seen, [], 3000).map((e) => e.text), ['ended the ride'], 'a vehicle from outside is gone with its trip');
  assert.deepEqual(activity(new Map(), [bus()], 1000), []);
});
