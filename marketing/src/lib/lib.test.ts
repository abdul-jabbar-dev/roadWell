import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advance, arrivesAt, decide, isOver, MORNING, needsYou, OFFICE, placeOf, SHIFT, statusOf, TRIPS } from './fleet.ts';
import { takeForm } from './form.ts';
import { normalPhone, readDeletion, readLead } from './lead.ts';
import { BASE_BUSES, BASE_PRICE, EXTRA_BUS, monthlyPrice, OFFER, REGULAR, taka } from './pricing.ts';
import { clock, LENGTH, minutesUntil, MY_STOP, nextStop, pointAt, STOPS, TRIP_MINUTES } from './trip.ts';

test('the road has no gaps: a small step on it is a small step on the page', () => {
  for (let d = 0; d < LENGTH; d += 1) {
    const a = pointAt(d), b = pointAt(d + 1);
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) <= 1.001, `jump at ${d}`);
  }
  assert.deepEqual([pointAt(0).x, pointAt(0).y], [170, 412]);
  assert.ok(Math.abs(pointAt(LENGTH).x - 356) < 1e-6 && Math.abs(pointAt(LENGTH).y - 412) < 1e-6);
});

test('stops are in the order of the road', () => {
  const at = STOPS.map((s) => s.at);
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
});

test('arrival counts down, adds a jam, and ends when the bus has passed', () => {
  const start = minutesUntil(MY_STOP, 0)!;
  assert.ok(start > 0 && start < TRIP_MINUTES);
  assert.equal(minutesUntil(MY_STOP, 0, 6), start + 6);
  assert.ok(minutesUntil(MY_STOP, 200)! < start);
  assert.equal(minutesUntil(MY_STOP, LENGTH), null);
  assert.equal(nextStop(0), 1);
  assert.equal(nextStop(LENGTH), STOPS.length - 1);
});

test('clock', () => {
  assert.equal(clock(7 * 60 + 5), '7:05 AM');
  assert.equal(clock(12 * 60), '12:00 PM');
  assert.equal(clock(0), '12:00 AM');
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
    assert.deepEqual(placeOf(m, i).map(Math.round), [...OFFICE], t.id);
    assert.deepEqual([...placeOf(MORNING, i)], [...t.road[0]!], t.id);
  });
});

test('buses never jump on the map', () => {
  let m = decide(MORNING, needsYou(MORNING));
  for (let n = 0; n < 400 && !isOver(m); n++) {
    const next = advance(needsYou(m) < 0 ? m : decide(m, needsYou(m)), 0.25);
    TRIPS.forEach((t, i) => { const a = placeOf(m, i), b = placeOf(next, i); assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 5, t.id); });
    m = next;
  }
  assert.ok(isOver(m));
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
