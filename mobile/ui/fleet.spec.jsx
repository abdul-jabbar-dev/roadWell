// The vehicle and people pages: Transport (vehicles, types, vendors, papers, fuel and costs) and People (riders, drivers).
// The page of another group that a person page opens is a stand-in, so that these tests test these pages alone.
jest.mock('../src/admin/pages/Team.jsx', () => { const React = require('react'), { Text } = require('react-native'); return { __esModule: true, default: () => React.createElement(Text, null, 'Team page') }; });
import { given, show, sees, screen, fireEvent, on, asked, waitFor, COMPANY, DISPATCHER } from './helpers.jsx';
import Transport from '../src/admin/pages/Transport.jsx';
import People from '../src/admin/pages/People.jsx';
import FleetBus from '../src/admin/pages/FleetBus.jsx';
import FleetTypes from '../src/admin/pages/FleetTypes.jsx';
import VendorList from '../src/admin/pages/VendorList.jsx';
import FleetPapers from '../src/admin/pages/FleetPapers.jsx';
import PersonPage from '../src/admin/pages/PersonPage.jsx';
import { FuelPage, CostPage } from '../src/admin/pages/FleetMoney.jsx';

const NOW = Date.now(), DAY = 86_400_000;
const BRANCH = { ...COMPANY, name: 'Bina Branch', level: 'branch', can: ['view', 'routes', 'buses', 'people', 'approve', 'trips', 'branch'], branchIds: [1] };
const ROUTES = [{ id: 1, name: 'Route A', branch_id: 1, color: '#ff0000', stops: [] }, { id: 2, name: 'Route South', branch_id: 2, color: '#00aa00', stops: [] }];
const TYPES = [{ id: 3, name: 'Minibus', category: 'passenger', seats: 32, loadKg: null, needs: ['seats'], status: 'active' }, { id: 4, name: 'Covered van', category: 'parcel', seats: null, loadKg: 3000, needs: ['cod'], status: 'draft' }];
const BUSES = [
  { busId: 5, name: 'Bus 5', plate: 'DHA-1', branchId: 1, typeId: 3, defaultRouteId: 1, defaultDriverId: 10, status: null, icon: 'bus', audience: 'all', guest: false, online: true, paused: false, trip: { id: 77, driverName: 'Karim', seats: { offered: 32, free: 20 } } },
  { busId: 6, name: 'Bus 6', plate: 'CTG-2', branchId: 2, typeId: null, defaultRouteId: null, defaultDriverId: null, status: 'broken', icon: 'truck', audience: 'all', guest: false, trip: null },
  { busId: 8, name: 'Hired van', plate: 'X-1', branchId: 1, guest: true, trip: null },
];
const FLEET = [{ id: 5, vendorId: 2, vendor: 'Rahman Travels', kmPerL: 4.5, serviceDue: NOW + 2 * DAY, blocked: false }, { id: 6, vendorId: null, vendor: null, kmPerL: null, serviceDue: null, blocked: true }];
const VENDORS = [{ id: 2, name: 'Rahman Travels', phone: '01700000000', target: 95, penalty: 500, rate: 3000 }];
const PEOPLE = [
  { id: 9, name: 'Nadia New', email: 'nadia@x.test', role: 'rider', status: 'pending', phone: null, tripPhone: null, priority: false, memberId: null, branchId: 1, driverType: 'permanent', accessUntil: null, vendorId: null },
  { id: 10, name: 'Karim', email: 'karim@x.test', role: 'driver', status: 'active', phone: '01711000000', tripPhone: '01811000000', priority: false, memberId: 'D-10', branchId: 1, driverType: 'contract', accessUntil: NOW + 3 * DAY, vendorId: 2 },
  { id: 11, name: 'Rina Rider', email: 'rina@x.test', role: 'rider', status: 'active', phone: '01911000000', tripPhone: null, priority: false, memberId: 'S-11', branchId: 1, driverType: 'permanent', accessUntil: null, vendorId: null },
  { id: 12, name: 'Sohel South', email: 'sohel@x.test', role: 'rider', status: 'active', phone: null, tripPhone: null, priority: true, memberId: null, branchId: 2, driverType: 'permanent', accessUntil: null, vendorId: null },
];
function server() {
  on('GET', '/buses', BUSES);
  on('GET', '/admin/fleet', FLEET);
  on('GET', '/admin/types', TYPES);
  on('GET', '/routes', ROUTES);
  on('GET', '/admin/users', PEOPLE);
  on('GET', '/admin/vendors', VENDORS);
  on('GET', '/admin/org', { name: 'Demo Transport', joinCode: 'JOIN42', maxBuses: 10, buses: 2, costs: true, secureParcels: false, duty: { on: false } });
  on('GET', '/files', []);
  on('GET', /^\/admin\/links\//, { onDelete: ['3 trips of the past'], onKeep: ['Route A'], facts: [], groups: [] });
  on('POST', '/admin/buses', { id: 20 }, 201);
  on('GET', '/admin/vehicles', [{ id: 5, name: 'Bus 5', plate: 'DHA-1', branchId: 1, off: false }, { id: 7, name: 'Old bus', plate: 'OLD-7', branchId: 1, off: true }]);
  on('PUT', /^\/admin\/buses\/\d+\/active$/, { ok: true });
  on('PATCH', /^\/admin\/buses\/\d+$/, { ok: true });
  on('DELETE', /^\/admin\/buses\/\d+$/, undefined, 204);
  on('PATCH', /^\/admin\/users\/\d+$/, { ok: true });
  on('POST', '/admin/users', { id: 30 }, 201);
}
function vendorReport() {
  const month = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
  on('GET', '/admin/reports/vendors', { month, vendors: [{ ...VENDORS[0], penaltyPer: 500, buses: 1, trips: 20, measured: 20, percent: 90, broken: 1, missed: 2, penalty: 2500, bill: 57500, delaySec: 300, list: [{ id: 1, startAt: NOW - DAY, route: 'Route A', bus: 'Bus 5', driver: 'Karim', delay: 400, km: 12 }] }] });
}
const pressAll = (text) => fireEvent.press(screen.getAllByText(text)[0]);
const pressLast = (text) => fireEvent.press(screen.getAllByText(text).at(-1)); // the one in the window on top
const sent = (method, path) => asked.filter((r) => r.method === method && r.path === path);
const typeIn = (label, text) => fireEvent.changeText(screen.getByLabelText(label), text);

beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => jest.restoreAllMocks());

