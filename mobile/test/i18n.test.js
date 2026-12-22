import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import BN from '../src/bn.js';
import { t, setLang, digits } from '../src/i18n.js';
import { fmtTime, fmtEta, fmtDelay, fmtMetres, ago } from '../src/format.js';
import { notFree } from '../src/ride.js';

const src = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
const files = ['Driver.jsx', 'Ride.jsx', 'Schedule.jsx', 'Riders.jsx', 'Account.jsx', 'Login.jsx', 'App.jsx', 'alerts.js', 'tracking.js', 'ride.js'];
// Texts made in a loop or by a table, so they are not written inside t('…'): listed here.
const TABLES = ['My ride', 'Schedule', 'Account', 'Traffic jam', 'Running late', 'Accident', 'To university', 'From university', 'Empty', 'Seats free', 'Full', 'Broken', 'Nobody on board', 'Still room to sit', 'No more seats', 'Cannot go on',
  'Show {n} bus not free', 'Show {n} buses not free', 'Hide {n} bus not free', 'Hide {n} buses not free', 'Cannot reach the server.', 'Cannot reach the server. Trying again…', 'Cannot reach the server. Check your internet connection.', 'No internet. Trying again…', 'Stopped',
  'Your login has expired. Please log in again.', 'Location permission is needed. Allow it for MIU Driver in the phone settings.', 'Choose "Precise" location for MIU Driver in the phone settings.', 'Turn on Location (GPS) on this phone.', 'Invalid login credentials',
  'This app is for drivers. Ask the admin to make your account a driver.', 'Notice · {route}', 'Notice from the university'];

test('every text the driver app shows has a Bangla version', () => {
  const used = new Set(TABLES);
  for (const f of files) for (const m of src(f).matchAll(/\bt(?:r)?\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g)) used.add((m[1] ?? m[2]).replace(/\\'/g, "'"));
  const missing = [...used].filter((k) => !(k in BN));
  assert.deepEqual(missing, []);
});
test('{names} in a text are the same in both languages', () => {
  const names = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join();
  for (const [en, bn] of Object.entries(BN)) assert.equal(names(bn), names(en), en);
});
test('the dictionary has no repeated key', () => {
  const keys = [...src('bn.js').matchAll(/^\s{2}'((?:[^'\\]|\\.)*)':/gm)].map((m) => m[1]);
  assert.equal(keys.length, new Set(keys).size);
});

test('English is unchanged, Bangla gets Bangla digits and words', () => {
  setLang('en');
  assert.equal(t('{n} waiting', { n: 3 }), '3 waiting');
  assert.equal(fmtEta(300), '5 min');
  assert.equal(fmtTime(new Date(2026, 0, 1, 13, 5).getTime()), '1:05 PM');
  assert.equal(fmtMetres(1250), '1.3 km');
  assert.equal(notFree({ status: 'broken' }), 'Broken');
  setLang('bn');
  assert.equal(t('{n} waiting', { n: 3 }), '৩ জন অপেক্ষায়');
  assert.equal(t('Not a known text 5'), 'Not a known text ৫'); // unknown: English words, still Bangla digits
  assert.equal(fmtEta(300), '৫ মিনিট');
  assert.equal(fmtEta(30), 'এখন');
  assert.equal(fmtEta(3900), '১ ঘণ্টা ৫ মিনিট');
  assert.equal(fmtDelay(600), '১০ মিনিট দেরি');
  assert.equal(fmtTime(new Date(2026, 0, 1, 13, 5).getTime()), 'দুপুর ১:০৫');
  assert.equal(fmtTime(new Date(2026, 0, 1, 8, 30).getTime()), 'সকাল ৮:৩০');
  assert.equal(fmtMetres(250), '২৫০ মি.');
  assert.equal(ago(5 * 60_000), '৫ মিনিট আগে');
  assert.equal(notFree({ status: 'ok', trip: { driverName: 'Rahim' } }), 'Rahim-এর সাথে');
  assert.equal(digits(42), '৪২');
  setLang('en');
  assert.equal(digits(42), 42);
});
test('a name that comes from the server keeps its digits', () => {
  setLang('bn');
  assert.equal(t('With {name}', { name: 'Driver 7' }), 'Driver 7-এর সাথে');
  setLang('en');
});
