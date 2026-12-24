// The trip pages of the admin app: the tab, one trip, a new trip, past trips, the bill, the seats, messages, instant links.
import { given, show, sees, screen, fireEvent, waitFor, act, on, asked, COMPANY, DISPATCHER } from './helpers.jsx';
import { setLive } from '../src/common/live.js';
import Trips from '../src/admin/pages/Trips.jsx';
import Trip from '../src/admin/pages/Trip.jsx';
import TripForm from '../src/admin/pages/TripForm.jsx';
import TripTalk from '../src/admin/pages/TripTalk.jsx';
import Seats from '../src/admin/pages/Seats.jsx';
import TripMove from '../src/admin/pages/TripMove.jsx';

// The map of a trip's way (common/Way.jsx, mapbits.jsx) also sets the map library's cache when it loads: quiet here too.
/* global jest */
jest.mock('@maplibre/maplibre-react-native', () => {
  const React = require('react'), { View } = require('react-native');
  const Box = ({ children }) => React.createElement(View, null, children);
  return new Proxy({ __esModule: true, OfflineManager: { setMaximumAmbientCacheSize: async () => {} } }, { get: (o, k) => (k in o ? o[k] : Box) });
});

const VIEWER = { ...DISPATCHER, name: 'Vera View', can: ['view'] };
const NOW = Date.now();
const RUNNING = { busId: 1, name: 'Bus 1', plate: 'DHA-11', branchId: 1, online: true, seenAt: NOW, routeId: 5, driverId: 7, typeId: 1, guest: false, etas: [{ stopId: 12, name: 'Mall', seconds: 300 }], passed: [11], waiting: false,
  trip: { id: 9, type: 'passenger', rev: 1, title: null, seats: { offered: 40, free: 30, aboard: 10, booking: true }, load: null, instant: false, direction: 'incoming', driverName: 'Rahim', driverPhone: '01711111111', startAt: NOW - 600_000, expectedEnd: NOW + 1_800_000, arrival: null } };
const OTHER = { ...RUNNING, busId: 3, name: 'Bus 3', plate: 'DHA-33', driverId: 6, trip: { ...RUNNING.trip, id: 15, driverName: 'Selim' } };
const FREE = { busId: 2, name: 'Bus 2', plate: 'DHA-22', branchId: 1, online: false, typeId: 1, guest: false, defaultDriverId: 8, defaultRouteId: 5, trip: null, etas: [] };
const BOARD = { planned: [], notices: [], trips: [{ id: 9, branchId: 1, busId: 1, routeId: 5, routeName: 'Uttara line', color: '#5666b0', busName: 'Bus 1', plate: 'DHA-11', driverName: 'Rahim', startAt: NOW - 600_000, expectedEnd: NOW + 1_800_000, active: true, type: 'passenger', custom: false, note: '', stops: [{ id: 11, name: 'Gate', at: NOW - 600_000 }, { id: 12, name: 'Mall', at: NOW + 300_000 }] }] };
const LINKS = { kind: 'trip', id: 9, branchId: 1, name: 'Trip 9', active: true, busId: 1, seats: true, load: false, instant: false, facts: [['Left', '24 Dec, 08:00'], ['Kind', 'passenger']],
  groups: [{ title: 'Driven by', total: 1, items: [{ kind: 'route', id: 5, name: 'Uttara line', more: 'to the base', tone: null }] }, { title: 'Riders', total: 1, items: [{ kind: 'person', id: 20, booking: 31, name: 'Mita', more: 'seat 1A, reserved, Gate', tone: null }] }], onDelete: [], onKeep: [] };
const BILL = { id: 9, busId: 1, bus: 'Bus 1', driver: 'Rahim', name: 'Uttara line', startAt: NOW - 600_000, endedAt: null, total: 200, lines: [{ key: 'cost-4', kind: 'toll', amount: 200, litres: null, note: 'bridge', at: NOW, by: 'Rahim', file: null }] };
const live = (...buses) => act(async () => { setLive({ buses: new Map(buses.map((b) => [b.busId, b])), linked: true, waiting: { 12: 2 }, spots: [{ id: 4, tripId: 9, stopId: 12, lat: 23.9, lng: 90.4, n: 2 }], talk: {}, cargo: {} }); });
const press = async (text) => { await sees(text); await fireEvent.press(screen.getAllByText(text)[0]); };
const sent = (method, path) => asked.filter((r) => r.method === method && r.path === path);

