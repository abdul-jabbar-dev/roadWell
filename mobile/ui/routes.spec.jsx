// The pages of routes, saved places, schedules and instant trips, with a pretend server that answers as the real one.
import { given, show, sees, screen, fireEvent, waitFor, on, asked, COMPANY, DISPATCHER } from './helpers.jsx';
import Routes from '../src/admin/pages/Routes.jsx';
import RouteOne from '../src/admin/pages/RouteOne.jsx';
import RouteEdit from '../src/admin/pages/RouteEdit.jsx';
import { RouteRiders, RouteRules, RouteSight } from '../src/admin/pages/RouteMore.jsx';
import Places from '../src/admin/pages/Places.jsx';
import Schedules from '../src/admin/pages/Schedules.jsx';
import ScheduleCalendar from '../src/admin/pages/ScheduleCalendar.jsx';
import InstantTrips from '../src/admin/pages/InstantTrips.jsx';
import { dayKey } from '../src/admin/sums.js';


const RULES = { kinds: null, types: null, drivers: null, auto_seats: false, auto_parcels: false, members_only: false };
const BASE = { name: 'Campus', lat: 23.75, lng: 90.39 };
const ROUTE = {
  id: 5, org_id: 1, branch_id: 1, name: 'Uttara line', color: '#2563eb', direction: 'incoming', bill: 1500, rules: RULES, estimate: { meters: 12000, seconds: 1800 }, path: null, back: null,
  stops: [{ id: 51, route_id: 5, name: 'Depot A', lat: 23.87, lng: 90.4, seq: 1, via: null }, { id: 52, route_id: 5, name: 'Mirpur 10', lat: 23.8, lng: 90.36, seq: 2 }, { id: 53, route_id: 5, name: 'Farmgate', lat: 23.76, lng: 90.39, seq: 3 }, { id: 54, route_id: 5, name: 'Campus', lat: 23.75, lng: 90.39, seq: 4 }],
  schedules: [{ id: 9, route_id: 5, departure: '07:30', direction: 'outbound' }],
};
const SOUTH = { ...ROUTE, id: 6, branch_id: 2, name: 'South loop', schedules: [] };
const PLACES = [{ id: 3, branchId: null, name: 'Savar depot', kind: 'depot', lat: 23.85, lng: 90.26, note: 'Back gate', mine: true }, { id: 4, branchId: 1, name: 'Gulshan office', kind: 'office', lat: 23.79, lng: 90.41, note: '', mine: true }];
const USERS = [{ id: 77, name: 'Rina Rider', email: 'rina@x.test', role: 'rider', status: 'active', branchId: 1, memberId: 'R-7' }, { id: 78, name: 'Dulal Driver', email: 'd@x.test', role: 'driver', status: 'active', branchId: 1, driverType: 'permanent' }];
const VIEWER = { ...COMPANY, level: 'branch', can: ['view'], branchIds: [1] };
const body = (method, path) => asked.filter((r) => r.method === method && (typeof path === 'string' ? r.path === path : path.test(r.path))).at(-1)?.body;
const was = (method, path) => waitFor(() => expect(asked.some((r) => r.method === method && (typeof path === 'string' ? r.path === path : path.test(r.path)))).toBe(true));

function usual() {
  on('GET', '/routes', [ROUTE, SOUTH]);
  on('GET', '/base', BASE);
  on('GET', '/depots', [{ id: 51, name: 'Depot A', lat: 23.87, lng: 90.4, branch_id: 1 }]);
  on('GET', '/places', PLACES);
  on('GET', '/admin/users', USERS);
  on('GET', '/admin/types', [{ id: 1, name: 'Bus 40', category: 'passenger', seats: 40, loadKg: null, needs: [], status: 'active' }]);
  on('GET', '/admin/fleet', []);
  on('POST', '/admin/road', { path: null });
  on('GET', /^\/admin\/links\/route\/5/, { kind: 'route', id: 5, onDelete: ['2 schedules'], onKeep: ['Trips of the past'], facts: [], groups: [] });
}

test('a failed answer says why and offers to ask again', async () => {
  await given();
  on('GET', '/routes', { error: 'Server is busy' }, 500);
  await show(Routes);
  await sees('Server is busy');
  expect(screen.getByText('Try again')).toBeTruthy();
});

test('the list of routes', async () => {
  await given();
  usual();
  await show(Routes);
  await sees('Uttara line');
  expect(screen.getByText('South loop')).toBeTruthy();
  expect(screen.getByText('New route')).toBeTruthy();
});
test('a dispatcher sees the routes of their branch only, and cannot make one', async () => {
  await given(DISPATCHER);
  usual();
  await show(Routes);
  await sees('Uttara line');
  expect(screen.queryByText('South loop')).toBeNull(); // of another branch
  expect(screen.queryByText('New route')).toBeNull();
});