// Failures first: a page shows the last answer it had, and before these tests there is none.
test('a failed list of people says so and can ask again', async () => {
  await given(); server();
  on('GET', '/admin/users', { error: 'Server is down' }, 500);
  await show(People);
  await sees('Try again');
});
test('a failed list of vehicles says so and can ask again', async () => {
  await given(); server();
  on('GET', '/buses', { error: 'Server is down' }, 500);
  await show(Transport);
  await sees('Try again');
  on('GET', '/buses', BUSES);
  await pressAll('Try again');
  await sees('Bus 5');
});

// ---------- vehicles ----------
test('Transport lists the own vehicles of the organization with their state, owner and service due', async () => {
  await given(); server();
  await show(Transport);
  await sees('Bus 5');
  await sees('Bus 6');
  expect(screen.queryByText('Hired van')).toBeNull(); // a vehicle from outside is no vehicle of ours
  await sees('On a trip');
  await sees('Broken down');
  await sees(/Rahman Travels/);
  await sees('Service due');
  for (const w of ['Transport types', 'Vendors', 'Papers and dates', 'Fuel check', 'Trip cost', 'Add a vehicle']) expect(screen.getAllByText(w).length).toBeGreaterThan(0);
});

test('a new vehicle is sent with its name, plate, type, usual route and driver', async () => {
  await given(); server();
  await show(Transport);
  await sees('Bus 5');
  await pressAll('Add a vehicle');
  await typeIn('Name', 'Bus 9');
  await typeIn('Number plate', 'DHA-9');
  await fireEvent.press(screen.getByLabelText('Transport type: No type'));
  await pressLast('Minibus');
  await fireEvent.press(screen.getByLabelText('Route (optional): None'));
  await pressLast('Route A');
  await pressLast('Add vehicle');
  await waitFor(() => expect(sent('POST', '/admin/buses')).toHaveLength(1));
  expect(sent('POST', '/admin/buses')[0].body).toEqual({ name: 'Bus 9', plate: 'DHA-9', icon: 'bus', audience: 'all', branch_id: null, type_id: 3, default_route_id: 1, default_driver_id: null });
});

test('a vehicle without a plate is not sent', async () => {
  await given(); server();
  await show(Transport);
  await sees('Bus 5');
  await pressAll('Add a vehicle');
  await typeIn('Name', 'Bus 9');
  await pressLast('Add vehicle');
  await sees('The plate needs at least 2 characters.');
  expect(sent('POST', '/admin/buses')).toHaveLength(0);
});

