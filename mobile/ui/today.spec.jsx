// The map library is plain Views here (ui/setup.js); the cache of map pieces has nothing to keep.
jest.mock('@maplibre/maplibre-react-native', () => {
  const React = require('react'), { View } = require('react-native');
  const Box = ({ children }) => React.createElement(View, null, children);
  const quiet = { setMaximumAmbientCacheSize: async () => {} };
  return new Proxy({ __esModule: true, OfflineManager: quiet }, { get: (o, k) => (k in o ? o[k] : Box) });
});
// The pages of other groups that Today opens: stand-ins, so that these tests test Today alone.
jest.mock('../src/admin/pages/TripForm.jsx', () => { const React = require('react'), { Text } = require('react-native'); return { __esModule: true, default: (props) => React.createElement(Text, null, `TripForm page ${JSON.stringify(props)}`) }; });
jest.mock('../src/admin/pages/Schedules.jsx', () => { const React = require('react'), { Text } = require('react-native'); return { __esModule: true, default: (props) => React.createElement(Text, null, `Schedules page ${JSON.stringify(props)}`) }; });
jest.mock('../src/admin/pages/Routes.jsx', () => { const React = require('react'), { Text } = require('react-native'); return { __esModule: true, default: (props) => React.createElement(Text, null, `Routes page ${JSON.stringify(props)}`) }; });
jest.mock('../src/admin/pages/Transport.jsx', () => { const React = require('react'), { Text } = require('react-native'); return { __esModule: true, default: (props) => React.createElement(Text, null, `Transport page ${JSON.stringify(props)}`) }; });
jest.mock('../src/admin/pages/People.jsx', () => { const React = require('react'), { Text } = require('react-native'); return { __esModule: true, default: (props) => React.createElement(Text, null, `People page ${JSON.stringify(props)}`) }; });
import { given, show, sees, screen, fireEvent, on, asked, act, waitFor, DISPATCHER } from './helpers.jsx';
import { setLive } from '../src/admin/live.js';
import Today from '../src/admin/pages/Today.jsx';
import LiveMap from '../src/admin/pages/LiveMap.jsx';
import Tell from '../src/admin/pages/Tell.jsx';

const NOW = Date.now();
const STOPS = [{ id: 1, name: 'Gate', lat: 23.8, lng: 90.4 }, { id: 2, name: 'Mirpur', lat: 23.81, lng: 90.41 }];
const ROUTES = [{ id: 1, name: 'Route A', branch_id: 1, color: '#ff0000', stops: STOPS, path: [[23.8, 90.4], [23.81, 90.41]] }, { id: 2, name: 'Route South', branch_id: 2, color: '#00aa00', stops: [{ id: 5, name: 'Port', lat: 23.7, lng: 90.3 }] }];
const BOARD = {
  trips: [
    { id: 77, branchId: 1, busId: 5, routeId: 1, direction: 'incoming', routeName: 'Route A', color: '#ff0000', active: true, startAt: NOW - 600_000, stops: STOPS, path: null },
    { id: 78, branchId: 2, busId: 6, routeId: 2, direction: 'incoming', routeName: 'Route South', color: '#00aa00', active: true, startAt: NOW - 900_000, stops: [] },
    { id: 80, branchId: 1, busId: 9, routeId: 1, direction: 'incoming', routeName: 'Route A', busName: 'Bus 9', driverName: 'Sami', active: false, endedAt: null, startAt: NOW + 3_600_000, stops: STOPS },
  ],
  planned: [],
  notices: [{ id: 3, text: 'Road closed at Gate', route_id: 1, branch_id: null, created_at: NOW - 60_000, route_name: 'Route A' }, { id: 4, text: 'North gate opens late', route_id: null, branch_id: 1, created_at: NOW - 30_000, route_name: null }],
};
const bus5 = { busId: 5, name: 'Bus 5', plate: 'DHA-1', branchId: 1, routeId: 1, online: true, seenAt: NOW, lat: 23.805, lng: 90.405, heading: 0, speed: 10, accuracy: 8, delaySec: 30, etas: [{ stopId: 2, name: 'Mirpur', seconds: 240 }], trip: { id: 77, driverName: 'Karim', driverPhone: '01711000000', startAt: NOW - 600_000, routeId: 1, direction: 'incoming' } };
const bus6 = { busId: 6, name: 'Bus 6', plate: 'CTG-2', branchId: 2, routeId: 2, online: false, seenAt: NOW - 120_000, lostAt: NOW - 180_000, link: { kind: 'net', since: NOW - 180_000, ms: 180_000 }, lat: 23.7, lng: 90.3, trip: { id: 78, driverName: 'Rahim', driverPhone: '01811000000', routeId: 2, direction: 'incoming' } };
const bus7 = { busId: 7, name: 'Bus 7', plate: 'DHA-7', branchId: 1, routeId: 1, online: false, seenAt: NOW - 3_600_000, status: 'broken' };
const PEOPLE = [{ id: 9, name: 'Nadia New', email: 'nadia@x.test', role: 'rider', status: 'pending', branchId: 1 }, { id: 10, name: 'Karim', role: 'driver', status: 'active', branchId: 1 }, { id: 11, name: 'Rider R', role: 'rider', status: 'active', branchId: 1 }];

