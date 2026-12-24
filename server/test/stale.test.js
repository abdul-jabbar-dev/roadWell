// A trip that nobody ended ends by itself only when the checks show that it is over, never when it is only late.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { overWhy } from '../src/stale.js';

const MIN = 60_000, HOUR = 60 * MIN;
test('a late trip goes on; one that is over ends, with the reason', () => {
  assert.equal(overWhy({ begun: true, over: 30 * MIN, silent: 5 * HOUR, stood: 5 * HOUR }), null, 'half an hour late is only late');
  assert.equal(overWhy({ begun: true, over: 3 * HOUR, silent: 10_000, stood: 10 * MIN }), null, 'still driving');
  assert.equal(overWhy({ begun: true, over: 90 * MIN, silent: 2 * HOUR, stood: 2 * HOUR }), null, 'silent, but a phone without internet may still be driving');
  assert.equal(overWhy({ begun: true, over: 3 * HOUR, silent: 2 * HOUR, stood: 2 * HOUR }), 'silent');
  assert.equal(overWhy({ begun: true, over: 90 * MIN, silent: 2 * HOUR, stood: 2 * HOUR }, true), 'silent', 'sooner when the next run waits');
  // The case that was seen: the app left on, sending the same place, long after the trip's time.
  assert.equal(overWhy({ begun: true, over: 90 * MIN, silent: 20_000, stood: 50 * MIN }), 'parked');
  assert.equal(overWhy({ begun: true, over: 40 * MIN, silent: 20_000, stood: 50 * MIN }), null);
  assert.equal(overWhy({ begun: false, over: 3 * HOUR, silent: 3 * HOUR, stood: 3 * HOUR }), 'idle');
  assert.equal(overWhy({ begun: false, over: 45 * MIN, silent: 3 * HOUR, stood: 3 * HOUR }, true), 'idle');
  assert.equal(overWhy({ begun: false, over: 45 * MIN, silent: 3 * HOUR, stood: 3 * HOUR }), null);
});
