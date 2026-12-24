import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFilter, createTrail, metres, toFix } from '../src/driver/gps.js';
import { createUplink } from '../src/driver/uplink/index.js';
import { createOutbox } from '../src/driver/uplink/outbox.js';
import { due, packed } from '../src/driver/uplink/packets.js';
import { createReceipts } from '../src/driver/uplink/receipts.js';
import { createDutyQueue } from '../src/driver/dutyQueue.js';
import { allWords, awayIn, dayIn, LANGS, numberIn, plainDigits, say, takaIn, timeIn, troubleOf, wordsOf } from '../src/driver/words.js';
import { byPhone, byStop, counted, marked, seated, sortParcels } from '../src/driver/sums.js';

const at = (o = {}) => ({ lat: 23.8, lng: 90.4, accuracy: 8, speed: 10, heading: 90, ts: 10_000, mocked: false, ...o });

test('rough, fake, old and jumping readings are not used', () => {
  const f = createFilter();
  assert.equal(f.take(at({ accuracy: 900 })).why, 'rough'); assert.equal(f.take(at({ accuracy: null })).why, 'rough'); assert.equal(f.take(at({ mocked: true })).why, 'fake');
  assert.ok(f.take(at()).fix);
  assert.equal(f.take(at()).why, 'old');
  assert.equal(f.take(at({ ts: 12_000, lat: 23.83 })).why, 'jump'); // 3 km in 2 s
  assert.ok(f.take(at({ ts: 14_000, lat: 23.8002 })).fix, 'and back where it was');
});
test('when the first reading was the wrong one, three that agree put it right', () => {
  const f = createFilter(); f.take(at());
  const there = [12, 14, 16].map((s, i) => f.take(at({ ts: s * 1000, lat: 23.9 + i * 0.0002 })));
  assert.deepEqual(there.map((r) => r.why ?? 'used'), ['jump', 'jump', 'used']);
});
test('a long time without a place is told, and the next one may be anywhere', () => {
  const f = createFilter(); f.take(at());
  const r = f.take(at({ ts: 100_000, lat: 23.9 })); assert.equal(r.gap, 90_000); assert.ok(r.fix);
});
test('a parked vehicle stands still on the map and keeps its direction', () => {
  const f = createFilter(); f.take(at({ speed: 0 }));
  const { fix } = f.take(at({ ts: 12_000, speed: 0, heading: 200, lat: 23.80004 }));
  assert.ok(metres({ lat: 23.8, lng: 90.4 }, fix) < 4); assert.equal(fix.heading, 90);
});
test('sent often while driving, seldom while standing', () => {
  const sent = at();
  assert.equal(due(at({ ts: 11_000 }), sent), false); assert.equal(due(at({ ts: 12_000 }), sent), true);
  assert.equal(due(at({ ts: 14_000, speed: 0 }), sent), false); assert.equal(due(at({ ts: 20_000, speed: 0 }), sent), true);
});
test('only what is known goes over the air', () => {
  assert.deepEqual(packed(toFix({ timestamp: 5.4, coords: { latitude: 23.80000049, longitude: 90.4, accuracy: 5.04, speed: -1, heading: -1 } })), { lat: 23.8, lng: 90.4, ts: 5, accuracy: 5 });
});
test('the line of a whole day stays small', () => {
  const t = createTrail(); for (let i = 0; i < 50_000; i++) t.add({ lat: 20 + i * 0.0002, lng: 90 });
  assert.ok(t.points.length <= 600 && t.points.length > 200); assert.ok(t.points[0][0] < 20.01);
});