test('one route: stops, bill, a departure time, and deleting it with what goes with it', async () => {
  await given();
  usual();
  on('PUT', '/admin/routes/5/bill', { ok: true });
  on('POST', '/admin/routes/5/schedules', { id: 10 }, 201);
  on('DELETE', '/admin/routes/5', undefined, 204);
  await show(RouteOne, { id: 5 });
  await sees('2. Mirpur 10');
  expect(screen.getByText('Depot (start)')).toBeTruthy();
  expect(screen.getByText('Base (end)')).toBeTruthy();
  await fireEvent.press(screen.getByText('Bill per trip'));
  await fireEvent.changeText(screen.getByLabelText('Billed per trip (৳)'), '2000');
  await fireEvent.press(screen.getByText('Save'));
  await was('PUT', '/admin/routes/5/bill');
  expect(body('PUT', '/admin/routes/5/bill')).toEqual({ bill: 2000 });

  await fireEvent.press(screen.getAllByText('Add')[0]);
  await fireEvent.changeText(screen.getByLabelText('Leaves at'), '7.45');
  await fireEvent.press(screen.getAllByText('Add').at(-1));
  await was('POST', '/admin/routes/5/schedules');
  expect(body('POST', '/admin/routes/5/schedules')).toEqual({ departure: '07:45' });

  await fireEvent.press(screen.getAllByText('Delete')[0]);
  await sees('• 2 schedules');
  await fireEvent.press(screen.getAllByText('Delete').at(-1));
  await was('DELETE', '/admin/routes/5');
});

test('a dispatcher sees a route but cannot change it', async () => {
  await given(DISPATCHER);
  usual();
  await show(RouteOne, { id: 5 });
  await sees('2. Mirpur 10');
  expect(screen.queryByText('Edit route')).toBeNull();
  expect(screen.queryByText('Delete')).toBeNull();
});

