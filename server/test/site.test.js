import { test } from 'node:test';
import assert from 'node:assert/strict';
import { siteOf } from '../src/site.js';

test('email links lead to the address each server is given', () => {
  assert.equal(siteOf({ PUBLIC_URL: 'https://routewell.example.com' }), 'https://routewell.example.com');
  assert.equal(siteOf({ PUBLIC_URL: ' https://routewell.example.com/login/ ' }), 'https://routewell.example.com', 'path and slash are dropped');
  assert.equal(siteOf({ RENDER_EXTERNAL_URL: 'https://routewell-7h8z.onrender.com' }), 'https://routewell-7h8z.onrender.com', 'Render says its own');
  assert.equal(siteOf({ PUBLIC_URL: 'https://a.example.com', RENDER_EXTERNAL_URL: 'https://b.onrender.com' }), 'https://a.example.com', 'PUBLIC_URL wins');
  assert.equal(siteOf({}), null, 'none: the page uses its own address');
  assert.throws(() => siteOf({ PUBLIC_URL: 'routewell.example.com' }), /not an address/);
  assert.throws(() => siteOf({ PUBLIC_URL: 'javascript:alert(1)' }), /https/);
});
