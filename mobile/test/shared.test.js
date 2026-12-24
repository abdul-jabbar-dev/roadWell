import fs from 'node:fs';
import { test } from 'node:test';
import { boxOf, labels, timeAt } from '../src/common/way.js';
import assert from 'node:assert/strict';
import { declutter } from '../src/common/declutter.js';
import { detours, locate, measure, piece, stopsAt, motion } from '../src/common/line.js';

const fix = (o) => ({ lat: 23.88, lng: 90.31, accuracy: 8, speed: 10, heading: 90, ts: 10_000, mocked: false, ...o });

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

test('names and pins never lie on each other; the important ones win', () => {
  const at = (id, lng, o) => ({ id, lat: 23.8, lng, w: 30, h: 30, ...o });
  const items = [at('me', 90.35, { w: 50, h: 50, must: true }), at('next', 90.3501), at('far', 90.36), at('farName', 90.36, { w: 90, h: 24, gap: 17 }), at('other', 90.3502, { must: true })];
  const out = declutter(items, { zoom: 14, bearing: 0 });
  assert.deepEqual([...out], [['me', 'on'], ['far', 'on'], ['farName', 'below'], ['other', 'on']]);
  assert.equal(declutter(items, { zoom: 20 }).size, 5); // zoomed in there is room for all
  assert.equal(declutter([at('a', 90, { lat: 23.8 }), { id: 'block', lat: 23.8, lng: 90, w: 60, h: 60, must: true }, at('n', 90, { w: 40, h: 20, gap: 17 })], { zoom: 14 }).has('n'), false);
});

test('the drawn bus follows the bend of the road and turns the short way', () => {
  const line = [[23.8, 90.4], [23.801, 90.4], [23.801, 90.401]], cum = measure(line); // north, then east
  const way = motion({ lat: 23.8005, lng: 90.4, heading: 350 }, { lat: 23.801, lng: 90.4005, heading: 90 }, line, cum);
  const half = way(0.5);
  assert.ok(Math.abs(half.lat - 23.801) < 0.0002 && Math.abs(half.lng - 90.4) < 0.0002, 'it drives round the corner, not across it');
  assert.ok(Math.abs(way(1).lng - 90.4005) < 1e-6 && Math.abs(way(1).heading - 450) < 1, 'turns right, through north');
  assert.deepEqual(motion({ lat: 23.8, lng: 90.4, heading: 0 }, { lat: 23.9, lng: 90.4, heading: 0 }, line, cum)(0.1), { lat: 23.9, lng: 90.4, heading: 0 });
});

test('the way of a trip: the time at any point of it, and labels that do not cover each other', () => {
  const points = [[23.8, 90.4, 0], [23.85, 90.4, 600_000], [23.9, 90.4, 1_800_000]];
  const half = timeAt(points, { lat: 23.825, lng: 90.4004 }, 100); assert.ok(Math.abs(half.t - 300_000) < 1000 && Math.abs(half.lng - 90.4) < 1e-9);
  assert.equal(timeAt(points, { lat: 23.825, lng: 90.41 }, 100), null);
  assert.equal(timeAt([[1, 1, 5]], { lat: 1, lng: 1 }, 100), null, 'one position is no way');
  assert.equal(timeAt([[1, 1, 5], [1, 1, 9]], { lat: 1, lng: 1 }, 100).t, 5, 'twice the same place');
  const stays = [{ lat: 23.85, lng: 90.4, t: 600_000, to: 900_000 }], far = labels({ points, stays }, { zoom: 5 }), near = labels({ points, stays }, { zoom: 13 });
  assert.ok(far.length >= 1 && far[0].to); assert.ok(near.length > far.length);
  assert.equal(labels({ points, stays }, { zoom: 13 }, [90.3, 23.89, 90.5, 23.95]).length, 1, 'only what is on the screen');
  assert.equal(labels({ points: [], stays: [] }, { zoom: 13 }).length, 0);
  assert.deepEqual(boxOf(points), [90.4, 23.8, 90.4, 23.9]);
});

