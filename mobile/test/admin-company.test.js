import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accessOf, branchCounts, branchState, checkoutOf, codeOf, fill, goodCode, hhmm, inBranch, MATRIX, personFault, reminderOf, wishOf, ROLES, ruleValue, RULES, shiftFault } from '../src/admin/pages/company.sums.js';

test('words with places to fill', () => {
  assert.equal(fill('{n} buses, {road} on the road', { n: 3, road: 0 }), '3 buses, 0 on the road');
  assert.equal(fill('Since {at}', {}), 'Since ');
});

test('the code of a new branch follows its name and is never taken', () => {
  assert.equal(codeOf('Uttara Depot', [{ code: 'N' }, { code: 'S' }]), 'UTT-03');
  assert.equal(codeOf('', []), 'BR-01');
  assert.equal(codeOf('Uttara', [{ code: 'UTT-02' }]), 'UTT-03');
  assert.equal(codeOf('মিরপুর', []), 'BR-01', 'a name without latin letters');
  assert.ok(goodCode('utt-03') && goodCode('AB') && !goodCode('A') && !goodCode('TOO-LONG-CODE1') && !goodCode('A B'));
});

test('how a branch is now, in the order of the web', () => {
  const b = { id: 1, status: 'active', buses: 4, onRoad: 2 };
  const bus = (o) => ({ branchId: 1, online: true, delaySec: 0, ...o });
  assert.deepEqual(branchState({ ...b, status: 'paused' }, [bus({ status: 'broken' })]), ['done', 'coStPaused', 0]);
  assert.deepEqual(branchState(b, [bus({ status: 'broken' }), bus({ status: 'broken' }), bus({ trip: {}, delaySec: 600 })]), ['bad', 'coStBroken', 2]);
  assert.deepEqual(branchState(b, [bus({ trip: {}, delaySec: 600 }), bus({ trip: {}, delaySec: 600, waiting: true })]), ['warn', 'coStLate', 1]);
  assert.deepEqual(branchState(b, [bus({ trip: {} })]), ['ok', 'coStOnTime', 0]);
  assert.deepEqual(branchState(b, [bus({ trip: {}, waiting: true })]), ['warn', 'coStWaiting', 0]);
  assert.deepEqual(branchState(b, [bus({ branchId: 2, trip: {} })]), ['done', 'coStNoTrip', 0]);
  assert.deepEqual(branchCounts(b, []), { buses: 4, onRoad: 2 }, 'from the server while nothing is live');
  assert.deepEqual(branchCounts(b, [bus({ trip: {} }), bus({ guest: true, trip: {} }), bus({})]), { buses: 2, onRoad: 2 });
});

test('a new team member and their access', () => {
  const ok = { name: 'Nila', email: 'nila@demo.test', password: '12345678', phone: '' };
  assert.equal(personFault(ok), '');
  assert.equal(personFault({ ...ok, name: 'N' }), 'coNameShort');
  assert.equal(personFault({ ...ok, email: 'nila@demo' }), 'coBadEmail');
  assert.equal(personFault({ ...ok, password: '1234567' }), 'coPassShort');
  assert.equal(personFault({ ...ok, phone: 'abc' }), 'badPhone');
  assert.deepEqual(accessOf('company', [1, 2], true), { level: 'company', branch_ids: [], track_all: false, vendor_id: null });
  assert.deepEqual(accessOf('dispatcher', [2, 2, 1], true), { level: 'dispatcher', branch_ids: [2, 1], track_all: true, vendor_id: null });
  assert.ok(inBranch({ level: 'company', branchIds: [] }, 3) && inBranch({ level: 'branch', branchIds: [3] }, 3) && !inBranch({ level: 'branch', branchIds: [1] }, 3) && inBranch({ level: 'branch', branchIds: [1] }, null));
});

test('the permission matrix has a cell for each role', () => {
  for (const row of MATRIX) assert.equal(row.length, ROLES.length + 1, row[0]);
  assert.equal(new Set(MATRIX.map((r) => r[0])).size, MATRIX.length);
});

test('rules, shifts and the usual check-out as the server takes them', () => {
  assert.deepEqual(RULES.map(([k]) => k), ['route', 'branch', 'vehicle_paper', 'driver_paper', 'service', 'rest', 'overlap', 'hours', 'parcel_branch', 'speed']);
  assert.equal(ruleValue('80'), 80);
  assert.equal(ruleValue('0'), null);
  assert.equal(ruleValue('1441'), null);
  assert.equal(ruleValue('7.5'), null);
  assert.equal(hhmm(390), '06:30');
  assert.equal(hhmm(null), null);
  const shifts = [{ name: 'Morning', from: '06:00', to: '14:00' }];
  assert.equal(shiftFault({ name: 'Evening', from: '14:00', to: '22:00' }, shifts), '');
  assert.equal(shiftFault({ name: ' morning ', from: '14:00', to: '22:00' }, shifts), 'coShiftTwice');
  assert.equal(shiftFault({ name: 'Night', from: '22:00', to: '22:00' }, shifts), 'coShiftSame');
  assert.equal(shiftFault({ name: 'Night', from: null, to: '06:00' }, shifts), 'badTime');
  assert.equal(shiftFault({ name: '', from: '22:00', to: '06:00' }, shifts), 'required');
  assert.deepEqual(checkoutOf('time', '18:00'), { kind: 'time', at: '18:00' });
  assert.equal(checkoutOf('time', null), undefined);
  assert.deepEqual(checkoutOf('hours', null, 8.5), { kind: 'hours', hours: 8.5 });
  assert.equal(checkoutOf('hours', null, 17), undefined);
  assert.equal(checkoutOf('none'), null);
});

test('what the plan says to the admin', () => {
  const now = Date.now(), day = 86_400_000;
  assert.equal(reminderOf({ state: 'paid', daysLeft: 20, until: now + 20 * day }), null);
  assert.deepEqual(reminderOf({ state: 'trial', daysLeft: 2, until: now + 2 * day }), ['coBillTrialEnds', now + 2 * day - 1]);
  assert.deepEqual(reminderOf({ state: 'paid', daysLeft: 3, remindDays: 2, until: 1000 }), null);
  assert.deepEqual(reminderOf({ state: 'paid', daysLeft: 3, remindDays: 5, until: 1000 }), ['coBillPlanEnds', 999]);
  assert.deepEqual(reminderOf({ state: 'grace', daysLeft: -2, until: 1000, cutoff: 5000 }), ['coBillGrace', 999, 4999]);
  assert.deepEqual(reminderOf({ state: 'expired', daysLeft: -9, until: 1000 }), ['coBillStopped', 999]);
  assert.equal(reminderOf(null), null);
});

test('what the price is asked for: plan, days and buses, never a sum', () => {
  assert.equal(wishOf('daily', '10', '3'), 'plan=daily&buses=3&days=10');
  assert.equal(wishOf('monthly', '10', '3'), 'plan=monthly&buses=3');
  assert.equal(wishOf('add', '', '2'), 'kind=add&buses=2');
  for (const [d, b] of [['', '3'], ['0', '3'], ['1.5', '3'], ['5', ''], ['5', '0']]) assert.equal(wishOf('daily', d, b), null);
});
