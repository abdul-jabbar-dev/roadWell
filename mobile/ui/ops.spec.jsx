// Parcels, driver duty and reports of the admin app: they draw what the server gives, send what the server takes, and hide
// what a dispatcher may not do.
/* global jest */
import { Share } from 'react-native';
import { given, show, sees, screen, fireEvent, waitFor, on, asked, act, DISPATCHER } from './helpers.jsx';
import { setLive } from '../src/admin/live.js';
import Parcels from '../src/admin/pages/Parcels.jsx';
import ParcelForm from '../src/admin/pages/ParcelForm.jsx';
import Duty from '../src/admin/pages/Duty.jsx';
import Reports from '../src/admin/pages/Reports.jsx';
import History from '../src/admin/pages/ReportHistory.jsx';
import ShiftEta from '../src/admin/pages/ReportShift.jsx';
import Changes from '../src/admin/pages/ReportChanges.jsx';
import { Compliance, Cost, Fuel, Vendors } from '../src/admin/pages/ReportFleet.jsx';

const H = 3_600_000, now = Date.now();
const parcel = (o) => ({
  id: 7, item: 'Thread', weightKg: 12, senderName: 'Asha', senderPhone: '', receiverName: 'Karim', receiverPhone: '01711000000', pickup: 'Depot', dropoff: 'Mirpur 10', cod: 500,
  status: 'waiting', note: '', receivedBy: null, cashTaken: null, doneAt: null, needsCode: true, locked: false, tripId: null, items: [], loadedAt: null, loadNote: '', loadPhoto: null, gotNote: '', gotPhoto: null,
  differs: null, forLink: false, secure: true, code: '4821', photo: false, sign: false, branchId: 1, createdAt: now - H, routeId: null, routeName: null, direction: null, busName: null, driverName: null, tripOver: false, ...o,
});
const sent = (method, path) => asked.filter((r) => r.method === method && (typeof path === 'string' ? r.path === path : path.test(r.path)));
const press = (text) => fireEvent.press(screen.getAllByText(text).at(-1));
const type = (label, text) => fireEvent.changeText(screen.getByLabelText(label), text);
const usual = () => { on('GET', '/admin/parcels/differing', []); on('GET', /^\/admin\/activity/, []); on('GET', '/routes', []); on('GET', '/places', []); };

// ---------- parcels ----------
// First: the app keeps the last answer of a list and shows it at once, also when a new ask fails.
test('a parcel list that does not come says why, and an empty one says so', async () => {
  await given();
  usual();
  on('GET', '/admin/parcels', { error: 'Database is resting' }, 500);
  await show(Parcels);
  await sees('Database is resting');
  expect(screen.getAllByText('Try again').length).toBeGreaterThan(0);
  on('GET', '/admin/parcels', []);
  await press('Try again');
  await sees('No parcels here.');
});

test('the parcel list shows what waits and what is on a trip, and opens one', async () => {
  await given();
  usual();
  on('GET', '/admin/parcels', [parcel(), parcel({ id: 8, item: 'Rice', status: 'on_trip', busName: 'Bus 1', driverName: 'Rahim', tripId: 3 }), parcel({ id: 9, item: 'Oil', status: 'delivered', receivedBy: 'Karim', cashTaken: 500, doneAt: now })]);
  await show(Parcels);
  await sees('#7 Thread');
  expect(screen.getAllByText('#8 Rice').length).toBe(1);
  expect(screen.queryByText('#9 Oil')).toBeNull(); // delivered is under its own choice
  await sees(/৳500 taken on delivery today/);
  await press('Delivered');
  await sees('#9 Oil');
  await press('#9 Oil');
  await sees('Received by Karim');
});

