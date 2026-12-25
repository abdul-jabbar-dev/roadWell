import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advance, arrivesAt, decide, isOver, MORNING, needsYou, OFFICE, placeOf, SHIFT, statusOf, TRIPS } from './fleet.ts';
import { clock } from './clock.ts';
import { answerFor } from './country.ts';
import { takeForm } from './form.ts';
import { normalPhone, readDeletion, readLead } from './lead.ts';
import { BASE_BUSES, BASE_PRICE, EXTRA_BUS, monthlyPrice, OFFER, REGULAR, taka } from './pricing.ts';
import { advise, along, before, GAP, minutesLeft, MY_STOP, ROUTE, STOPS, warp } from './city.ts';

test('the road has no gaps: a small step on it is a small step on the map', () => {
  for (let t = 0; t < 1; t += 0.001) {
    const a = along(ROUTE, t), b = along(ROUTE, t + 0.001);
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 6, `jump at ${t}`);
  }
  assert.deepEqual([along(ROUTE, 0).x, along(ROUTE, 0).y], [...ROUTE.points[0]!]);
  const end = along(ROUTE, 1), last = ROUTE.points.at(-1)!;
  assert.ok(Math.hypot(end.x - last[0], end.y - last[1]) < 1e-6);
});

test('stops are in the order of the road, and lie on it', () => {
  const at = STOPS.map((s) => s.at);
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
  const p = along(ROUTE, MY_STOP), q = warp([930, 650]);
  assert.ok(Math.hypot(p.x - q[0], p.y - q[1]) < 1e-6);
});

test('the minutes count down to the stop, then start again with the next bus', () => {
  assert.equal(minutesLeft(before(6)), 6);
  assert.equal(minutesLeft(MY_STOP), 0);
  assert.equal(minutesLeft(MY_STOP + 0.01), 19);
  assert.equal(minutesLeft(MY_STOP + GAP), 0);
  let last = 19;
  for (let t = MY_STOP + 0.01; t < MY_STOP + GAP; t += 0.002) { const left = minutesLeft(t); assert.ok(left <= last && left >= 0, String(t)); last = left; }
  assert.deepEqual(advise(12), { say: 'wait', inMinutes: 6 });
  assert.deepEqual([6, 4, 3, 1, 0].map((n) => advise(n).say), ['go', 'go', 'close', 'close', 'here']);
});

test('price: the plan covers the first buses, and each one after them costs the same', () => {
  assert.equal(monthlyPrice(1), BASE_PRICE);
  assert.equal(monthlyPrice(BASE_BUSES), BASE_PRICE);
  assert.equal(monthlyPrice(BASE_BUSES + 1), BASE_PRICE + EXTRA_BUS);
  assert.equal(monthlyPrice(BASE_BUSES + 10), BASE_PRICE + 10 * EXTRA_BUS);
  assert.equal(monthlyPrice(Number.NaN), BASE_PRICE);
  assert.equal(monthlyPrice(10, REGULAR), 4500);
  if (OFFER) for (const n of [1, 6, 7, 60]) assert.ok(monthlyPrice(n) < monthlyPrice(n, REGULAR), 'an offer must be cheaper');
  assert.equal(taka(120000), '৳1,20,000');
});

test('phone numbers', () => {
  assert.equal(normalPhone('01712-345678'), '+8801712345678');
  assert.equal(normalPhone('+880 1712 345678'), '+8801712345678');
  assert.equal(normalPhone('+919876543210'), '+919876543210');
  for (const bad of ['', '12345', '01212345678', '+88017123', 'call me']) assert.equal(normalPhone(bad), null, bad);
});

test('a lead without the needed parts says what is missing', () => {
  const { errors } = readLead(new FormData());
  assert.deepEqual(Object.keys(errors), ['name', 'organization', 'phone']);
  const form = new FormData();
  form.set('name', 'Karim'); form.set('organization', 'Demo'); form.set('phone', '01712345678');
  assert.deepEqual(readLead(form).errors, {});
});