const box = (post, more = {}) => { let file = []; const make = (extra) => createOutbox({ disk: { read: () => [...file], append: (x) => { file = [...file, ...x]; }, rewrite: (x) => { file = [...x]; } }, post, ...more, ...extra }); return { make, file: () => file }; };
const fixes = (n, from = 0) => Array.from({ length: n }, (_, i) => ({ k: 'fix', trip: 1, ts: (from + i) * 2000, lat: 23 + (from + i) * 0.001, lng: 90 }));
test('nothing is lost without internet, also when the app dies: it goes later, in its order', async () => {
  let online = false; const got = [], b = box(async (items) => { if (!online) throw Object.assign(new Error('x'), { status: 0 }); got.push(...items); return {}; }), one = b.make();
  for (const x of fixes(450)) one.add([x]);
  one.add([{ k: 'end', trip: 1, ts: 900_000 }], true);
  await one.flush();
  assert.equal(b.file().length, 451);
  online = true; const two = b.make(); await two.flush();
  assert.equal(b.file().length, 0); assert.equal(two.items.length, 0);
  assert.deepEqual(got.map((x) => x.ts), [...fixes(450).map((x) => x.ts), 900_000]);
});
test('with internet nothing is written to the storage of the phone', async () => {
  let writes = 0, now = 0; const b = createOutbox({ disk: { read: () => [], append: () => { writes++; }, rewrite: () => { writes++; } }, post: async () => ({}), now: () => now });
  for (const x of fixes(100)) { now = x.ts; b.add([x]); await b.flush(); }
  assert.equal(writes, 0); assert.equal(b.items.length, 0);
});
test('a server that is busy gets everything later; what it refuses for good does not block the rest', async () => {
  let status = 503; const b = box(async () => { throw Object.assign(new Error('x'), { status }); }), o = b.make();
  o.add(fixes(1), true); await o.flush({ soon: true }); assert.equal(o.items.length, 1);
  status = 400; await o.flush({ soon: true }); assert.equal(o.items.length, 0);
});
test('a request that hangs does not hold up the next one', async () => {
  let now = 0, n = 0; const seen = [], b = box((_, signal) => { seen.push(signal); return n++ ? Promise.resolve({}) : new Promise(() => {}); }, { now: () => now }), o = b.make();
  o.add(fixes(1)); o.flush(); now = 30_000; await o.flush({ soon: true });
  assert.equal(seen[0].aborted, true); assert.equal(o.items.length, 0);
});
test('each message is told about once, and a request without news says nothing', () => {
  const r = createReceipts(), send = (ok = true) => { const n = r.next(); if (ok) n.done(); return n.body; };
  assert.deepEqual(send(false), { seen: [] }, 'just opened: what is unread?'); assert.deepEqual(send(), { seen: [] }); assert.deepEqual(send(), {});
  r.came([7]); assert.deepEqual(send(false), { got: [7] }); assert.deepEqual(send(), { got: [7] }); assert.deepEqual(send(), {});
  r.read(7); const slow = r.next(); r.read(8); slow.done(); assert.deepEqual(slow.body, { seen: [7] }); assert.deepEqual(send(), { seen: [8] }, 'read while the other was on its way');
  r.read(9); r.told(9); assert.deepEqual(send(), {}); r.again(); assert.deepEqual(send(), { seen: [] });
});
test('the way to the server can be changed: positions, events and news go through anything that sends a packet', async () => {
  // Like a broker: packets go out under a number, and the server answers later with that number.
  let n = 0, up = true; const waits = new Map(), wire = [], live = [], answers = [], errors = [], receipts = createReceipts(); let file = [];
  const reply = (id, a) => { waits.get(id)(a); waits.delete(id); };
  const by = { now: async (p) => { live.push(p); }, send: (p) => (up ? new Promise((ok) => { waits.set(++n, ok); wire.push(JSON.parse(JSON.stringify(p))); }) : Promise.reject(new Error('no net'))) };
  const u = createUplink({ disk: { read: () => file, append: (x) => { file = [...file, ...x]; }, rewrite: (x) => { file = [...x]; } }, by, receipts, now: () => 50_000, onAnswer: (a) => answers.push(a), onError: (e) => errors.push(e), onWaiting() {} });
  u.put([{ k: 'fix', trip: 4, fix: at() }, { k: 'fix', trip: 4, fix: at({ ts: 10_500 }) }, { k: 'status', trip: 4, ts: 10_600, value: 'full' }]);
  const first = u.flush();
  assert.deepEqual(wire, [{ sentAt: 50_000, items: [{ k: 'fix', trip: 4, lat: 23.8, lng: 90.4, ts: 10_000, speed: 10, heading: 90, accuracy: 8 }, { k: 'status', trip: 4, ts: 10_600, value: 'full' }], seen: [] }]);
  assert.equal(u.waiting.length, 2, 'kept until the server itself has answered');
  reply(1, { trip: 4, messages: [{ id: 9 }] }); await first;
  assert.equal(u.waiting.length, 0); assert.equal(answers.length, 1);
  up = false; u.put(Array.from({ length: 8 }, (_, i) => ({ k: 'fix', trip: 4, fix: at({ ts: 20_000 + i * 4000, lat: 23.9 + i / 100 }) }))); await u.flush({ soon: true });
  assert.equal(errors.length, 1); assert.equal(u.waiting.length, 8, 'nothing is lost');
  assert.deepEqual([live[0].fix.ts, live[0].fix.trip, live[0].fix.k], [48_000, 4, undefined], 'the newest alone goes ahead');
  up = true; const again = u.flush({ soon: true }); while (!waits.has(2)) await null;
  assert.deepEqual(wire[1].got, [9]); reply(2, { trip: 4 }); await again; assert.equal(u.waiting.length, 0);
  u.fresh(); u.put([{ k: 'fix', trip: 5, fix: at({ ts: 48_100, lat: 23.97 }) }]); assert.equal(u.waiting.length, 1, 'the first of a new trip goes at once');
});
test('a day without internet stays a small file, and what the driver did is all there', () => {
  const o = box(async () => ({})).make();
  for (let i = 0; i < 43_200; i++) { o.add([{ k: 'fix', trip: 1, ts: i * 2000, lat: 23 + i * 0.0005, lng: 90 }]); if (i % 5000 === 0) o.add([{ k: 'status', trip: 1, ts: i * 2000, value: 'full' }]); }
  assert.ok(o.items.length <= 8001); assert.equal(o.items.filter((x) => x.k === 'status').length, 9); assert.equal(o.items.at(-1).ts, 43_199 * 2000);
});

