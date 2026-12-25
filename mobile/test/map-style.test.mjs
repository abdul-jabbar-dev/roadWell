// The maps show roads, areas and the places people find their way by, and of no shop or business of others.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('the streets name important places, and no shop', () => {
  for (const name of ['streets', 'streets-dark']) {
    const { layers } = JSON.parse(fs.readFileSync(new URL(`../src/common/${name}.json`, import.meta.url)));
    const named = layers.filter((l) => l['source-layer'] === 'poi');
    assert.deepEqual(named.map((l) => l.id), ['poi-important'], name);
    const chosen = JSON.stringify(named[0].filter);
    for (const kept of ['hospital', 'school', 'college', 'railway', 'bus_station']) assert.ok(chosen.includes(`"${kept}"`), `${name} keeps ${kept}`);
    for (const gone of ['shop', 'grocery', 'restaurant', 'cafe', 'bank', 'clothing_store', 'office']) assert.ok(!chosen.includes(`"${gone}"`), `${name} names no ${gone}`);
    assert.ok(layers.some((l) => l['source-layer'] === 'transportation_name'), `${name} keeps the names of roads`);
    assert.ok(layers.some((l) => l['source-layer'] === 'place'), `${name} keeps the names of areas`);
  }
});