test('a waiting parcel is put on a running trip, and can be deleted after asking', async () => {
  await given();
  usual();
  on('GET', '/admin/parcels', [parcel()]);
  on('GET', '/admin/parcels/7/trips', [{ tripId: 3, bus: 'Bus 1', line: 'North line', ok: true, why: null, kg: 100, limit: 500, passes: 'Mirpur 10', sameRoute: false }, { tripId: 4, bus: 'Bus 2', line: null, ok: false, why: 'Too heavy: 2 kg over the limit of 10 kg', kg: 0, limit: 10, passes: null, sameRoute: false }]);
  on('POST', '/admin/parcels/7/load', null);
  on('DELETE', '/admin/parcels/7', null);
  await show(Parcels);
  await press('#7 Thread');
  await sees('4821'); // the code for the receiver
  await press('Put on a trip');
  await sees('Bus 1');
  expect(screen.getAllByText(/Too heavy/).length).toBe(1);
  await press('Bus 1');
  await press('Put on Bus 1');
  await waitFor(() => expect(sent('POST', '/admin/parcels/7/load')).toHaveLength(1));
  expect(sent('POST', '/admin/parcels/7/load')[0].body).toEqual({ trip_id: 3 });
  await press('Delete');
  await sees('Delete parcel #7?');
  await press('Delete parcel');
  await waitFor(() => expect(sent('DELETE', '/admin/parcels/7')).toHaveLength(1));
});

test('a parcel on a trip is marked delivered by hand with the cash, or taken off; a count that differs is seen', async () => {
  await given();
  usual();
  on('GET', '/admin/parcels', [parcel({ status: 'on_trip', busName: 'Bus 1', tripId: 3, differs: 'open', loadedAt: now, items: [{ id: 1, name: 'White thread', qty: 10, unit: 'carton', loaded: 8, received: null, photo: null }] })]);
  on('POST', '/admin/parcels/7/deliver', null);
  on('POST', '/admin/parcels/7/unload', null);
  on('POST', '/admin/parcels/7/seen', null);
  await show(Parcels);
  await press('#7 Thread');
  await sees('White thread');
  await sees('2 less');
  await press('I have seen the difference');
  await waitFor(() => expect(sent('POST', '/admin/parcels/7/seen')).toHaveLength(1));
  await press('Take off the trip');
  await waitFor(() => expect(sent('POST', '/admin/parcels/7/unload')).toHaveLength(1));
  await press('Mark delivered');
  await type('Cash collected (৳)', '400');
  await sees(/৳100 less than the ৳500/);
  await fireEvent.press(screen.getAllByText('Mark delivered').at(-1));
  await waitFor(() => expect(sent('POST', '/admin/parcels/7/deliver')).toHaveLength(1));
  expect(sent('POST', '/admin/parcels/7/deliver')[0].body).toEqual({ received_by: 'Karim', cash: 400 });
});

test('the code goes to the receiver through the phone’s share window', async () => {
  const share = jest.spyOn(Share, 'share').mockResolvedValue({});
  await given();
  usual();
  on('GET', '/admin/parcels', [parcel()]);
  await show(Parcels);
  await press('#7 Thread');
  await press('Send the code to the receiver');
  expect(share).toHaveBeenCalledTimes(1);
  expect(share.mock.calls[0][0].message).toMatch(/৪৮২১|4821/);
  share.mockRestore();
});

test('a new parcel is checked, then sent with the fields the server takes', async () => {
  await given();
  usual();
  on('GET', '/admin/parcels', []);
  on('POST', '/admin/parcels', { id: 9, items: [] }, 201);
  await show(ParcelForm);
  await press('Add parcel');
  await sees('This is needed.');
  expect(sent('POST', '/admin/parcels')).toHaveLength(0);
  await type('What is inside', 'Rice');
  await type('Weight (kg)', '12.5');
  await type('Pick-up place', 'Depot');
  await type('Sender’s name', 'Asha');
  await type('Delivery place', 'Mirpur');
  await type('Receiver’s name', 'Karim');
  await type('Receiver’s phone', '01711000000');
  await type('Cash to collect (৳, optional)', '500');
  await press('Add parcel');
  await waitFor(() => expect(sent('POST', '/admin/parcels')).toHaveLength(1));
  expect(sent('POST', '/admin/parcels')[0].body).toEqual({
    secure: false, item: 'Rice', weight_kg: 12.5, sender_name: 'Asha', sender_phone: '', receiver_name: 'Karim', receiver_phone: '01711000000', pickup: 'Depot', dropoff: 'Mirpur', cod_amount: 500, route_id: null, direction: null, items: [], branch_id: null,
  });
});

