// The sums of the parcels, duty and reports pages of the admin app, and that every word they use is there in three languages.
import fs from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allWords } from '../src/common/words.js';
import '../src/admin/words.js';
import '../src/admin/words/ops.js';
import { arrival, atStop, cashToday, countOf, csv, dayFigures, dutyRows, dutyTotals, endCounts, endState, gapOf, hhmm, isPhone, lastMonths, margin, marginTone, msOf, nextShift, parcelBody, parcelState, perTrip, rowsFor, shiftDay, shiftState, shownParcels, startOfShift, stopNames, thirtyMore, typedBack } from '../src/admin/pages/ops.sums.js';

const H = 3_600_000, DAY = 86_400_000;

test('a parcel says where it is, and whether its goods were counted right', () => {
  assert.deepEqual(parcelState({ status: 'waiting' }), ['plan', 'opWaiting']);
  assert.deepEqual(parcelState({ status: 'on_trip', tripOver: true }), ['bad', 'opTripOver']);
  assert.deepEqual(parcelState({ status: 'strange' }), ['done', 'opWaiting'], 'a new state of the server breaks nothing');
  assert.equal(countOf({ items: [] }), null);
  assert.deepEqual(countOf({ items: [{}], differs: 'open' }), ['bad', 'opDiffers']);
  assert.deepEqual(countOf({ items: [{}], differs: 'seen' }), ['bad', 'opDiffSeen']);
  assert.deepEqual(countOf({ items: [{}], loadedAt: null, status: 'waiting' }), ['plan', 'opNotCountedYet']);
  assert.deepEqual(countOf({ items: [{ received: 2 }], loadedAt: 5, status: 'delivered' }), ['ok', 'opAllGot']);
  assert.deepEqual(gapOf(8, 10), { n: 2, less: true });
  assert.equal(gapOf(10, 10), null); assert.equal(gapOf(null, 10), null);
  const list = [{ status: 'waiting' }, { status: 'on_trip' }, { status: 'delivered' }];
  assert.equal(shownParcels(list, 'open').length, 2); assert.equal(shownParcels(list, 'delivered').length, 1); assert.deepEqual(shownParcels(null, 'open'), []);
  const now = new Date(2026, 11, 24, 15).getTime();
  assert.equal(cashToday([{ cashTaken: 500, doneAt: now - H }, { cashTaken: 300, doneAt: now - DAY }, { cashTaken: null, doneAt: now }], now), 500);
});

test('the body of a parcel has the names and types the server checks', () => {
  const f = { secure: 1, item: ' Thread ', weight: 12.5, senderName: 'A', senderPhone: '', receiverName: 'B ', receiverPhone: '017 1234', pickup: 'Depot', dropoff: 'Mirpur', cod: 500, routeId: null, direction: 'incoming' };
  assert.deepEqual(parcelBody(f, [{ id: 3, name: ' Rice', qty: 2, unit: 'sack' }, { name: 'Oil', qty: 1, unit: 'piece' }]), {
    secure: true, item: 'Thread', weight_kg: 12.5, sender_name: 'A', sender_phone: '', receiver_name: 'B', receiver_phone: '017 1234', pickup: 'Depot', dropoff: 'Mirpur', cod_amount: 500, route_id: null, direction: null,
    items: [{ id: 3, name: 'Rice', qty: 2, unit: 'sack' }, { name: 'Oil', qty: 1, unit: 'piece' }],
  });
  assert.equal(parcelBody({ ...f, routeId: 4 }, []).direction, 'incoming');
  assert.ok(isPhone('') && isPhone('+880 1711-000000')); assert.ok(!isPhone('abc'));
});

test('CSV keeps commas, quotes and formulas harmless', () => {
  assert.equal(csv([['a,b', 'say "hi"', '=SUM(A1)', 5, -3]]), '"a,b","say ""hi""",\'=SUM(A1),5,-3');
  assert.equal(csv([['x'], ['y']]), 'x\r\ny');
});

