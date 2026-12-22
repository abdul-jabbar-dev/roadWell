import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reject, refine, toFix, metres } from '../src/gps.js';
import { declutter } from '../src/declutter.js';
import { createOutbox } from '../src/outbox.js';
import { detours, locate, measure, piece, stopsAt, motion } from '../src/line.js';
import { nearestBus, notFree, settle, turn, usualDirection } from '../src/ride.js';
import { directionAt } from '../src/campus.js';

const fix = (o) => ({ lat: 23.88, lng: 90.31, accuracy: 8, speed: 10, heading: 90, ts: 10_000, mocked: false, ...o });

test('rough, fake, old and jumping positions are refused', () => {
  const prev = fix({});
  assert.equal(reject(fix({ accuracy: 25_000 })), 'rough');
  assert.equal(reject(fix({ accuracy: null })), 'rough');
  assert.equal(reject(fix({ mocked: true })), 'fake');
  assert.equal(reject(fix({}), prev), 'old');
  assert.equal(reject(fix({ ts: 12_000, lat: 23.90 }), prev), 'jump'); // 2 km in 2 s
  assert.equal(reject(fix({ ts: 12_000, lat: 23.8802 }), prev), null);
  assert.equal(reject(fix({ ts: 50_000, lat: 23.90 }), prev), null); // after a long gap
});

test('a parked bus is steadied, a moving one is left alone', () => {
  const prev = fix({ speed: 0 });
  const wander = refine(fix({ ts: 12_000, speed: 0, lat: 23.88004, heading: 200 }), prev);
  assert.ok(metres(prev, wander) < metres(prev, fix({ lat: 23.88004 })));
  assert.equal(wander.heading, 90);
  assert.equal(refine(fix({ ts: 12_000, lat: 23.88004 }), prev).lat, 23.88004);
});

test('negative speed and heading from Android mean unknown', () => {
  const f = toFix({ coords: { latitude: 1, longitude: 2, accuracy: 5, speed: -1, heading: -1 }, timestamp: 3 });
  assert.deepEqual([f.speed, f.heading], [null, null]);
});

test('the position on the route, its stops and the driven piece', () => {
  const line = [[0, 0], [0, 0.01], [0, 0.02], [0, 0.03]], cum = measure(line); // 1113 m each
  const here = locate(line, cum, [0.0001, 0.015]);
  assert.ok(Math.abs(here.at - 1670) < 1 && Math.abs(here.off - 11.1) < 0.2);
  assert.deepEqual(here.point, [0, 0.015]);
  const done = piece(line, cum, 0, here.at);
  assert.equal(done.length, 3);
  assert.ok(Math.abs(done.at(-1)[1] - 0.015) < 1e-9);
  assert.equal(piece(line, cum, 500, 400), null);
  assert.deepEqual(stopsAt(line, cum, [{ lat: 0, lng: 0 }, { lat: 0, lng: 0.02 }]).map(Math.round), [0, 2226]);
});

test('on a road driven out and back, the bus stays on the part it is on', () => {
  const line = [[0, 0], [0, 0.05], [0.00005, 0]], cum = measure(line);
  const back = locate(line, cum, [0.00002, 0.02], { near: cum[1] + 3000 });
  assert.ok(back.at > cum[1]);
  assert.ok(locate(line, cum, [0.00002, 0.02], { near: 2000 }).at < cum[1]);
});

test('only the parts that left the route are detours', () => {
  const line = [[0, 0], [0, 0.03]], cum = measure(line);
  const trail = [[0.0001, 0], [0.001, 0.01], [0.001, 0.011], [0.0001, 0.02], [0.001, 0.025]];
  assert.deepEqual(detours(line, cum, trail, 40), [[[0.001, 0.01], [0.001, 0.011]]]);
});

test('the nearest bus counts only within 1 km and when live', () => {
  const me = { lat: 0, lng: 0 }, bus = (lng, o) => ({ lat: 0, lng, online: true, ...o });
  assert.equal(nearestBus(me, [bus(0.02)], metres), null);
  assert.equal(nearestBus(me, [bus(0.001, { online: false }), bus(0.008), bus(0.005, { name: 'B' })], metres).bus.name, 'B');
});

test('the panel rests at the closest place, or the next one when flicked', () => {
  const tops = [0, 300, 600];
  assert.equal(settle(tops, 280, 0), 1);
  assert.equal(settle(tops, 560, -1), 1);
  assert.equal(settle(tops, 320, 1), 2);
  assert.equal(settle(tops, 10, -1), 0);
});