test('changing a route: the order of the stops, sent with their ids', async () => {
  await given();
  usual();
  on('PUT', '/admin/routes/5', { ok: true });
  await show(RouteEdit, { route: ROUTE });
  await sees('2. Mirpur 10');
  expect(screen.getByText('The end of the route. It does not change.')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Down: Mirpur 10'));
  await sees('2. Farmgate');
  await fireEvent.press(screen.getByText('Save changes'));
  await was('PUT', '/admin/routes/5');
  const b = body('PUT', '/admin/routes/5');
  expect(b.name).toBe('Uttara line');
  expect(b.depot).toMatchObject({ id: 51, name: 'Depot A' });
  expect(b.stops.map((s) => s.id)).toEqual([53, 52]); // the base end is the server's
  expect('branch_id' in b).toBe(false);
});

test('a new route from saved places', async () => {
  await given();
  usual();
  on('POST', '/admin/routes', { id: 8 }, 201);
  await show(RouteEdit, {});
  await sees('Depot (start)');
  await fireEvent.press(screen.getByText('Set the depot'));
  await sees('First press the map to show the place.');
  await fireEvent.press(screen.getByLabelText(/^Use a saved place/));
  await fireEvent.press(screen.getAllByText('Savar depot').at(-1));
  await fireEvent.press(screen.getByText('Set the depot'));
  await sees('1. Savar depot');
  await fireEvent.press(screen.getByLabelText(/^Use a saved place/));
  await fireEvent.press(screen.getAllByText('Gulshan office').at(-1));
  await fireEvent.press(screen.getByText('Add the stop'));
  await sees('2. Gulshan office');
  await fireEvent.press(screen.getByText('Create route'));
  await sees('Give the route a name.');
  await fireEvent.changeText(screen.getByLabelText('Route name'), 'Savar line');
  await fireEvent.press(screen.getByText('Create route'));
  await was('POST', '/admin/routes');
  const b = body('POST', '/admin/routes');
  expect(b).toMatchObject({ name: 'Savar line', branch_id: null, depot: { name: 'Savar depot', lat: 23.85, lng: 90.26, via: [] }, stops: [{ name: 'Gulshan office', lat: 23.79, lng: 90.41 }] });
  expect(b.color).toMatch(/^#[0-9a-f]{6}$/);
});

test('the regular riders of a route', async () => {
  await given();
  usual();
  on('GET', '/admin/routes/5/riders', [{ id: 80, name: 'Old Rider', memberId: 'R-1', stopId: 52, stop: 'Mirpur 10', direction: 'incoming' }]);
  on('PUT', '/admin/routes/5/riders/77', { ok: true });
  await show(RouteRiders, { route: ROUTE });
  await sees('Old Rider');
  expect(screen.getByText('R-1, Mirpur 10, To the base')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText(/^Add a rider/));
  await fireEvent.press(screen.getAllByText('Rina Rider').at(-1));
  await was('PUT', '/admin/routes/5/riders/77');
  expect(body('PUT', '/admin/routes/5/riders/77')).toEqual({});
});
test('the rules of a route', async () => {
  await given();
  usual();

  on('PUT', '/admin/routes/5/rules', { ok: true });
  await show(RouteRules, { id: 5 });
  await sees('Nothing gets on by itself');
  await fireEvent.press(screen.getByText('Change the rules'));
  await fireEvent(screen.getByLabelText('Regular riders get a seat'), 'valueChange', true);
  await fireEvent.press(screen.getByText('Save rules'));
  await was('PUT', '/admin/routes/5/rules');
  expect(body('PUT', '/admin/routes/5/rules')).toEqual({ ...RULES, auto_seats: true });
});
test('who sees a route', async () => {
  await given();
  usual();

  on('GET', '/admin/sight/route/5', { goods: false, others: 'all', hideNew: false, people: [{ id: 77, name: 'Rina Rider', memberId: 'R-7', email: 'rina@x.test', says: 'hide' }] });
  on('PUT', '/admin/sight/route/5', { ok: true });
  await show(RouteSight, { id: 5, name: 'Uttara line' });
  await sees('Rina Rider');
  await fireEvent.press(screen.getByText('Only chosen riders'));
  await was('PUT', '/admin/sight/route/5');
  expect(body('PUT', '/admin/sight/route/5')).toEqual({ others: 'none', hideNew: false, show: [], hide: [77] });
});

test('saved places: change one', async () => {
  await given();
  usual();
  on('PATCH', '/admin/places/3', { ok: true });
  on('DELETE', '/admin/places/3', undefined, 204);
  await show(Places);
  await sees('Savar depot');
  await fireEvent.press(screen.getByText('Savar depot'));
  await fireEvent.changeText(screen.getByLabelText('Name'), 'Savar depot 2');
  await fireEvent.press(screen.getByText('Save changes'));
  await was('PATCH', '/admin/places/3');
  expect(body('PATCH', '/admin/places/3')).toEqual({ name: 'Savar depot 2', kind: 'depot', note: 'Back gate', lat: 23.85, lng: 90.26, branch_id: null });
});
test('deleting a saved place', async () => {
  await given();
  usual();
  on('DELETE', '/admin/places/3', undefined, 204);
  await show(Places);
  await sees('Savar depot');
  await fireEvent.press(screen.getByText('Savar depot'));
  await fireEvent.press(screen.getByText('Delete place'));
  await fireEvent.press(screen.getAllByText('Delete place').at(-1));
  await was('DELETE', '/admin/places/3');
});
test('somebody who only looks cannot change places', async () => {
  await given(VIEWER);
  usual();
  await show(Places);
  await sees('Savar depot');
  expect(screen.queryByText('Add a place')).toBeNull();
});

test('a new place needs a point on the map', async () => {
  await given();
  usual();
  await show(Places);
  await fireEvent.press(screen.getByText('Add a place'));
  await fireEvent.changeText(screen.getByLabelText('Name'), 'Gate 3');
  await fireEvent.press(screen.getAllByText('Add a place').at(-1));
  await sees('First press the map to show the place.');
  expect(asked.some((r) => r.method === 'POST' && r.path === '/admin/places')).toBe(false);
});

const TODAY = dayKey(), NOW = Date.now();
const RUN = { key: 'p4', planId: 4, runId: 3, tripId: null, name: 'Uttara morning, 07:00', branchId: 1, routeId: 5, direction: 'incoming', busId: null, driverId: null, from: NOW + 3_600_000, leaves: NOW + 3_600_000, to: NOW + 5_400_000, state: 'waiting', problem: { kind: 'bus', text: 'No bus chosen' }, busName: null, driverName: null };
const PLAN = { id: 4, minutes: 30, clash: null, branchId: 1, name: 'Uttara morning', routeId: 5, direction: 'incoming', busId: null, driverId: 78, days: '012346', departure: '07:00', from: null, until: null, skipHolidays: true, status: 'active', next: NOW + 3_600_000 };

test('the day: what needs somebody, and skipping one day', async () => {
  await given();
  usual();
  on('GET', /^\/admin\/day/, { date: TODAY, now: NOW, items: [RUN], days: [{ date: TODAY, trips: 1, problems: 1 }] });
  on('PATCH', '/admin/runs/3', { ok: true, warning: null });
  await show(Schedules);
  await sees('No bus chosen · Choose a bus');
  expect(screen.getAllByText(/Uttara morning/).length).toBeGreaterThan(0);
  await fireEvent.press(screen.getByText('No bus chosen · Choose a bus'));
  await fireEvent.press(screen.getByText('Skip this day'));
  await was('PATCH', '/admin/runs/3');
  expect(body('PATCH', '/admin/runs/3')).toEqual({ state: 'skipped' });
  expect(asked.some((r) => r.path.startsWith(`/admin/day?date=${TODAY}`))).toBe(true);
});

test('repeating trips: change one', async () => {
  await given();
  usual();
  on('GET', '/admin/planning', { plans: [PLAN], runs: [], holidays: [], shifts: [] });
  on('PATCH', '/admin/plans/4', { ok: true, warning: null });
  on('GET', /^\/admin\/day/, { date: TODAY, now: NOW, items: [], days: [] });
  await show(Schedules);
  await fireEvent.press(screen.getByText('Repeating trips'));
  await sees('07:00  Uttara morning');
  await fireEvent.press(screen.getByText('07:00  Uttara morning'));
  await fireEvent.changeText(screen.getByLabelText('Leaves at'), '7.15');
  await fireEvent.press(screen.getByText('Save changes'));
  await was('PATCH', '/admin/plans/4');
  expect(body('PATCH', '/admin/plans/4')).toEqual({ name: 'Uttara morning', route_id: 5, direction: 'incoming', bus_id: null, driver_id: 78, days: '012346', departure: '07:15', from_date: null, until_date: null, skip_holidays: true, status: 'active' });
});
test('somebody who only looks sees the schedules, nothing to change', async () => {
  await given(VIEWER);
  usual();
  on('GET', '/admin/planning', { plans: [PLAN], runs: [], holidays: [], shifts: [] });
  on('GET', /^\/admin\/day/, { date: TODAY, now: NOW, items: [], days: [] });
  await show(Schedules);
  await fireEvent.press(screen.getByText('Repeating trips'));
  await sees('07:00  Uttara morning');
  expect(screen.queryByText('New schedule')).toBeNull();
  expect(screen.queryByText('Instant trips')).toBeNull();
  expect(screen.queryByText('Holidays')).toBeNull();
});

test('holidays of the whole organization', async () => {
  await given();
  usual();
  on('GET', '/admin/planning', { plans: [], runs: [], holidays: [{ id: 2, branchId: null, date: '2027-03-26', name: 'Independence Day' }], shifts: [] });
  on('POST', '/admin/holidays', { id: 3 }, 201);
  await show(ScheduleCalendar, { kind: 'holidays' });
  await sees('Independence Day');
  await fireEvent.press(screen.getByText('Add'));
  await fireEvent.changeText(screen.getByLabelText('Name'), 'Victory Day');
  await fireEvent.changeText(screen.getByLabelText('Date'), '2027-12-16');
  await fireEvent.press(screen.getAllByText('Add').at(-1));
  await was('POST', '/admin/holidays');
  expect(body('POST', '/admin/holidays')).toEqual({ date: '2027-12-16', name: 'Victory Day', branch_id: null });
});

test('instant trips: make a link, and cancel one', async () => {
  await given();
  usual();
  on('GET', '/admin/instant', [{ id: 11, state: 'waiting', branchId: 1, type: 'Bus 40', vehicle: 'White microbus', plate: '', driverName: 'Karim', driverPhone: '01711000000', to: 'Savar depot', note: '', riders: false, createdAt: NOW - 60_000, expiresAt: NOW + 86_000_000, tripId: null, startAt: null, endedAt: null, carries: [] }]);
  on('POST', '/admin/instant', { id: 12, token: 'tok123', expiresAt: NOW + 86_400_000, parcel: null }, 201);
  on('DELETE', '/admin/instant/11', { ok: true });
  await show(InstantTrips);
  await sees('White microbus');
  await fireEvent.press(screen.getByText('White microbus'));
  await fireEvent.press(screen.getByText('Cancel the trip'));
  await fireEvent.press(screen.getAllByText('Cancel the trip').at(-1));
  await was('DELETE', '/admin/instant/11');

  await fireEvent.press(screen.getByText('Make the link'));
  await sees('What kind of vehicle?');
  await fireEvent.press(screen.getByLabelText(/^Where to/));
  await fireEvent.press(screen.getAllByText('Savar depot').at(-1));
  await fireEvent.press(screen.getAllByText('Make the link').at(-1));
  await was('POST', '/admin/instant');
  expect(body('POST', '/admin/instant')).toEqual({ type_id: 1, vehicle: '', plate: '', driver_name: '', driver_phone: '', to: { name: 'Savar depot', lat: 23.85, lng: 90.26 }, note: '', riders: false, branch_id: null });
  await sees(/#go\/tok123$/);
});