test('the tab lists what is on the road, with its route, and opens one trip', async () => {
  await given();
  on('GET', '/board', BOARD);
  on('GET', '/admin/links/trip/9', LINKS);
  await live(RUNNING, FREE);
  await show(Trips);
  await sees('Uttara line');
  expect(screen.getAllByText(/Rahim/).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/2 waiting/).length).toBeGreaterThan(0);
  expect(screen.getAllByText('Start a trip').length).toBe(1);
  await press('Uttara line');
  await sees('Trip 9');
  await sees('Mita');
});

test('a viewer only looks: no new trip, no instant links, no actions on a trip', async () => {
  await given(VIEWER);
  on('GET', '/board', BOARD);
  on('GET', '/admin/links/trip/9', LINKS);
  await live(RUNNING);
  await show(Trips);
  await sees('Uttara line');
  expect(screen.queryByText('Start a trip')).toBeNull();
  expect(screen.queryByText('Instant')).toBeNull();
  await press('Uttara line');
  await sees('Mita');
  expect(screen.queryByText('End the trip')).toBeNull();
  expect(screen.queryByText('Message the driver')).toBeNull();
  expect(screen.getAllByText('Where it was and when').length).toBe(1);
});

test('nothing on the road says so', async () => {
  await given();
  on('GET', '/board', { trips: [], planned: [], notices: [] });
  await live();
  await show(Trips);
  await sees('No trip is on the road now');
});

test('one trip: the office ends it after asking', async () => {
  await given();
  on('GET', '/board', BOARD);
  on('GET', '/admin/links/trip/9', LINKS);
  on('GET', '/admin/trips/9/bill', BILL);
  on('POST', '/admin/trips/9/end', { ok: true });
  await live(RUNNING);
  await show(Trip, { id: 9 });
  await sees('Mita');
  await sees('Bill of this trip');
  await press('End the trip');
  await sees('End the trip of Bus 1?');
  const buttons = screen.getAllByText('End the trip');
  await fireEvent.press(buttons[buttons.length - 1]);
  await waitFor(() => expect(sent('POST', '/admin/trips/9/end').length).toBe(1));
});

test('a dispatcher sees no bill: costs are for those who look after vehicles', async () => {
  await given(DISPATCHER);
  on('GET', '/board', BOARD);
  on('GET', '/admin/links/trip/9', LINKS);
  await live(RUNNING);
  await show(Trip, { id: 9 });
  await sees('Mita');
  expect(screen.getAllByText('End the trip').length).toBe(1);
  expect(screen.queryByText('Bill of this trip')).toBeNull();
  expect(sent('GET', '/admin/trips/9/bill').length).toBe(0);
});

test('a trip that is gone, or of another branch, says so', async () => {
  await given();
  on('GET', '/board', BOARD);
  on('GET', '/admin/links/trip/44', { error: 'Not found' }, 404);
  await live();
  await show(Trip, { id: 44 });
  await sees('This trip was not found');
});

test('the bill: a cost is added and one is deleted', async () => {
  await given();
  on('GET', '/board', BOARD);
  on('GET', '/admin/links/trip/9', LINKS);
  on('GET', '/admin/trips/9/bill', BILL);
  on('POST', '/admin/costs', { id: 5 }, 201);
  on('DELETE', '/admin/costs/4', undefined, 204);
  await live(RUNNING);
  await show(Trip, { id: 9 });
  await sees('Toll: ৳200');
  await press('Add a cost');
  await sees('Add a cost to this trip');
  await fireEvent.changeText(screen.getByLabelText('Paid (৳)'), '150');
  await fireEvent.changeText(screen.getByLabelText('Note (optional)'), 'parking');
  await press('Save');
  await waitFor(() => expect(sent('POST', '/admin/costs')[0]?.body).toEqual({ bus_id: 1, trip_id: 9, kind: 'toll', amount: 150, note: 'parking' }));
  await fireEvent.press(screen.getByLabelText('Delete: Toll, ৳200'));
  await sees('Delete: Toll, ৳200?');
  const yes = screen.getAllByText('Delete');
  await fireEvent.press(yes[yes.length - 1]);
  await waitFor(() => expect(sent('DELETE', '/admin/costs/4').length).toBe(1));
});