test('months, days and times as the forms write them', () => {
  const months = lastMonths(new Date(2026, 0, 31).getTime());
  assert.equal(months.length, 12); assert.equal(months[0], '2026-01'); assert.equal(months[1], '2025-12');
  assert.equal(shiftDay('2026-12-31', 1), '2027-01-01'); assert.equal(shiftDay('2026-03-01', -1), '2026-02-28');
  const at = new Date(2026, 11, 24, 7, 5, 31).getTime();
  assert.equal(hhmm(at), '07:05');
  assert.equal(msOf('2026-12-24', '07:05'), new Date(2026, 11, 24, 7, 5).getTime());
  assert.equal(typedBack('2026-12-24', '07:05', at), at, 'untouched keeps its seconds');
  assert.equal(typedBack('2026-12-24', '08:00', at), new Date(2026, 11, 24, 8).getTime());
  assert.equal(typedBack('', '', at), null);
  const until = new Date(2026, 11, 25).getTime(); // valid through the 24th
  assert.equal(thirtyMore(until, new Date(2026, 11, 1).getTime()), new Date(2027, 0, 24).getTime());
});

test('duty: totals and the spreadsheet, oldest day first', () => {
  const drivers = [{ name: 'Rahim', ms: 8 * H, over: H, since: 1, list: [{ day: '2026-12-02', in: 2, out: null, ms: H, drove: 0, over: null }, { day: '2026-12-01', in: 1, out: 3, ms: 7 * H, drove: H, over: H, shift: 'Morning', forgot: true }] }, { name: 'Karim', ms: H, over: null, list: [] }];
  assert.deepEqual(dutyTotals(drivers), { drivers: 2, ms: 9 * H, over: H, now: 1 });
  const rows = dutyRows(drivers, ['h'], (ms) => `c${ms}`, (x) => (x.forgot ? 'guess' : ''));
  assert.deepEqual(rows, [['h'], ['Rahim', '2026-12-01', 'Morning', 'c1', 'c3', 7, 1, 1, 'guess'], ['Rahim', '2026-12-02', '', 'c2', '', 1, 0, '', '']]);
  assert.deepEqual(dutyTotals(undefined), { drivers: 0, ms: 0, over: 0, now: 0 });
});

test('trip history: what a day carried, and the times at one stop', () => {
  const trips = [
    { bus_id: 1, riders: { carried: 30 }, parcels: { delivered: 2, total: 3, kg: 4.25, cash: 500 }, spent: { total: 200, case: 100 }, stops: [{ stop_name: 'Gate', ts: 20, delay_sec: 60 }] },
    { bus_id: 2, went_on: true, riders: null, parcels: null, spent: null, stops: [{ stop_name: 'Gate', ts: 10, delay_sec: null }, { stop_name: 'Arch', ts: 30 }] },
  ];
  const f = dayFigures(trips);
  assert.equal(f.trips, 1); assert.equal(f.riders, 30); assert.equal(f.delivered, 2); assert.equal(f.parcels, 3); assert.equal(f.kg, 4.3); assert.equal(f.cash, 500); assert.equal(f.paid, 200); assert.equal(f.cases, 100);
  assert.deepEqual(stopNames(trips), ['Arch', 'Gate']);
  assert.deepEqual(atStop(trips, 'Gate').map((r) => [r.bus_id, r.at]), [[2, 10], [1, 20]]);
  assert.deepEqual(dayFigures(null).trips, 0);
});