test('the app and its small updates come from the same server', () => {
  const at = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8').match(/EXPO_PUBLIC_SERVER_URL \|\| '([^']+)'/)[1];
  assert.equal(at('../app.config.js'), at('../src/common/api.js'));
});

test('every picture that a screen names is in the font of the app', () => {
  const known = JSON.parse(fs.readFileSync(new URL('../src/common/icons.json', import.meta.url))), src = new URL('../src/', import.meta.url), missing = [];
  for (const file of fs.readdirSync(src, { recursive: true }).filter((f) => f.endsWith('.jsx'))) {
    const text = fs.readFileSync(new URL(file, src), 'utf8');
    for (const [, tag, plain, code] of text.matchAll(/(\bicon|<Icon name)=(?:"([^"]+)"|\{([^}]*)\})/g)) {
      for (const name of plain ? [plain] : [...code.matchAll(/(?<!=== )'([a-z-]+)'/g)].map((m) => m[1])) if (!known[name]) missing.push(`${file}: ${tag} ${name}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('a route with stops that have no place, or no stops at all, still gives a line that can be drawn', async () => {
  const { pathOf, isPlace, angle, darker } = await import('../src/common/line.js');
  assert.deepEqual(pathOf(null), []);
  assert.deepEqual(pathOf({ id: 1 }), [], 'no path and no stops');
  assert.deepEqual(pathOf({ stops: [{ lat: 1, lng: 2 }, { lat: null, lng: 3 }, { lat: 4, lng: 5, via: [[9, NaN]] }] }), [[1, 2], [4, 5]]);
  assert.deepEqual(pathOf({ path: [[1, 2], [NaN, 3], null, [4, 5]] }), [[1, 2], [4, 5]]);
  assert.deepEqual(pathOf({ path: [], stops: [{ lat: 1, lng: 2, via: [[1.5, 2.5]] }, { lat: 3, lng: 4 }] }), [[1, 2], [1.5, 2.5], [3, 4]], 'an empty road: the stops');
  assert.equal(isPlace({ lat: 1, lng: undefined }), false); assert.equal(isPlace({ lat: 0, lng: 0 }), true);
  assert.equal(angle(NaN), 0); assert.equal(angle(-1), -1);
  assert.equal(darker('#ffffff'), '#9e9e9e'); assert.equal(darker('red'), '#333333'); assert.equal(darker(null), '#333333');
});

test('a vehicle without a usable place or direction does not break the drawing', () => {
  const line = [[23.8, 90.4], [23.801, 90.4]], cum = measure(line);
  assert.deepEqual(motion({ lat: NaN, lng: 90.4, heading: 0 }, { lat: 23.8, lng: 90.4, heading: 0 }, line, cum)(0.5), { lat: 23.8, lng: 90.4, heading: 0 });
  assert.deepEqual(motion({ lat: 23.8, lng: 90.4, heading: 10 }, { lat: undefined, lng: 90.4, heading: 0 }, line, cum)(0.5), { lat: 23.8, lng: 90.4, heading: 10 });
  const p = motion({ lat: 23.8, lng: 90.4, heading: 0 }, { lat: 23.8005, lng: 90.4, heading: NaN }, line, cum)(1);
  assert.ok(Number.isFinite(p.heading) && Number.isFinite(p.lat));
  assert.equal(locate([[NaN, 1], [NaN, 2]], [0, NaN], [1, 1]), null);
  const odd = [[1, 1], [NaN, 1], [2, 2]]; // a line with a hole: no throw
  assert.doesNotThrow(() => motion({ lat: 1, lng: 1, heading: 0 }, { lat: 1.0001, lng: 1, heading: 0 }, odd, measure(odd))(0.5));
});

test('the box of a long way, and pins without a place take no room', async () => {
  const { boxOf } = await import('../src/common/way.js');
  const long = Array.from({ length: 300_000 }, (_, i) => [23 + i / 1e6, 90 + i / 1e6]);
  assert.deepEqual(boxOf([[23.8, 90.4], [NaN, 1], [23.9, 90.3]]), [90.3, 23.8, 90.4, 23.9]);
  assert.doesNotThrow(() => boxOf(long));
  const out = declutter([{ id: 'none', lat: undefined, lng: 90, w: 30, h: 30, must: true }, { id: 'a', lat: 23.8, lng: 90.4, w: 30, h: 30 }], { zoom: 14 });
  assert.deepEqual([...out.keys()], ['a']);
});

test('the days of a schedule, short and in each language', async () => {
  const { weekdaysIn } = await import('../src/common/words.js');
  assert.equal(weekdaysIn('en', '0123456'), 'Every day');
  assert.equal(weekdaysIn('en', '120'), 'Sun, Mon, Tue');
  assert.equal(weekdaysIn('en', [5, 6]), 'Fri, Sat');
  assert.equal(weekdaysIn('bn', '5'), 'শুক্র');
  assert.equal(weekdaysIn('en', null), '');
  assert.equal(weekdaysIn('hi', '06543210'), 'हर दिन');
});