test('the form is passed on, and only from this site', async (t) => {
  const got: { kind: string; text: string }[] = [];
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async (_: string, init: RequestInit) => { got.push(JSON.parse(String(init.body))); return new Response(null, { status: 200 }); });
  const ask = (fields: Record<string, string>, origin = 'https://routewell.test', webhook: string | undefined = 'https://hook.test') => {
    const body = new FormData();
    for (const [k, v] of Object.entries(fields)) body.set(k, v);
    return takeForm(new Request('https://routewell.test/api/form', { method: 'POST', body, headers: { origin } }), webhook).then((r) => r.status);
  };
  const lead = { kind: 'lead', name: 'Karim', organization: 'Demo', phone: '01712345678' };
  assert.equal(await ask(lead, 'https://elsewhere.test'), 403);
  assert.equal(await ask({ ...lead, phone: '1' }), 422);
  assert.equal(await ask({ ...lead, website: 'x' }), 204);
  assert.equal(await ask(lead, undefined, ''), 502);
  assert.equal(got.length, 0);
  assert.equal(await ask(lead), 204);
  assert.equal(await ask({ kind: 'delete', email: 'karim@example.com' }), 204);
  assert.deepEqual(got.map((g) => g.kind), ['lead', 'delete']);
  assert.match(got[0]!.text, /Karim.*\+8801712345678/);
});

test('a request to delete needs the email, and the data when it is not the whole account', () => {
  const form = new FormData();
  assert.deepEqual(Object.keys(readDeletion(form).errors), ['email']);
  form.set('email', 'karim@example.com');
  assert.deepEqual(readDeletion(form).errors, {});
  form.set('scope', 'data');
  assert.deepEqual(Object.keys(readDeletion(form).errors), ['message']);
});

test('one address, the language of the country, unless the visitor chose one', () => {
  const at = (path: string, country?: string, cookie: string | null = null) => answerFor(new URL(path, 'https://routewell.test'), country, cookie);
  assert.equal(at('/pricing', 'BD').file, '/bn/pricing');
  assert.equal(at('/', 'BD').file, '/bn');
  assert.equal(at('/pricing', 'GB').file, '/pricing');
  assert.equal(at('/pricing').file, '/pricing');
  assert.equal(at('/pricing', 'BD', 'a=1; lang=en').file, '/pricing');
  assert.equal(at('/industries/education', 'GB', 'lang=bn').file, '/bn/industries/education');
  assert.deepEqual(at('/blog', 'BD'), {});
  assert.deepEqual(at('/platform.txt', 'BD'), {});
  assert.equal(at('/pricing?lang=en&x=1', 'BD').go, '/pricing?x=1');
  assert.equal(at('/bn/pricing?lang=en', 'BD').go, '/pricing');
  assert.equal(at('/blog?lang=bn', 'GB').go, '/');
  assert.equal(at('/bn//evil.example?lang=en').go, '/evil.example');
  assert.match(at('/bn/about', 'GB').cookie!, /^lang=bn;/);
});

test('clock', () => {
  assert.equal(clock(7 * 60 + 5), '7:05 AM');
  assert.equal(clock(12 * 60), '12:00 PM');
  assert.equal(clock(0), '12:00 AM');
});

test('the morning waits for the office twice, and all buses come before the shift', () => {
  assert.equal(TRIPS[needsYou(MORNING)]!.id, 'narayanganj');
  assert.equal(advance(MORNING, 60).now, MORNING.now); // the clock stands still
  let m = advance(decide(MORNING, needsYou(MORNING)), 999);
  const broken = needsYou(m);
  assert.equal(TRIPS[broken]!.id, 'motijheel');
  assert.equal(statusOf(m, broken), 'broken');
  assert.equal(arrivesAt(m, broken), null);
  m = decide(m, broken);
  assert.equal(statusOf(m, broken), 'changing');
  m = advance(m, 999);
  assert.ok(isOver(m));
  TRIPS.forEach((t, i) => {
    assert.ok(arrivesAt(m, i)! <= SHIFT, t.id);
    const end = placeOf(m, i), start = placeOf(MORNING, i), first = warp(t.road[0]!);
    assert.ok(Math.hypot(end.x - OFFICE.x, end.y - OFFICE.y) < 1e-6, t.id);
    assert.ok(Math.hypot(start.x - first[0], start.y - first[1]) < 1e-6, t.id);
  });
});

test('buses never jump on the map', () => {
  let m = decide(MORNING, needsYou(MORNING));
  for (let n = 0; n < 400 && !isOver(m); n++) {
    const next = advance(needsYou(m) < 0 ? m : decide(m, needsYou(m)), 0.25);
    TRIPS.forEach((t, i) => { const a = placeOf(m, i), b = placeOf(next, i); assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 12, t.id); });
    m = next;
  }
  assert.ok(isOver(m));
});