test('every word is there in every language', () => { for (const [k, v] of allWords()) assert.ok(v.length === LANGS.length && v.every((x) => typeof x === 'string' && x.trim()), k); });
test('numbers, times and money as people write them', () => {
  const ms = new Date(2026, 0, 1, 13, 5).getTime();
  assert.equal(timeIn('bn', ms), 'দুপুর ১:০৫'); assert.equal(timeIn('en', ms), '1:05 PM');
  assert.equal(numberIn('bn', 1234.5), '১,২৩৪.৫'); assert.match(takaIn('en', 2500), /2,500/); assert.equal(plainDigits('০১৭ १२ 3'), '017 12 3');
  assert.equal(dayIn('bn', Date.now()), 'আজ'); assert.equal(awayIn('en', 36 * 3_600_000), 'in 1 d 12 h');
});
test('an error becomes something to do, in the language of the driver', () => {
  assert.equal(troubleOf({ status: 0 }), 'offline'); assert.equal(troubleOf({ status: 401 }), 'expired'); assert.equal(troubleOf({ status: 409, code: 'full' }), 'noSeat');
  assert.equal(say('bn', 'Some new text of the server'), wordsOf('bn').failed); assert.equal(say('en', 'Bus is busy'), 'Bus is busy');
});

const seats = (o = {}) => ({ offered: 4, walkOn: 0, absent: [], seats: ['1A', '1B', '1C', '1D'].map((seat) => ({ seat, state: 'free' })), ...o });
test('seats are counted before the server answers', () => {
  let m = counted(seats(), {}); assert.equal(m.free, 4);
  m = seated('1A', true)(m); assert.deepEqual([m.boarded, m.free], [1, 3]);
  m = marked({ id: 7, seat: '1B', name: 'Rahim' }, 'reserved')(m); assert.deepEqual([m.reserved, m.free], [1, 2]);
  m = marked({ id: 7, seat: '1B', name: 'Rahim' }, 'absent')(m); assert.deepEqual([m.reserved, m.free, m.absent.length], [0, 3, 1]);
  m = seated('1A', false)(m); assert.equal(m.free, 4);
  m = counted(seats({ phones: 2 }), {}); assert.deepEqual([m.free, byPhone(m)], [2, 2], 'two say so by their phones');
  m = seated('1A', true)(m); assert.deepEqual([m.free, byPhone(m)], [2, 1], 'the driver counts one of them');
  m = counted(m, { walkOn: 1 }); assert.deepEqual([m.free, byPhone(m)], [2, 0]);
});
test('riders and parcels come in the order of the stops', () => {
  const stops = [{ name: 'Tongi' }, { name: 'Airport' }];
  assert.deepEqual(byStop([{ stop: 'Airport' }, { stop: null }, { stop: 'Tongi' }], stops).map((g) => g.name), ['Tongi', 'Airport', '']);
  const p = sortParcels([{ id: 1, status: 'on_trip', dropoff: 'airport', tripId: 1 }, { id: 2, status: 'on_trip', dropoff: 'Tongi ', tripId: 1 }, { id: 3, status: 'delivered', tripId: 1, cashTaken: 50 }, { id: 4, status: 'failed', tripId: 1 }], stops);
  assert.deepEqual([p.left.map((x) => x.id), p.failed.length, p.done, p.cash], [[2, 1], 1, 1, 50]);
});