function server() {
  on('GET', '/routes', ROUTES);
  on('GET', '/board', BOARD);
  on('GET', '/admin/users', PEOPLE);
  on('GET', '/admin/planning', { plans: [], runs: [{ id: 41, name: 'Morning run', branchId: 1, startAt: NOW + 1_800_000, state: 'waiting', problem: { text: 'No driver' } }], holidays: [], shifts: [] });
  on('GET', '/admin/parcels/differing', [{ id: 31, branchId: 1, item: 'Thread', busName: 'Bus 5', items: [{ id: 1, name: 'Thread', qty: 10, loaded: 8, received: null, unit: 'carton' }], differs: 'open' }]);
  on('GET', '/admin/figures', { trips: 40, measured: 20, onTime: 15, delaySec: 240 });
  on('GET', '/admin/costs/running', { 77: 500, 78: 0 });
  on('GET', '/files', []);
  on('GET', /^\/admin\/trips\/\d+\/messages$/, [{ id: 1, kind: 'text', text: 'Hello', by: 'Asha Admin', at: NOW - 60_000, deliveredAt: NOW - 50_000, seenAt: null }]);
}
const live = (o = {}) => act(async () => { setLive({ buses: new Map([[5, bus5], [6, bus6], [7, bus7]]), linked: true, arrived: true, waiting: { 1: 3, 2: 1 }, sos: [], costs: [], spots: [], talk: {}, cargo: {}, ...o }); });
const pressAll = (text) => fireEvent.press(screen.getAllByText(text)[0]);
const pressLast = (text) => fireEvent.press(screen.getAllByText(text).at(-1)); // the one in the window on top
const sent = (method, path) => asked.filter((r) => r.method === method && r.path === path);

beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(async () => { await live({ buses: new Map(), linked: false }); jest.restoreAllMocks(); });

test('Today draws the day of a company: trips on the road, what needs the office, coming trips, notices and figures', async () => {
  await given(); server(); await live();
  await show(Today);
  await sees('Live now');
  await sees('Route A');
  await sees('Route South');
  await sees('Bus 7: broke down');
  await sees('Parcel #31: the count differs');
  await sees('Morning run');
  await sees('1 want to join');
  await sees('Road closed at Gate');
  await sees('75%');
  await sees('৳500');
  await sees('Bus 9 · Sami');
  expect(screen.getAllByText('Start a trip').length).toBeGreaterThan(0);
  expect(screen.getAllByText('Post a notice').length).toBeGreaterThan(0);
  await pressAll('Start a trip');
  await sees('TripForm page {}');
});

test('a vehicle that broke down on its trip: another one is sent with the same route', async () => {
  await given(); server(); await live({ buses: new Map([[7, { ...bus7, trip: { id: 79, driverName: 'Sumi', routeId: 1, direction: 'outgoing' } }]]) });
  await show(Today);
  await sees('Bus 7: broke down · Route A');
  await pressAll('Send another vehicle');
  await sees('TripForm page {"prefill":{"route":1,"direction":"outgoing"}}');
});

test('the first steps are not shown for a moment while the vehicles are still on their way', async () => {
  await given(); server(); await live({ buses: new Map(), arrived: false });
  await show(Today);
  await sees('Route A'); expect(screen.queryByText('To your first live trip')).toBeNull();
  await live({ buses: new Map() });
  await sees('To your first live trip');
});

test('the office answers an SOS, pokes a lost driver and lets a person in', async () => {
  await given(); server(); await live({ sos: [{ busId: 6, tripId: 78, branchId: 2, busName: 'Bus 6', driverName: 'Rahim', driverPhone: '01811000000', at: NOW - 30_000 }] });
  on('DELETE', '/admin/buses/6/sos', { ok: true });
  on('POST', '/admin/trips/78/messages', { id: 2, kind: 'poke', text: null }, 201);
  on('PATCH', '/admin/users/9', { ok: true });
  await show(Today);
  await sees('SOS: Bus 6'); await sees('Needs attention');
  await pressAll('Seen');
  await waitFor(() => expect(sent('DELETE', '/admin/buses/6/sos').length).toBe(1));
  await pressAll('Poke');
  await waitFor(() => expect(sent('POST', '/admin/trips/78/messages')).toEqual([expect.objectContaining({ body: {} })]));
  await pressAll('Review');
  await sees('Waiting to join');
  await pressAll('Let in');
  await waitFor(() => expect(sent('PATCH', '/admin/users/9')).toEqual([expect.objectContaining({ body: { status: 'active' } })]));
});

