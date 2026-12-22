import { test } from 'node:test';
import assert from 'node:assert/strict';
import { palette, contrast } from '../src/palette.js';

// Words must be readable on what they are written on, in both apps and both looks.
const PAIRS = [
  ['text', 'bg'], ['text', 'card'], ['muted', 'card'], ['muted', 'bg'], ['dark', 'card'], ['dark', 'soft'], ['dark', 'tint'], ['accent', 'card'], ['accent', 'bg'],
  ['onBrand', 'brand'], ['okText', 'okBg'], ['warnText', 'warnBg'], ['badText', 'badBg'], ['offText', 'offBg'], ['bad', 'card'], ['text', 'soft'],
];
for (const app of ['driver', 'student']) {
  for (const mode of ['light', 'dark']) {
    test(`${app} ${mode}: readable colours`, () => {
      const p = palette(app, mode);
      const weak = PAIRS.map(([a, b]) => [a, b, contrast(p[a], p[b])]).filter(([, , r]) => r < 4.5).map(([a, b, r]) => `${a} on ${b}: ${r.toFixed(1)}`);
      assert.deepEqual(weak, []);
    });
  }
}
test('white words stay readable on the fixed fills', () => {
  const p = palette('driver', 'dark');
  assert.ok(contrast('#ffffff', p.deep) >= 7 && contrast('#ffffff', p.go) >= 4.5);
});
test('the two looks differ and have the same keys', () => {
  const l = palette('driver', 'light'), d = palette('driver', 'dark');
  assert.deepEqual(Object.keys(l).sort(), Object.keys(d).sort());
  assert.notEqual(l.bg, d.bg);
});