test('a speed no vehicle drives is not kept, so one GPS jump never becomes the top speed', () => {
  const f = createFilter();
  assert.equal(f.take(at({ speed: 45 })).fix.speed, null); // 162 km/h from the phone
  assert.equal(f.take(at({ ts: 12_000, lat: 23.80018, speed: 12 })).fix.speed, 12);
});
test('a city jump that only the two error radii together could explain is a jump', () => {
  const f = createFilter(); f.take(at({ accuracy: 45 }));
  assert.equal(f.take(at({ ts: 12_000, lat: 23.8012, accuracy: 45 })).why, 'jump'); // 133 m in 2 s: 240 km/h
});
test('when the phone clock is set back, the trip goes on and positions are sent again', () => {
  const f = createFilter(); const first = f.take(at({ ts: 3_600_000 })).fix;
  const back = f.take(at({ ts: 10_000, lat: 23.8001 }));
  assert.ok(back.fix && back.clock, 'not "old" for ever');
  assert.ok(f.take(at({ ts: 12_000, lat: 23.8002 })).fix);
  assert.equal(due(back.fix, first), true);
});
test('a check-in without the internet waits with its own time, and goes when it can', async () => {
  let kept = null, net = false, sent = [], clock = 1_000;
  const make = () => createDutyQueue({ load: () => kept, save: (v) => { kept = v; }, now: () => clock, send: async (at) => { if (!net) throw Object.assign(new Error('No internet'), { status: 0 }); sent.push(at); } });
  let q = make();
  assert.equal(await q.checkIn(), 'waiting');
  assert.deepEqual(kept, { at: 1_000 });
  clock = 5_000; assert.equal(await q.checkIn(), 'waiting', 'pressed again: still the first time');
  q = make(); assert.equal(q.get(), 1_000, 'kept when the app closes');
  assert.equal(await q.flush(), null);
  net = true;
  const [a, b] = await Promise.all([q.flush(), q.flush()]);
  assert.deepEqual([a, b, sent, q.get(), kept], ['sent', 'sent', [1_000], null, null], 'sent once');
  assert.equal(await q.checkIn(), 'sent');
  // The server says no: nothing waits any more, and the driver hears why.
  q = createDutyQueue({ load: () => null, save: () => {}, send: async () => { throw Object.assign(new Error('Your office does not use this'), { status: 409 }); } });
  await assert.rejects(q.checkIn(), /does not use/);
  assert.equal(q.get(), null);
});

test('a trip of a schedule says who made it and on which days', async () => {
  const { repeatsIn } = await import('../src/driver/words.js');
  assert.equal(repeatsIn('en', { scheduled: true, days: '12345', by: 'Rahim' }), 'Scheduled trip, created by Rahim · Mon, Tue, Wed, Thu, Fri');
  assert.equal(repeatsIn('en', { scheduled: true, days: '0123456', by: null }), 'Scheduled trip · Every day');
  assert.equal(repeatsIn('bn', { scheduled: true, days: '', by: 'Karim' }), 'নিয়মিত ট্রিপ, বানিয়েছেন Karim');
  assert.equal(repeatsIn('en', { name: 'A one-off' }), null);
});