test('only a working bus that nobody drives can be chosen', () => {
  const bus = { status: null, trip: null, online: false, driverId: 9 };
  assert.equal(notFree(bus, 2), null);
  assert.equal(notFree({ ...bus, online: true }, 2), 'In use');
  assert.equal(notFree({ ...bus, online: true, driverId: 2 }, 2), null);
  assert.equal(notFree({ ...bus, trip: { driverName: 'Karim' } }, 2), 'With Karim');
  assert.equal(notFree({ ...bus, status: 'broken' }, 2), 'Broken');
});

test('the bus turns the short way round; mornings go to the university', () => {
  assert.equal(turn(350, 10), 20);
  assert.equal(turn(10, 350), -20);
  assert.equal(usualDirection(new Date(2026, 0, 5, 7)), 'incoming');
  assert.equal(usualDirection(new Date(2026, 0, 5, 16)), 'outgoing');
});

test('at the university the ride leaves it; elsewhere it goes to it, whatever the hour', () => {
  const campus = { lat: 23.8779, lng: 90.3124 }, away = { lat: 23.8103, lng: 90.4125 };
  assert.equal(usualDirection(new Date(2026, 0, 5, 7), campus), 'outgoing');
  assert.equal(usualDirection(new Date(2026, 0, 5, 16), away), 'incoming');
  assert.equal(directionAt({ lat: 23.9, lng: 90.3124 }), 'incoming'); // 2.4 km north: not on the campus
});

test('names and pins never lie on each other; the important ones win', () => {
  const at = (id, lng, o) => ({ id, lat: 23.8, lng, w: 30, h: 30, ...o });
  const items = [at('me', 90.35, { w: 50, h: 50, must: true }), at('next', 90.3501), at('far', 90.36), at('farName', 90.36, { w: 90, h: 24, gap: 17 }), at('other', 90.3502, { must: true })];
  const out = declutter(items, { zoom: 14, bearing: 0 });
  assert.deepEqual([...out], [['me', 'on'], ['far', 'on'], ['farName', 'below'], ['other', 'on']]);
  assert.equal(declutter(items, { zoom: 20 }).size, 5); // zoomed in there is room for all
  assert.equal(declutter([at('a', 90, { lat: 23.8 }), { id: 'block', lat: 23.8, lng: 90, w: 60, h: 60, must: true }, at('n', 90, { w: 40, h: 20, gap: 17 })], { zoom: 14 }).has('n'), false);
});

const memory = (post, extra) => {
  let file = [];
  const make = () => createOutbox({ read: () => file, write: (x) => { file = x; }, post, ...extra });
  return { make, file: () => file };
};

test('nothing is lost without internet: it is sent later, in order, also after the app restarts', async () => {
  let online = false;
  const got = [], m = memory(async ({ items }) => { if (!online) throw Object.assign(new Error('offline'), { status: 0 }); got.push(...items); return {}; });
  const first = m.make();
  for (let i = 0; i < 450; i++) first.add({ i });
  await first.flush();
  assert.equal(m.file().length, 450);
  online = true;
  await m.make().flush(); // a new start of the app reads the same file
  assert.equal(m.file().length, 0);
  assert.deepEqual(got.map((x) => x.i), [...Array(450).keys()]);
});

test('a hanging request does not block; a malformed batch is dropped, a server error keeps it', async () => {
  let clock = 0, status = 500;
  const calls = [];
  const m = memory((body, signal) => { calls.push(signal); return clock === 0 ? new Promise(() => {}) : Promise.reject(Object.assign(new Error('x'), { status })); }, { now: () => clock });
  const box = m.make();
  box.add({ i: 1 });
  box.flush();
  clock = 20_000;
  await box.flush();
  assert.equal(calls[0].aborted, true);
  assert.equal(m.file().length, 1);
  status = 400;
  await box.flush();
  assert.equal(m.file().length, 0);
});

test('the drawn bus follows the bend of the road and turns the short way', () => {
  const line = [[23.8, 90.4], [23.801, 90.4], [23.801, 90.401]], cum = measure(line); // north, then east
  const way = motion({ lat: 23.8005, lng: 90.4, heading: 350 }, { lat: 23.801, lng: 90.4005, heading: 90 }, line, cum);
  const half = way(0.5);
  assert.ok(Math.abs(half.lat - 23.801) < 0.0002 && Math.abs(half.lng - 90.4) < 0.0002, 'it drives round the corner, not across it');
  assert.ok(Math.abs(way(1).lng - 90.4005) < 1e-6 && Math.abs(way(1).heading - 450) < 1, 'turns right, through north');
  assert.deepEqual(motion({ lat: 23.8, lng: 90.4, heading: 0 }, { lat: 23.9, lng: 90.4, heading: 0 }, line, cum)(0.1), { lat: 23.9, lng: 90.4, heading: 0 });
});