// ---------- duty ----------
const duty = () => ({ shifts: [{ name: 'Morning', from: '08:00', to: '16:00' }], drivers: [{ id: 21, name: 'Rahim', days: 1, ms: 8 * H, drove: 2 * H, over: H, since: null, forgot: 1, list: [{ id: 5, driverId: 21, name: 'Rahim', day: '2026-12-01', shift: 'Morning', in: new Date(2026, 11, 1, 8, 0, 17).getTime(), out: new Date(2026, 11, 1, 17, 0).getTime(), auto: false, forgot: true, ms: 9 * H, over: H, drove: 2 * H }] }] });

test('duty: who is on duty now is checked out, and a forgotten check-out is put right', async () => {
  await given();
  on('GET', /^\/admin\/duty\?month=/, duty());
  on('GET', '/admin/duty/open', { list: [{ id: 6, driverId: 22, branchId: 1, name: 'Karim', shift: null, in: now - H, driving: false, mine: true }] });
  on('POST', '/admin/duty/6/out', { ok: true });
  on('PATCH', '/admin/duty/5', { ok: true });
  await show(Duty);
  await sees('Karim');
  await press('Check out');
  await sees('Check out: Karim?');
  await press('Check out');
  await waitFor(() => expect(sent('POST', '/admin/duty/6/out')).toHaveLength(1));
  await press('Rahim');
  await sees(/the end is a guess/);
  await fireEvent.press(screen.getAllByText(/Morning/)[0]);
  await sees('Checked out');
  const outs = screen.getAllByLabelText('Time');
  await fireEvent.changeText(outs[1], '18.30');
  await press('Save');
  await waitFor(() => expect(sent('PATCH', '/admin/duty/5')).toHaveLength(1));
  expect(sent('PATCH', '/admin/duty/5')[0].body).toEqual({ in_at: new Date(2026, 11, 1, 8, 0, 17).getTime(), out_at: new Date(2026, 11, 1, 18, 30).getTime() });
});

test('duty is for those who may manage people; a dispatcher does not see it', async () => {
  await given(DISPATCHER);
  await show(Duty);
  await sees('You may not do this.');
  expect(sent('GET', /^\/admin\/duty/)).toHaveLength(0);
});

// ---------- reports ----------
test('reports: the figures, and every report a company admin may open', async () => {
  await given();
  on('GET', /^\/admin\/figures/, { trips: 12, measured: 10, onTime: 8, delaySec: 90 });
  await show(Reports);
  await sees('80%');
  for (const w of ['Trip history', 'Shift ETA', 'Driver duty', 'Vendors', 'Fuel check', 'Trip cost', 'Compliance', 'Changes']) expect(screen.getAllByText(w).length).toBeGreaterThan(0);
  expect(sent('GET', /^\/admin\/figures\?days=7$/)).toHaveLength(1);
});

test('a dispatcher sees the reports of the day, not those of the vehicles or of duty', async () => {
  await given(DISPATCHER);
  on('GET', /^\/admin\/figures/, { trips: 0, measured: 0, onTime: 0, delaySec: null });
  await show(Reports);
  await sees('Trip history');
  for (const w of ['Vendors', 'Fuel check', 'Trip cost', 'Compliance', 'Driver duty']) expect(screen.queryByText(w)).toBeNull();
});