test('a new trip: the vehicle brings its driver and route, the way is planned, and it starts', async () => {
  await given();
  on('GET', '/admin/types', [{ id: 1, name: 'Bus', category: 'passenger', seats: 40, loadKg: null, needs: ['seats'], status: 'active' }]);
  on('GET', '/admin/users', [{ id: 8, name: 'Karim', role: 'driver', status: 'active', branchId: 1, phone: '01722222222', tripPhone: null }, { id: 30, name: 'Rider Ria', role: 'rider', status: 'active', branchId: 1 }]);
  on('GET', '/routes', [{ id: 5, name: 'Uttara line', branch_id: 1, stops: [{ id: 11, name: 'Gate', lat: 23.8, lng: 90.4 }, { id: 12, name: 'Mall', lat: 23.9, lng: 90.4 }] }]);
  on('GET', '/base', { name: 'Office', lat: 23.7, lng: 90.4 });
  on('GET', '/places', []);
  on('POST', '/admin/plan', { stops: [{ id: 11, name: 'Gate', lat: 23.8, lng: 90.4, via: [], offset: 0 }, { id: 12, name: 'Mall', lat: 23.9, lng: 90.4, via: [], offset: 600 }], meters: 5000, seconds: 600, custom: false, path: [], last: null });
  on('POST', '/admin/trips/check', { checks: [], buses: [{ id: 2, level: 'ok', why: [] }], drivers: [{ id: 8, level: 'ok', why: [] }] });
  on('POST', '/admin/trips', { id: 10, warnings: [], filled: null }, 201);
  await live(FREE);
  await show(TripForm, {});
  await sees('New trip');
  await fireEvent.press(screen.getByLabelText('Vehicle: Choose'));
  await press('Bus 2, DHA-22');
  await waitFor(() => expect(screen.getByLabelText('Driver: Karim')).toBeTruthy());
  expect(screen.getByLabelText('Route: Uttara line')).toBeTruthy();
  await sees('Gate');
  await waitFor(() => expect(sent('POST', '/admin/trips/check').length).toBeGreaterThan(0));
  await press('Start the trip now');
  await waitFor(() => expect(sent('POST', '/admin/trips').length).toBe(1));
  const body = sent('POST', '/admin/trips')[0].body;
  expect(body).toMatchObject({ type: 'passenger', bus_id: 2, driver_id: 8, route_id: 5, direction: 'incoming', audience: 'all', note: '' });
  expect(body.stops.map((s) => s.id)).toEqual([11, 12]);
  expect(body.stops[1].at - body.stops[0].at).toBe(600_000);
});

test('a new trip is not sent without a vehicle', async () => {
  await given();
  on('GET', '/admin/types', []);
  on('GET', '/admin/users', []);
  on('GET', '/routes', []);
  on('GET', '/base', { name: 'Office', lat: 23.7, lng: 90.4 });
  on('GET', '/places', []);
  on('POST', '/admin/trips/check', { checks: [], buses: [], drivers: [] });
  await live();
  await show(TripForm, {});
  await press('Start the trip now');
  await sees('Choose a vehicle first.');
  expect(sent('POST', '/admin/trips').length).toBe(0);
});

test('past trips of a day, and one of them opened', async () => {
  await given();
  on('GET', '/board', BOARD);
  on('GET', /^\/history\?date=/, [{ id: 1, trip_id: 9, bus_id: 1, branch_id: 1, started: NOW - 7_200_000, ended: NOW - 3_600_000, route_name: 'Uttara line', bus_name: 'Bus 1', plate: 'DHA-11', driver_name: 'Rahim', driver_type: 'permanent', trip_type: 'passenger', riders: { carried: 25, gotOff: 0, absent: 1, seats: 40 }, stops: [{ seq: 1, stop_name: 'Gate', ts: NOW - 7_000_000, delay_sec: 30 }], events: [{ ts: NOW - 6_000_000, type: 'net_lost', value: null }], topSpeed: 12 }]);
  await live();
  await show(Trips);
  await press('Past trips');
  await sees(/25 carried/);
  await sees('Passengers');
  await press('Uttara line');
  await sees('Stops passed');
  await sees('Internet lost');
  await sees('1. Gate');
});

