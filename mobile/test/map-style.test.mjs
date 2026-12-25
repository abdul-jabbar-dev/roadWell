// The maps show roads and the names of areas, and of no shop or business of others.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('no layer of the streets names shops or other places of others', () => {
  for (const name of ['streets', 'streets-dark']) {
    const { layers } = JSON.parse(fs.readFileSync(new URL(`../src/common/${name}.json`, import.meta.url)));
    assert.deepEqual(layers.filter((l) => l['source-layer'] === 'poi').map((l) => l.id), [], name);
    assert.ok(layers.some((l) => l['source-layer'] === 'transportation_name'), `${name} keeps the names of roads`);
    assert.ok(layers.some((l) => l['source-layer'] === 'place'), `${name} keeps the names of areas`);
  }
});