test('shift ETA: which buses come for a shift, and how late', () => {
  const now = new Date(2026, 11, 24, 7, 30).getTime(), at = (h, m) => new Date(2026, 11, 24, h, m).getTime();
  const shifts = [{ id: 1, name: 'Morning', starts: '08:00' }, { id: 2, name: 'Day', starts: '14:00' }];
  assert.equal(startOfShift(shifts[0], now), at(8, 0));
  assert.equal(nextShift(shifts, now).id, 1); assert.equal(nextShift(shifts, at(15, 30)).id, 2); assert.equal(nextShift([], now), null);
  const trip = (id, end, o) => ({ id, busId: id, direction: 'incoming', startAt: at(7, 0), stops: [{ at: end }], ...o });
  const trips = [trip(1, at(7, 50), { startAt: at(7, 40) }), trip(2, at(7, 55)), trip(3, at(13, 50)), trip(4, at(7, 50), { direction: 'outgoing' }), trip(5, at(7, 50), { instant: true })];
  const buses = new Map([[2, { trip: { id: 2 }, online: true, etas: [{ seconds: 45 * 60 }] }]]);
  const rows = rowsFor(shifts[0], shifts, trips, (id) => buses.get(id), now);
  assert.deepEqual(rows.map((r) => [r.trip.id, r.late]), [[2, 15], [1, 0]]);
  assert.deepEqual(shiftState(rows[0]), ['warn', 'opMinLate', 15]);
  assert.deepEqual(shiftState(rows[1]).slice(0, 2), ['plan', 'opNotOnWay']);
  assert.equal(arrival({ endedAt: 5, endReason: 'driver' }, null, now), null, 'ended by hand: nobody knows');
  assert.deepEqual(arrival({ id: 9, endedAt: 5, endReason: 'arrived' }, null, now), { at: 5, sure: true });
  assert.equal(arrival({ id: 9, startAt: 0, stops: [] }, { trip: { id: 9 }, status: 'broken' }, now), null);
  assert.deepEqual(rowsFor(shifts[0], shifts, null, () => null, now), []);
});

test('what ends, and money per trip', () => {
  const now = new Date(2026, 11, 24, 12).getTime();
  assert.deepEqual(endState(now - 1, now), ['bad', 'opEnded', 0]);
  assert.deepEqual(endState(now + 3 * DAY, now), ['bad', 'opDaysLeft', 3]);
  assert.deepEqual(endState(now + 20 * DAY, now), ['warn', 'opDaysLeft', 20]);
  assert.deepEqual(endState(now + 2 * H, now), ['bad', 'opLastDay', 0]);
  assert.deepEqual(endCounts([{ until: now - 1 }, { until: now + DAY }, { until: now + 40 * DAY }], now), { ended: 1, week: 1, later: 1 });
  assert.equal(perTrip({ cost: 1000, trips: 3 }), 333); assert.equal(perTrip({ cost: 5, trips: 0 }), 0);
  assert.equal(margin({ cost: 900, trips: 1, bill: 1000 }), 0.1); assert.equal(margin({ cost: 900, trips: 1, bill: null }), null);
  assert.equal(marginTone(-0.1), 'bad'); assert.equal(marginTone(0.02), 'warn'); assert.equal(marginTone(0.2), 'ok'); assert.equal(marginTone(null), 'done');
});

test('every word of these pages is there, in Bangla, English and Hindi', () => {
  const words = new Map(allWords()), dir = new URL('../src/admin/pages/', import.meta.url), missing = [];
  const files = fs.readdirSync(dir).filter((f) => /^(Parcel|Duty|Report)\w*\.jsx$|^ops\.sums\.js$/.test(f));
  assert.ok(files.length >= 8);
  const keys = new Set();
  for (const f of files) for (const [, k] of fs.readFileSync(new URL(f, dir), 'utf8').matchAll(/\b(?:t|w)\.(op[A-Z]\w*)/g)) keys.add(k);
  for (const f of files) for (const [, k] of fs.readFileSync(new URL(f, dir), 'utf8').matchAll(/'(op[A-Z]\w*)'/g)) keys.add(k);
  const dynamic = { opDt: ['permanent', 'contract', 'temporary'], opE: ['pause', 'skip', 'end', 'status', 'net_lost', 'net_back', 'speeding', 'gps_lost', 'gps_back', 'restarted'], opF: ['ok', 'watch', 'review', 'none', 'unset', 'nokm'], opK: ['fuel', 'rent', 'allowance', 'toll', 'case', 'maintenance', 'other'], opU: ['piece', 'carton', 'sack', 'roll', 'dozen', 'kg'] };
  for (const [head, tails] of Object.entries(dynamic)) for (const tail of tails) keys.add(head + tail);
  for (const k of keys) {
    if (Object.hasOwn(dynamic, k)) continue;
    const w = words.get(k);
    if (!Array.isArray(w) || w.length !== 3 || w.some((x) => typeof x !== 'string' || !x.trim())) missing.push(k);
  }
  assert.deepEqual(missing, []);
});