test('on the page of a vehicle each change is sent at once, and delete asks first and says what goes with it', async () => {
  await given(); server();
  await show(FleetBus, { id: 5 });
  await sees('Bus 5 · DHA-1');
  await fireEvent.press(screen.getByLabelText('Condition: Working'));
  await pressLast('Full');
  await waitFor(() => expect(sent('PATCH', '/admin/buses/5').at(-1)?.body).toEqual({ status: 'full' }));
  await fireEvent(screen.getByLabelText('Block trips of this vehicle'), 'valueChange', true);
  await waitFor(() => expect(sent('PATCH', '/admin/buses/5').at(-1)?.body).toEqual({ blocked: true }));
  await fireEvent.press(screen.getByLabelText('Owner: Rahman Travels'));
  await pressLast('Our own vehicle');
  await waitFor(() => expect(sent('PATCH', '/admin/buses/5').at(-1)?.body).toEqual({ vendor_id: null }));
  await pressAll('Delete the vehicle');
  await sees(/3 trips of the past/);
  expect(sent('DELETE', '/admin/buses/5')).toHaveLength(0);
  await pressLast('Delete');
  await waitFor(() => expect(sent('DELETE', '/admin/buses/5')).toHaveLength(1));
});

test('a vehicle is deactivated after a question, and activated again from the list', async () => {
  await given(); server();
  await show(FleetBus, { id: 5 });
  await sees('Bus 5 · DHA-1');
  await pressAll('Deactivate');
  await sees(/Its schedules need another vehicle/);
  expect(sent('PUT', '/admin/buses/5/active')).toHaveLength(0);
  await pressLast('Deactivate');
  await waitFor(() => expect(sent('PUT', '/admin/buses/5/active')[0]?.body).toEqual({ active: false }));
  await show(Transport);
  await sees('Deactivated vehicles');
  await pressAll('Old bus');
  on('PUT', '/admin/buses/7/active', { error: 'x', code: 'swap_used' }, 409);
  await pressLast('Activate');
  await sees(/One vehicle a day can take the place/);
  expect(sent('PUT', '/admin/buses/7/active')[0].body).toEqual({ active: true });
});

test('the next service and km per litre are checked before they are sent', async () => {
  await given(); server();
  await show(FleetBus, { id: 5 });
  await sees('Km per litre');
  await pressAll('Km per litre');
  await typeIn('Km per litre (optional)', 'abc');
  await pressLast('Save');
  await sees('The number is not right.');
  await typeIn('Km per litre (optional)', '5.5');
  await pressLast('Save');
  await waitFor(() => expect(sent('PATCH', '/admin/buses/5').at(-1)?.body).toEqual({ km_per_l: 5.5 }));
  await pressAll('Next service');
  await typeIn('Next service (optional)', '2027-01-31');
  await pressLast('Save');
  await waitFor(() => expect(sent('PATCH', '/admin/buses/5').at(-1)?.body).toEqual({ service_due: new Date(2027, 0, 32).getTime() }));
});

test('seats of a running trip can be taken out of use', async () => {
  await given(); server();
  on('GET', '/trips/77/seats', { tripId: 77, active: true, booking: true, offered: 4, boarded: 1, reserved: 0, walkOn: 0, phones: 0, free: 3, seats: [{ seat: '1A', state: 'boarded' }, { seat: '1B', state: 'free' }, { seat: '1C', state: 'out' }, { seat: '1D', state: 'free' }] });
  on('PUT', '/admin/buses/5/seats-out', { ok: true });
  await show(FleetBus, { id: 5 });
  await sees('Seats out of use');
  await pressAll('Seats out of use');
  await sees('1B');
  await fireEvent.press(screen.getByLabelText('Seat 1B, Free'));
  await pressLast('Take out of use');
  await waitFor(() => expect(sent('PUT', '/admin/buses/5/seats-out')[0]?.body).toEqual({ seats: ['1B', '1C'] }));
});

test('a dispatcher sees the vehicles but changes nothing', async () => {
  await given(DISPATCHER); server();
  await show(Transport);
  await sees('Bus 5');
  for (const w of ['Add a vehicle', 'Vendors', 'Papers and dates', 'Fuel check']) expect(screen.queryByText(w)).toBeNull();
  expect(screen.queryByText('Bus 6')).toBeNull(); // another branch
});
test('a branch admin does not change transport types', async () => {
  await given(BRANCH); server();
  await show(FleetTypes);
  await sees('Minibus');
  expect(screen.queryByText('Add a type')).toBeNull();
});

test('an empty list of vehicles says so', async () => {
  await given(); server();
  on('GET', '/buses', []);
  await show(Transport);
  await sees('No vehicles yet. Add the first one.');
});

