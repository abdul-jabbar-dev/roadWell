// The filter of the web pages for GPS readings that cannot be right.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isGoodFix } from '../../web/src/accuracy.js';

const at = (lat, accuracy = 10) => ({ lat, lng: 90.4, accuracy });
/** Runs readings, one a second, as the pages do. Returns those that were used. */
const run = (list) => { let prev = null; return list.filter((lat, i) => { const good = isGoodFix(at(lat), prev, i * 1000); if (good) prev = { fix: at(lat), at: i * 1000 }; return good; }); };

test('one jump is skipped', () => assert.deepEqual(run([23.8, 23.8001, 23.82, 23.8002]), [23.8, 23.8001, 23.8002]));
test('when the first reading was the jump, the right place wins soon, also when the same jump comes back', () => {
  assert.deepEqual(run([23.82, 23.8, 23.82, 23.8001, 23.8002, 23.8003, 23.8004, 23.82, 23.8005]), [23.82, 23.82, 23.8003, 23.8004, 23.8005]);
});
test('jumps to different places are never believed', () => assert.deepEqual(run([23.8, 23.9, 23.7, 23.95, 23.65, 23.8001]), [23.8, 23.8001]));
