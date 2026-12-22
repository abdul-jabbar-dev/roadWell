import test from 'node:test';
import assert from 'node:assert/strict';

import { glide, retarget } from '../src/glideMath.js';

test('moves from the old place to the new one over time', () => {
  const g = retarget(null, { lat: 23.0, lng: 90.0 }, 0);
  const g2 = retarget({ ...g, seen: 0 }, { lat: 23.0002, lng: 90.0 }, 1000);
  assert.equal(glide(g2, 1000).lat, 23.0);
  assert.ok(glide(g2, 1500).lat > 23.0 && glide(g2, 1500).lat < 23.0002);
  assert.equal(glide(g2, 3000).lat, 23.0002);
  assert.equal(glide(g2, 3000).done, true);
});
test('a far jump does not drive across the map', () => {
  const g = retarget(null, { lat: 23.0, lng: 90.0 }, 0);
  const g2 = retarget({ ...g, seen: 0 }, { lat: 23.1, lng: 90.0 }, 1000);
  assert.equal(glide(g2, 1000).lat, 23.1);
});