// ---------- types, vendors, papers, money ----------
test('types: the usual ones start an empty list, and a new type is sent with what its category carries', async () => {
  await given(); server();
  on('GET', '/admin/types', []);
  on('POST', '/admin/types/usual', undefined, 201);
  on('POST', '/admin/types', { id: 9 }, 201);
  await show(FleetTypes);
  await sees('No types yet');
  await pressAll('Add the usual types');
  await waitFor(() => expect(sent('POST', '/admin/types/usual')).toHaveLength(1));
  await pressAll('Add a type');
  await typeIn('Name', 'Pickup');
  await pressLast('Parcel');
  await typeIn('Most it may load, in kg', '1000');
  await pressLast('Save');
  await waitFor(() => expect(sent('POST', '/admin/types')).toHaveLength(1));
  expect(sent('POST', '/admin/types')[0].body).toEqual({ name: 'Pickup', category: 'parcel', seats: null, load_kg: 1000, needs: [], status: 'active' });
});

test('vendors: how each did in the month', async () => {
  await given(); server();
  vendorReport();
  on('POST', '/admin/vendors', { id: 3 }, 201);
  await show(VendorList);
  await sees('Rahman Travels');
  await sees('Below target');
  await pressAll('Rahman Travels');
  await sees('Penalty, estimated');
  await sees('Route A');
});
test('a new vendor is sent', async () => {
  await given(); server(); vendorReport();
  on('POST', '/admin/vendors', { id: 3 }, 201);
  await show(VendorList);
  await sees('Rahman Travels');
  await pressAll('Add a vendor');
  await typeIn('Name', 'Dhaka Wheels');
  await typeIn('You pay per trip (BDT)', '2500');
  await pressLast('Save');
  await waitFor(() => expect(sent('POST', '/admin/vendors')).toHaveLength(1));
  expect(sent('POST', '/admin/vendors')[0].body).toEqual({ name: 'Dhaka Wheels', phone: '', target: 95, penalty: 0, rate: 2500 });
});

test('papers that end: a vehicle can be blocked and a driver gets thirty days more', async () => {
  await given(); server();
  on('GET', '/admin/compliance', [
    { key: 'f1', kind: 'bus', title: 'Fitness certificate', id: 5, name: 'Bus 5', branchId: 1, until: NOW + 3 * DAY, blocked: false },
    { key: 'a10', kind: 'access', title: 'Driver access', id: 10, name: 'Karim', branchId: 1, until: NOW - DAY, phone: '01711000000' },
    { key: 's6', kind: 'service', title: 'Service', id: 6, name: 'Bus 6', branchId: 2, until: NOW + 90 * DAY, blocked: true },
  ]);
  await show(FleetPapers);
  await sees('Fitness certificate');
  await sees('Driver access');
  expect(screen.queryByText('Service')).toBeNull(); // not within 30 days
  await pressAll('Fitness certificate');
  await pressLast('Block trips of this vehicle');
  await waitFor(() => expect(sent('PATCH', '/admin/buses/5')[0]?.body).toEqual({ blocked: true }));
  await pressAll('Driver access');
  await pressLast('30 days more');
  await waitFor(() => expect(sent('PATCH', '/admin/users/10')).toHaveLength(1));
  expect(sent('PATCH', '/admin/users/10')[0].body.access_until).toBeGreaterThan(NOW + 29 * DAY);
});

test('fuel is checked and written down', async () => {
  await given(); server();
  on('GET', '/admin/reports/fuel', { buses: [{ id: 5, name: 'Bus 5', km: 400, litres: 120, cost: 13000, kmPerL: 4.5, check: 'review', expected: 88.9, over: 0.35 }], logs: [{ id: 1, at: NOW - DAY, busId: 5, bus: 'Bus 5', litres: 60, cost: 6500, odometer: 12000, by: 'Karim', file: null }] });
  on('POST', '/admin/fuel', { id: 2 }, 201);
  await show(FuelPage);
  await sees('Review');
  await sees('+35%');
  await pressAll('Write down fuel');
  await typeIn('Fuel, in litres', '40');
  await typeIn('Paid (BDT)', '4300');
  await pressLast('Save fuel');
  await waitFor(() => expect(sent('POST', '/admin/fuel')).toHaveLength(1));
  expect(sent('POST', '/admin/fuel')[0].body).toEqual({ bus_id: 5, litres: 40, cost: 4300, odometer: null });
});
test('the trip cost of a month, per route', async () => {
  await given(); server();
  on('GET', '/admin/reports/cost', { month: '2026-12', trips: 10, total: 50000, km: 1000, riders: 200, kinds: { fuel: 30000, toll: 20000 }, loose: 0, routes: [{ id: 1, name: 'Route A', trips: 10, cost: 50000, bill: 6000 }], costs: [{ id: 4, at: NOW - DAY, bus: 'Bus 5', kind: 'toll', amount: 200, note: '', by: 'Asha', file: null }] });
  await show(CostPage);
  await sees('Route A');
  await sees('+17%');
  await sees('Toll · ৳200');
});