test('a notice is posted for a route and deleted after asking', async () => {
  await given(); server(); await live();
  on('POST', '/admin/notices', { id: 9 }, 201);
  on('DELETE', '/admin/notices/3', { ok: true });
  await show(Today);
  await sees('Road closed at Gate');
  await pressAll('Post a notice');
  await sees('The notice');
  await fireEvent.changeText(screen.getByLabelText('The notice'), 'No trips on Friday');
  await fireEvent.press(screen.getByLabelText('Route: All routes'));
  await pressLast('Route South');
  const posts = screen.getAllByText('Post a notice');
  await fireEvent.press(posts[posts.length - 1]);
  await waitFor(() => expect(sent('POST', '/admin/notices')).toEqual([expect.objectContaining({ body: { text: 'No trips on Friday', route_id: 2, branch_id: null } })]));
  await fireEvent.press(screen.getAllByLabelText('Delete notice')[0]);
  const yes = screen.getAllByText('Delete notice');
  await fireEvent.press(yes[yes.length - 1]);
  await waitFor(() => expect(sent('DELETE', '/admin/notices/3').length).toBe(1));
});

test('a parcel whose count differs is marked as seen, and a running trip shows its bill', async () => {
  await given(); server(); await live();
  on('POST', '/admin/parcels/31/seen', { ok: true });
  on('GET', '/admin/trips/77/bill', { id: 77, bus: 'Bus 5', driver: 'Karim', name: 'Route A', startAt: NOW - 600_000, total: 500, lines: [{ key: 'c1', kind: 'fuel', amount: 500, litres: 4, note: null, at: NOW, by: 'Karim', file: null }] });
  await show(Today);
  await sees('Parcel #31: the count differs');
  await pressAll('Look');
  await sees('I have seen the difference');
  await pressAll('I have seen the difference');
  await waitFor(() => expect(sent('POST', '/admin/parcels/31/seen').length).toBe(1));
  await fireEvent.press(screen.getByLabelText('Costs of Bus 5: ৳500'));
  await sees('Fuel ৳500');
});

test('a dispatcher of one branch sees its own vehicles, no costs and no company steps', async () => {
  await given(DISPATCHER); server(); await live();
  await show(Today);
  await sees('Route A');
  expect(screen.queryByText('Route South')).toBeNull(); // another branch
  expect(screen.queryByText('৳500')).toBeNull(); // costs are for who may handle vehicles
  expect(screen.queryByText('To your first live trip')).toBeNull();
  expect(screen.queryByLabelText('Delete notice')).not.toBeNull(); // the notice of the branch
  expect(screen.getAllByLabelText('Delete notice').length).toBe(1); // not the one of the whole organization
});

test('with nothing on the road and a failing server Today still says something sensible', async () => {
  await given(); on('GET', '/routes', []); on('GET', '/board', { trips: [], planned: [], notices: [] }); on('GET', '/admin/users', []); on('GET', '/admin/figures', { error: 'boom' }, 500);
  on('GET', '/admin/planning', { plans: [], runs: [] }); on('GET', '/admin/parcels/differing', []); on('GET', '/files', []); on('GET', '/admin/costs/running', {});
  await live({ buses: new Map() });
  await show(Today);
  await sees('No vehicle is on a trip. Start one with “Start a trip”.');
  await sees('No more trips today.');
  await sees('No notice.');
  await sees('Nothing now.');
});

test('the driver is told a ready message, in Bangla as drivers read it, and its state shows', async () => {
  await given(); server(); await live();
  on('POST', '/admin/trips/77/messages', { id: 2, kind: 'text', text: 'Call the office' }, 201);
  await show(() => <Tell tripId={77} onClose={() => {}} />);
  await sees('Hello');
  await sees('On the phone');
  await pressAll('Call the office');
  await waitFor(() => expect(sent('POST', '/admin/trips/77/messages')).toEqual([expect.objectContaining({ body: { text: 'অফিসে ফোন করুন' } })]));
});

test('the live map lists the vehicles and opens one with its driver and a message', async () => {
  await given(); server(); await live();
  await show(LiveMap);
  await sees('2 on the road');
  await fireEvent.press(screen.getByLabelText('All vehicles'));
  await sees('Bus 6');
  await pressLast('Bus 5');
  await sees('Karim · Online');
  await sees('36 km/h');
  await sees('Mirpur');
  await pressAll('Message');
  await sees('Only ring the phone');
});

test('someone who may only look sees the map without a message button', async () => {
  await given({ ...DISPATCHER, can: ['view'] }); server(); await live();
  await show(LiveMap);
  await fireEvent.press(screen.getByLabelText('All vehicles'));
  await pressLast('Bus 5');
  await sees('Speed');
  expect(screen.queryByText('Message')).toBeNull();
  expect(screen.getAllByText('Call').length).toBeGreaterThan(0);
});