test('a day without trips says so', async () => {
  await given();
  on('GET', '/board', BOARD);
  on('GET', /^\/history\?date=/, []);
  await live();
  await show(Trips);
  await press('Past trips');
  await sees('No trips on this day.');
});

test('a message to the driver: a ring, then their own words', async () => {
  await given();
  on('GET', '/admin/trips/9/messages', [{ id: 1, kind: 'text', text: 'Hello', by: 'Asha Admin', at: NOW - 60_000, deliveredAt: NOW - 50_000, seenAt: null }]);
  on('POST', '/admin/trips/9/messages', (req) => ({ id: 2, kind: req.body.text ? 'text' : 'poke', text: req.body.text ?? null, by: 'Asha Admin', at: NOW }), 201);
  await live(RUNNING);
  await show(TripTalk, { id: 9 });
  await sees('Hello');
  await sees('On the phone');
  await press('Only ring the phone');
  await waitFor(() => expect(sent('POST', '/admin/trips/9/messages')[0]?.body).toEqual({}));
  await press('অফিসে ফোন করুন (Call the office)');
  await waitFor(() => expect(sent('POST', '/admin/trips/9/messages')[1]?.body).toEqual({ text: 'অফিসে ফোন করুন' }));
  await fireEvent.changeText(screen.getByLabelText('Your message'), 'Wait at the gate');
  await press('Send');
  await waitFor(() => expect(sent('POST', '/admin/trips/9/messages')[2]?.body).toEqual({ text: 'Wait at the gate' }));
});

test('the seats: a free seat is given to a guest', async () => {
  await given();
  const map = { tripId: 9, rev: 1, active: true, booking: true, offered: 4, boarded: 1, reserved: 1, walkOn: 0, phones: 0, free: 2, absent: [],
    seats: [{ seat: '1A', state: 'reserved', booking: { id: 31, seat: '1A', name: 'Mita', state: 'reserved', at: NOW } }, { seat: '1B', state: 'boarded', booking: { id: 32, seat: '1B', name: '', state: 'boarded', at: NOW, boardedAt: NOW } }, { seat: '1C', state: 'free' }, { seat: '1D', state: 'free' }] };
  on('GET', '/trips/9/seats', map);
  on('POST', '/trips/9/seats', { ...map, free: 1 }, 201);
  await live(RUNNING);
  await show(Seats, { id: 9 });
  await sees('Seat map: Bus 1');
  await fireEvent.press(screen.getByLabelText('Seat 1C, Free'));
  await fireEvent.changeText(screen.getByLabelText('Name of a guest'), 'Guest Gita');
  await press('Give this seat');
  await waitFor(() => expect(sent('POST', '/trips/9/seats')[0]?.body).toEqual({ seat: '1C', name: 'Guest Gita' }));
});

test('riders move to another running trip', async () => {
  await given();
  on('GET', '/admin/links/trip/9', LINKS);
  on('POST', '/admin/trips/9/move', { seats: 1, parcels: 0, left: [] });
  await live(RUNNING, OTHER);
  await show(TripMove, { id: 9, name: 'Bus 1' });
  await sees('Mita');
  await fireEvent.press(screen.getByLabelText('To which trip?: Choose'));
  await press('Bus 3');
  await press('Move (1)');
  await waitFor(() => expect(sent('POST', '/admin/trips/9/move')[0]?.body).toEqual({ to: 15, seats: [31], parcels: [] }));
  await sees('Moved');
});

test('instant links: listed, and one is cancelled after asking', async () => {
  await given();
  on('GET', '/board', BOARD);
  on('GET', '/admin/instant', [{ id: 3, state: 'waiting', branchId: 1, type: 'Microbus', vehicle: '', plate: '', driverName: 'Outside Ola', driverPhone: '01733333333', to: 'Mall', note: '', riders: false, createdAt: NOW - 60_000, expiresAt: NOW + 86_000_000, tripId: null, startAt: null, endedAt: null, carries: [] }]);
  on('DELETE', '/admin/instant/3', undefined, 204);
  await live();
  await show(Trips);
  await press('Instant');
  await sees('Microbus');
  await press('Cancel');
  await sees('Cancel this trip?');
  await press('Cancel the trip');
  await waitFor(() => expect(sent('DELETE', '/admin/instant/3').length).toBe(1));
});