test('trip history: the trips of a day, and one with its stops and what it carried', async () => {
  await given();
  const t0 = new Date(new Date().setHours(7, 0, 0, 0)).getTime();
  on('GET', /^\/history\?date=/, [{ id: 1, trip_id: 3, bus_id: 1, branch_id: 1, started: t0, ended: t0 + H, last_seen: t0 + H, route_name: 'North line', bus_name: 'Bus 1', plate: 'DHA-1', driver_name: 'Rahim', driver_type: 'permanent', trip_type: 'passenger',
    riders: { carried: 30, gotOff: 2, absent: 1, seats: 40 }, parcels: { total: 3, delivered: 2, failed: 1, open: 0, kg: 20, cash: 500, differ: 0 }, spent: { total: 200, toll: 200 }, stops: [{ seq: 1, stop_name: 'Gate', ts: t0 + 600_000, delay_sec: 300 }], events: [{ ts: t0 + 60_000, type: 'speeding', value: 72 }], topSpeed: 20 }]);
  await show(History);
  await sees('North line');
  await press('North line');
  await sees(/Gate/);
  await sees(/Too fast: 72/);
  await sees('Where it was and when');
});

test('shift ETA: the latest bus for the shift, and a notice about it', async () => {
  await given();
  const start = new Date(new Date(now).getHours() >= 21 ? now - 30 * 60_000 : now + 2 * H).setSeconds(0, 0), hh = new Date(start).getHours(), mm = new Date(start).getMinutes();
  on('GET', '/admin/planning', { plans: [], runs: [], holidays: [], shifts: [{ id: 1, branchId: null, name: 'Morning', starts: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}` }] });
  on('GET', '/board', { trips: [{ id: 3, branchId: 1, busId: 1, routeId: 2, direction: 'incoming', type: 'passenger', routeName: 'North line', busName: 'Bus 1', driverName: 'Rahim', startAt: start - 30 * 60_000, expectedEnd: start + 20 * 60_000, endedAt: null, instant: false, stops: [{ id: 1, at: start + 20 * 60_000 }] }], planned: [], notices: [] });
  on('POST', '/admin/notices', { id: 1 }, 201);
  await show(ShiftEta);
  await sees('Bus 1 · North line');
  await press('Post a notice');
  await waitFor(() => expect(sent('POST', '/admin/notices')).toHaveLength(1));
  expect(sent('POST', '/admin/notices')[0].body).toMatchObject({ route_id: 2, branch_id: 1 });
});

test('changes: who changed what, and older ones on asking', async () => {
  await given();
  on('GET', /^\/admin\/activity/, (req) => (req.path.includes('before') ? [{ id: 1, at: now - H, by: 'Asha Admin', text: 'Added the place Gate', items: [] }] : Array.from({ length: 50 }, (_, i) => ({ id: 100 - i, at: now, by: 'Dina', text: `Change ${i}`, items: [{ kind: 'parcel', id: 7, name: '#7 Thread' }] }))));
  await show(Changes);
  await sees('Change 0');
  await press('Show older changes');
  await sees('Added the place Gate');
  expect(sent('GET', /before=51/)).toHaveLength(1);
});

test('vendors: the month of each, and a company admin adds one', async () => {
  await given();
  on('GET', /^\/admin\/reports\/vendors/, { month: '2026-12', vendors: [{ id: 1, name: 'Rahman Travels', phone: '', target: 95, penalty: 100, penaltyPer: 100, rate: 3000, buses: 2, trips: 20, measured: 18, percent: 88.9, broken: 1, missed: 2, delaySec: 240, bill: 59200, list: [] }] });
  on('POST', '/admin/vendors', { id: 2 }, 201);
  await show(Vendors);
  await sees('Rahman Travels');
  await sees('Below target');
  await press('Add a vendor');
  await type('Name', 'Karim Bus');
  await press('Save');
  await waitFor(() => expect(sent('POST', '/admin/vendors')).toHaveLength(1));
  expect(sent('POST', '/admin/vendors')[0].body).toEqual({ name: 'Karim Bus', phone: '', target: 95, penalty: 0, rate: 0 });
});

test('fuel is written down for a bus', async () => {
  await given();
  await act(async () => setLive({ buses: new Map([[1, { busId: 1, name: 'Bus 1', branchId: 1, guest: false }]]) }));
  on('GET', /^\/admin\/reports\/fuel/, { buses: [{ id: 1, name: 'Bus 1', km: 300, litres: 40, cost: 4000, kmPerL: 10, check: 'review', expected: 30, over: 0.33 }], logs: [] });
  on('POST', '/admin/fuel', { id: 4 }, 201);
  await show(Fuel);
  await sees('+33%');
  await press('Write down fuel');
  await type('Fuel (L)', '40');
  await type('Paid (৳)', '4000');
  await press('Save');
  await waitFor(() => expect(sent('POST', '/admin/fuel')).toHaveLength(1));
  expect(sent('POST', '/admin/fuel')[0].body).toEqual({ bus_id: 1, litres: 40, cost: 4000, odometer: null });
});

test('trip cost shows what it was spent on, and the margin of each route', async () => {
  await given();
  on('GET', /^\/admin\/reports\/cost/, { month: '2026-12', trips: 4, total: 10000, km: 200, riders: 100, kinds: { fuel: 6000, toll: 4000 }, loose: 0, routes: [{ id: 2, name: 'North line', trips: 4, cost: 10000, bill: 3000 }], costs: [] });
  await show(Cost);
  await sees('North line');
  await sees('+17%');
  expect(screen.getAllByText('Toll').length).toBeGreaterThan(0);
});

test('compliance: a bus whose service ends soon can be blocked', async () => {
  await given();
  on('GET', '/admin/compliance', [{ key: 's1', kind: 'service', title: 'Service', id: 1, name: 'Bus 1', branchId: 1, until: now + 3 * 86_400_000, blocked: false }, { key: 'a2', kind: 'access', title: 'Driver access', id: 21, name: 'Rahim', branchId: 1, until: now - 1000, phone: '01711000000' }]);
  on('PATCH', '/admin/buses/1', { ok: true });
  on('PATCH', '/admin/users/21', { ok: true });
  await show(Compliance);
  await sees('Block trips');
  await press('Block trips');
  await waitFor(() => expect(sent('PATCH', '/admin/buses/1')).toHaveLength(1));
  expect(sent('PATCH', '/admin/buses/1')[0].body).toEqual({ blocked: true });
  await press('30 days more');
  await waitFor(() => expect(sent('PATCH', '/admin/users/21')).toHaveLength(1));
  expect(sent('PATCH', '/admin/users/21')[0].body.access_until).toBeGreaterThan(now + 29 * 86_400_000);
});

test('a branch admin sees the vendors but only a company admin adds or changes one', async () => {
  await given({ ...DISPATCHER, name: 'Bina Branch', level: 'branch', can: ['view', 'routes', 'buses', 'people', 'approve', 'trips', 'branch'] });
  on('GET', /^\/admin\/reports\/vendors/, { month: '2026-12', vendors: [{ id: 1, name: 'Rahman Travels', phone: '', target: 95, penalty: 0, penaltyPer: 0, rate: 0, buses: 1, trips: 2, measured: 0, percent: null, broken: 0, missed: 0, delaySec: null, bill: 0, list: [] }] });
  await show(Vendors);
  await sees('Rahman Travels');
  expect(screen.queryByText('Add a vendor')).toBeNull();
  await press('Rahman Travels');
  await sees('no trip measured');
  expect(screen.queryByText('Edit')).toBeNull();
  expect(sent('GET', /^\/admin\/reports\/vendors\?month=\d{4}-\d{2}$/).length).toBeGreaterThan(0);
});