// ---------- people ----------
test('People shows who waits first, and letting in or adding a driver sends the right request', async () => {
  await given(); server();
  await show(People);
  await sees('Waiting to join (1)');
  await sees('Nadia New');
  await sees('JOIN42');
  await sees('Rina Rider');
  await pressAll('Let in');
  await waitFor(() => expect(sent('PATCH', '/admin/users/9')[0]?.body).toEqual({ status: 'active' }));
  await pressAll('Add a driver');
  await typeIn('Name', 'Jamal');
  await typeIn('Fixed phone number', '01555000000');
  await typeIn('Email', 'Jamal@X.test');
  await typeIn('Password', 'secret12');
  await pressLast('Add driver');
  await waitFor(() => expect(sent('POST', '/admin/users')).toHaveLength(1));
  expect(sent('POST', '/admin/users')[0].body).toEqual({ name: 'Jamal', email: 'jamal@x.test', phone: '01555000000', password: 'secret12', role: 'driver', branch_id: null, driver_type: 'permanent' });
  await sees(/Jamal is a driver now/);
});

test('People filters by role and search', async () => {
  await given(); server();
  await show(People);
  await sees('Karim');
  await fireEvent.press(screen.getAllByRole('radio')[2]); // drivers
  await waitFor(() => expect(screen.queryByText('Rina Rider')).toBeNull());
  await sees('Karim');
});

test('a dispatcher only lets people in: no adding, no deleting', async () => {
  await given(DISPATCHER); server();
  await show(People);
  await sees('Nadia New');
  expect(screen.queryByText('Add a driver')).toBeNull();
  expect(screen.queryByText('Sohel South')).toBeNull(); // another branch
  await sees('Let in');
});
test('a dispatcher deletes nobody on the page of a person', async () => {
  await given(DISPATCHER); server();
  await show(PersonPage, { id: 11 });
  await sees('Rina Rider');
  expect(screen.queryByText('Delete this person')).toBeNull();
});

test('the page of a rider: priority, phone, and what they see in particular', async () => {
  await given(); server();
  on('GET', '/admin/sight/person/11', { things: [{ kind: 'bus', id: 6, says: 'hide', name: 'Bus 6', goods: false }], trips: [{ id: 70, name: 'Van, 3 Dec 10:00' }] });
  on('PUT', '/admin/sight/person/11', { ok: true });
  await show(PersonPage, { id: 11 });
  await sees('Rina Rider');
  await fireEvent(screen.getByLabelText('Priority rider'), 'valueChange', true);
  await waitFor(() => expect(sent('PATCH', '/admin/users/11').at(-1)?.body).toEqual({ priority: true }));
  await sees('What this rider sees');
  await fireEvent.press(screen.getByLabelText('Show or hide a route: Choose'));
  await pressLast('Route A');
  await waitFor(() => expect(sent('PUT', '/admin/sight/person/11').at(-1)?.body).toEqual({ kind: 'route', ref_id: 1, says: 'hide' }));
  await fireEvent.press(screen.getByLabelText('Delete: Bus 6'));
  await waitFor(() => expect(sent('PUT', '/admin/sight/person/11').at(-1)?.body).toEqual({ kind: 'bus', ref_id: 6, says: null }));
  await pressAll('Phone');
  await typeIn('Phone', 'abc');
  await pressLast('Save');
  await sees(/phone number is not right/i);
  expect(sent('PATCH', '/admin/users/11').filter((r) => 'phone' in r.body)).toHaveLength(0);
});

test('the page of a driver: the fixed number is not changed; contract and delete', async () => {
  await given(); server();
  on('DELETE', '/admin/users/10', undefined, 204);
  await show(PersonPage, { id: 10 });
  await sees('Karim');
  await sees('01711000000 · fixed');
  await sees(/For trips: 01811000000/);
  await fireEvent.press(screen.getByLabelText('Contract: Contract'));
  await pressLast('Temporary');
  await waitFor(() => expect(sent('PATCH', '/admin/users/10').at(-1)?.body).toEqual({ driver_type: 'temporary' }));
  await sees('Papers');
  await pressAll('Delete this person');
  await pressLast('Delete');
  await waitFor(() => expect(sent('DELETE', '/admin/users/10')).toHaveLength(1));
});