test('a company admin of the whole organization sees the trips of every branch', async () => {
  await given(COMPANY);
  on('GET', '/board', BOARD);
  await live({ ...RUNNING, branchId: 2 });
  await show(Trips);
  await sees('Uttara line');
});

test('another vehicle goes on with a running trip', async () => {
  await given();
  on('GET', '/board', BOARD);
  on('GET', '/admin/links/trip/9', LINKS);
  on('GET', '/admin/trips/9/bill', BILL);
  on('GET', '/admin/users', [{ id: 8, name: 'Karim', role: 'driver', status: 'active', branchId: 1 }]);
  on('POST', '/admin/trips/check', { checks: [], buses: [{ id: 2, level: 'warn', why: ['Its papers end soon'] }], drivers: [{ id: 8, level: 'ok', why: [] }] });
  on('PATCH', '/admin/trips/9', { ok: true, warnings: [] });
  await live(RUNNING, FREE);
  await show(Trip, { id: 9 });
  await press('Change vehicle or driver');
  await sees('Change the trip of Bus 1');
  await waitFor(() => expect(screen.getByLabelText('Vehicle: Keep Bus 1')).toBeTruthy());
  await fireEvent.press(screen.getByLabelText('Vehicle: Keep Bus 1'));
  await press('Bus 2, DHA-22 (Warning)');
  await sees('Its papers end soon');
  await fireEvent.changeText(screen.getByLabelText('Why? (optional)'), 'Engine');
  const go = screen.getAllByText('Change vehicle or driver');
  await fireEvent.press(go[go.length - 1]);
  await waitFor(() => expect(sent('PATCH', '/admin/trips/9')[0]?.body).toEqual({ bus_id: 2, reason: 'Engine', notice: true }));
});

test('an instant trip gets a link, which is shown once', async () => {
  await given();
  on('GET', '/board', BOARD);
  on('GET', '/admin/instant', []);
  on('GET', '/admin/types', [{ id: 4, name: 'Microbus', category: 'passenger', seats: 11, loadKg: null, needs: [], status: 'active' }]);
  on('GET', '/places', [{ id: 6, branchId: 1, name: 'Mall', kind: 'other', lat: 23.9, lng: 90.4 }]);
  on('GET', '/base', { name: 'Office', lat: 23.7, lng: 90.4 });
  on('POST', '/admin/instant', { id: 7, token: 'secret-token', expiresAt: NOW + 86_400_000, parcel: null }, 201);
  await live();
  await show(Trips);
  await press('Instant');
  await sees('No instant trip in the last 7 days.');
  await press('Instant trip: make a link');
  await fireEvent.press(screen.getByLabelText('What kind of vehicle?: Choose'));
  await press('Microbus');
  await fireEvent.press(screen.getByLabelText('Where does it go?: The driver knows'));
  await press('Mall');
  await fireEvent.changeText(screen.getByLabelText('Driver’s phone (optional)'), '01733333333');
  await press('Make the link');
  await waitFor(() => expect(sent('POST', '/admin/instant')[0]?.body).toMatchObject({ type_id: 4, driver_phone: '01733333333', to: { name: 'Mall', lat: 23.9, lng: 90.4 }, riders: false, branch_id: null }));
  await sees('The link is ready');
  await sees(/#go\/secret-token$/);
});

test('who waits for a trip, stop by stop, with their names', async () => {
  await given();
  on('GET', '/board', BOARD);
  on('GET', '/admin/links/trip/9', LINKS);
  on('GET', '/admin/trips/9/bill', BILL);
  on('GET', '/waiting/people', [{ name: 'Nina', memberId: 'S-12', phone: '01744444444', priority: true, since: NOW - 120_000 }]);
  await live(RUNNING);
  await show(Trip, { id: 9 });
  await sees('2 waiting');
  await fireEvent.press(screen.getAllByText('Mall')[screen.getAllByText('Mall').length > 1 ? 1 : 0]);
  await sees('Nina');
  expect(asked.some((r) => r.path === '/waiting/people?spot=4')).toBe(true);
});
