// A database that has no connection left: wait for room, but never repeat a question that may have been asked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { whenRoom } from '../src/db.pgutil.js';

const full = () => Object.assign(new Error('(EMAXCONNSESSION) max clients reached in session mode - max clients are limited to pool_size: 15'), { code: 'XX000' });
test('no connection left: it asks again until there is one', async () => {
  let n = 0;
  assert.equal(await whenRoom(async () => { if (++n < 4) throw full(); return 'answer'; }), 'answer'); assert.equal(n, 4);
});
test('it does not wait for ever', async () => {
  await assert.rejects(whenRoom(async () => { throw full(); }, 300), /max clients/);
});
test('any other error is told at once: the question may have reached the database', async () => {
  let n = 0;
  await assert.rejects(whenRoom(async () => { n++; throw Object.assign(new Error('Connection terminated unexpectedly')); }), /terminated/); assert.equal(n, 1);
});
