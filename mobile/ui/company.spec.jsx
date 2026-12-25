// The company pages: branches, the settings of a branch, team and access, the organization's settings, the plan.
// The pretend server answers with the shapes of server/src (branches.js, api.js, relations.js, planner.js, duty.js, media.js).
import { given, show, sees, screen, fireEvent, on, asked, waitFor, act, COMPANY, DISPATCHER, BRANCHES } from './helpers.jsx';
import Branches from '../src/admin/pages/Branches.jsx';
import Branch, { BranchSettings } from '../src/admin/pages/Branch.jsx';
import Team from '../src/admin/pages/Team.jsx';
import Org from '../src/admin/pages/Org.jsx';
import Billing from '../src/admin/pages/Billing.jsx';

const BRANCH_ADMIN = { ...COMPANY, id: 1, name: 'Bina Branch', level: 'branch', can: ['view', 'routes', 'buses', 'people', 'approve', 'trips', 'branch'], branchIds: [1], billing: undefined };
const CODED = BRANCHES.map((b) => ({ ...b, address: `${b.name} road 1`, joinCode: `JOIN${b.id}AB`, managers: b.id === 1 ? ['Bina Branch'] : [] }));
const ORG = { name: 'Demo Transport', joinCode: 'ORGCODE8', maxBuses: 5, buses: 3, base: { name: 'Main campus', lat: 23.8, lng: 90.4 }, costs: true, secureParcels: false, duty: { on: false, shifts: [], checkout: null } };
const TEAM = [
  { id: 1, name: 'Asha Admin', email: 'admin@demo.test', phone: null, level: 'company', trackAll: false, vendorId: null, branchIds: [], me: true },
  { id: 2, name: 'Rahim North', email: 'rahim@demo.test', phone: '01711000000', level: 'branch', trackAll: true, vendorId: null, branchIds: [1], me: false },
  { id: 3, name: 'Sumi South', email: 'sumi@demo.test', phone: null, level: 'dispatcher', trackAll: false, vendorId: null, branchIds: [2], me: false },
];
const RULES = { route: { level: 'stop' }, branch: { level: 'warn' }, vehicle_paper: { level: 'warn' }, driver_paper: { level: 'warn' }, service: { level: 'warn' }, overlap: { level: 'stop', value: 10 }, rest: { level: 'off', value: 30 }, hours: { level: 'off', value: 10 }, parcel_branch: { level: 'stop' }, speed: { level: 'warn', value: 80 } };
const DAY = 86_400_000, future = new Date(Date.now() + 40 * DAY), ahead = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, '0')}-${String(future.getDate()).padStart(2, '0')}`;
const PLANNING = { plans: [], runs: [], holidays: [{ id: 7, branchId: null, date: ahead, name: 'Victory Day' }, { id: 8, branchId: 1, date: ahead, name: 'North fair' }, { id: 9, branchId: 2, date: ahead, name: 'South fair' }], shifts: [{ id: 4, branchId: null, name: 'Day shift', starts: '08:00' }] };
const BILL = { state: 'trial', until: Date.now() + 5 * DAY, cutoff: Date.now() + 12 * DAY, daysLeft: 5, remindDays: 7, pricePerBus: 400, maxBuses: 5, monthly: 2000, graceDays: 7, payTo: 'bKash 01700000000 (merchant)', payments: [{ id: 1, amount: 2000, method: 'bkash', reference: 'TX12345', months: 1, buses: 5, pricePerBus: 400, from: Date.now() - 30 * DAY, until: Date.now() - DAY, at: Date.now() - 31 * DAY }] };
const sent = (method, path) => asked.filter((r) => r.method === method && r.path === path);
const last = (text) => screen.getAllByText(text).at(-1);
const press = (text) => fireEvent.press(last(text));
const typeIn = (label, value) => fireEvent.changeText(screen.getAllByLabelText(label).at(-1), value);

describe('branches', () => {
  test('a company admin sees each branch with its counts and makes a new one', async () => {
    await given();
    on('GET', '/admin/branches', CODED);
    on('POST', '/admin/branches', { id: 3 }, 201);
    await show(Branches);
    await sees('North');
    await sees('N · 2 buses, 1 on the road · 30 riders');
    await press('New branch');
    await typeIn('Name', 'Uttara Depot');
    await waitFor(() => expect(screen.getByDisplayValue('UTT-03')).toBeTruthy());
    await typeIn('Address (optional)', 'Sector 4');
    await press('Create branch');
    await waitFor(() => expect(sent('POST', '/admin/branches').length).toBe(1));
    expect(sent('POST', '/admin/branches')[0].body).toEqual({ name: 'Uttara Depot', code: 'UTT-03', address: 'Sector 4', copy_routes_from: null });
  });
  test('a bad code is not sent', async () => {
    await given();
    await show(Branches);
    await press('New branch');
    await typeIn('Name', 'Mirpur');
    await typeIn('Short code', 'M');
    await press('Create branch');
    await sees('Use 2 to 12 letters, digits or - in the code.');
    expect(sent('POST', '/admin/branches')).toHaveLength(0);
  });
  test('without branches it says that none are needed for one location', async () => {
    await given();
    on('GET', '/admin/branches', []);
    await show(Branches);
    await sees('You have no branches');
  });
  test('a dispatcher may not open it', async () => {
    await given(DISPATCHER);
    await show(Branches);
    await sees('You may not do this.');
    expect(screen.queryByText('New branch')).toBeNull();
  });
});

describe('the settings of a branch', () => {
  test('a company admin pauses it, renames it and deletes it', async () => {
    await given();
    on('GET', '/admin/branches', CODED);
    on('PATCH', '/admin/branches/1', { ok: true });
    on('DELETE', '/admin/branches/1', undefined, 204);
    await show(BranchSettings, { id: 1 });
    await sees('Pause branch');
    await press('Pause branch');
    await sees('Pause North?');
    await press('Pause branch');
    await waitFor(() => expect(sent('PATCH', '/admin/branches/1')[0]?.body).toEqual({ status: 'paused' }));
    await press('Name, code and address');
    await sees('Branch name');
    await typeIn('Branch name', 'North Depot');
    await press('Save');
    await waitFor(() => expect(sent('PATCH', '/admin/branches/1')[1]?.body).toEqual({ name: 'North Depot' }));
    await waitFor(() => expect(screen.queryByText('Branch name')).toBeNull()); // back on the settings
    await press('Delete branch');
    await sees('Delete North?');
    await press('Delete branch');
    await waitFor(() => expect(sent('DELETE', '/admin/branches/1')).toHaveLength(1));
  });
  test('its code to join can be made new, and its holidays get one more', async () => {
    await given();
    on('GET', '/admin/branches', CODED);
    on('GET', '/admin/planning', PLANNING);
    on('PATCH', '/admin/branches/1', { ok: true });
    on('POST', '/admin/holidays', { id: 10 }, 201);
    await show(BranchSettings, { id: 1 });
    await press('Code to join');
    await sees('JOIN1AB');
    await press('New code');
    await sees('Make a new code?');
    await press('New code');
    await waitFor(() => expect(sent('PATCH', '/admin/branches/1')[0]?.body).toEqual({ new_code: true }));
    await fireEvent.press(screen.getAllByLabelText('Back').at(-1));
    await press('Holidays');
    await sees('North fair');
    expect(screen.queryByText('South fair')).toBeNull(); // another branch's
    await typeIn('Name', 'Founders day');
    await typeIn('Date', ahead);
    await press('Add');
    await waitFor(() => expect(sent('POST', '/admin/holidays')[0]?.body).toEqual({ date: ahead, name: 'Founders day', branch_id: 1 }));
  });
  test('a branch admin opens their own branch from the menu, and cannot delete it', async () => {
    await given(BRANCH_ADMIN);
    on('GET', '/admin/branches', [CODED[0]]);
    await show(Branch);
    await sees('Pause branch');
    expect(screen.queryByText('Delete branch')).toBeNull();
    await press('Who works in this branch');
    await sees('Only a company admin can change this.');
    await sees('Branch admin: Bina Branch');
  });
  test('a dispatcher may not change it', async () => {
    await given(DISPATCHER);
    on('GET', '/admin/branches', [CODED[0]]);
    await show(Branch);
    await sees('You may not do this.');
    expect(screen.queryByText('Pause branch')).toBeNull();
  });
});

describe('team and access', () => {
  test('the team with roles and branches; a new person joins with access to one branch', async () => {
    await given();
    on('GET', '/admin/team', TEAM);
    on('GET', '/admin/vendors', []);
    on('POST', '/admin/users', { id: 9 }, 201);
    await show(Team);
    await sees('Rahim North');
    await sees('Asha Admin (you)');
    await sees('3 people. A company admin works in every branch, the others only in theirs.');
    await press('Add a person to the team');
    await typeIn('Full name', 'Nila New');
    await typeIn('Email', 'Nila@Demo.test');
    await typeIn('Password for the first login', 'short');
    await press('Add to the team');
    await sees('The password needs 8 characters or more.');
    expect(sent('POST', '/admin/users')).toHaveLength(0);
    await typeIn('Password for the first login', 'longenough1');
    await press('Dispatcher');
    await press('Add to the team');
    await sees('Choose at least one branch.');
    await fireEvent.press(screen.getAllByLabelText(/^In which branches\?/).at(-1));
    await press('South');
    await press('Done');
    await press('Add to the team');
    await waitFor(() => expect(sent('POST', '/admin/users')).toHaveLength(1));
    expect(sent('POST', '/admin/users')[0].body).toEqual({ name: 'Nila New', email: 'nila@demo.test', password: 'longenough1', role: 'admin', access: { level: 'dispatcher', branch_ids: [2], track_all: false, vendor_id: null } });
    await sees('Nila New is in the team. Tell them to log in with nila@demo.test and the password you chose.');
  });
  test('the access of someone changes, and someone leaves the team', async () => {
    await given();
    on('GET', '/admin/team', TEAM);
    on('GET', '/admin/vendors', []);
    on('PUT', '/admin/users/2/access', { ok: true });
    on('DELETE', '/admin/users/3', undefined, 204);
    await show(Team);
    await press('Rahim North');
    await press('Change access');
    await sees('Access of Rahim North');
    await press('Company admin');
    await press('Save access');
    await waitFor(() => expect(sent('PUT', '/admin/users/2/access')[0]?.body).toEqual({ level: 'company', branch_ids: [], track_all: false, vendor_id: null }));
    await press('Sumi South');
    await press('Remove from the team');
    await sees('Remove Sumi South from the team?');
    await press('Delete');
    await waitFor(() => expect(sent('DELETE', '/admin/users/3')).toHaveLength(1));
  });
  test('the branch filter shows who works there, and permissions are shown for one role', async () => {
    await given();
    on('GET', '/admin/team', TEAM);
    on('GET', '/admin/vendors', []);
    await show(Team);
    await sees('Sumi South');
    await fireEvent.press(screen.getAllByLabelText(/^Branch:/)[0]);
    await press('North');
    await waitFor(() => expect(screen.queryByText('Sumi South')).toBeNull());
    expect(screen.getAllByText('Asha Admin (you)').length).toBeGreaterThan(0);
    await press('Roles and permissions');
    await sees('Create or delete a branch');
    await fireEvent.press(screen.getAllByLabelText(/^Role:/).at(-1));
    await press('Dispatcher');
    await waitFor(() => expect(screen.getAllByText('Own branch').length).toBeGreaterThan(3));
  });
  test('a dispatcher may not open the team, and nothing is asked', async () => {
    await given(DISPATCHER);
    await show(Team);
    await sees('You may not do this.');
    expect(sent('GET', '/admin/team')).toHaveLength(0);
    expect(screen.queryByText('Add a person to the team')).toBeNull();
  });
  test('a failed team list says why and asks again', async () => {
    await given();
    on('GET', '/admin/team', { error: 'Database is down' }, 500);
    on('GET', '/admin/vendors', []);
    await show(Team);
    await sees('Database is down'); // with the last list that was kept, or alone with "Try again"
    expect(screen.queryAllByText('Try again').length + screen.queryAllByText('Rahim North').length).toBeGreaterThan(0);
  });
});

describe('organization settings', () => {
  test('the company page: name, money, a new code', async () => {
    await given();
    on('GET', '/admin/org', ORG);
    on('PATCH', '/admin/org', { ok: true });
    await show(Org);
    await press('Company');
    await sees('Main campus');
    await sees('ORGCODE8');
    await typeIn('Name', 'Demo Transport Ltd');
    await press('Save');
    await waitFor(() => expect(sent('PATCH', '/admin/org')[0]?.body).toEqual({ name: 'Demo Transport Ltd' }));
    await fireEvent(screen.getByLabelText('Show costs'), 'valueChange', false);
    await waitFor(() => expect(sent('PATCH', '/admin/org')[1]?.body).toEqual({ costs: false }));
    await press('New code');
    await press('New code');
    await waitFor(() => expect(sent('PATCH', '/admin/org')[2]?.body).toEqual({ new_code: true }));
  });
  test('routes and trips: secure parcels, holidays and shifts of the whole organization', async () => {
    await given();
    on('GET', '/admin/org', ORG);
    on('GET', '/admin/planning', PLANNING);
    on('PATCH', '/admin/org', { ok: true });
    on('POST', '/admin/shifts', { id: 5 }, 201);
    await show(Org);
    await press('Routes and trips');
    await sees('Victory Day');
    await sees('Day shift');
    expect(screen.queryByText('North fair')).toBeNull();
    await fireEvent(screen.getByLabelText('Ask for the code'), 'valueChange', true);
    await waitFor(() => expect(sent('PATCH', '/admin/org')[0]?.body).toEqual({ secure_parcels: true }));
    const names = screen.getAllByLabelText('Name');
    await fireEvent.changeText(names.at(-1), 'Night');
    await typeIn('Starts at', '9.30 pm');
    await fireEvent.press(screen.getAllByText('Add').at(-1));
    await sees('The time is not right. Write it like 07:30.');
    await typeIn('Starts at', '21:30');
    await fireEvent.press(screen.getAllByText('Add').at(-1));
    await waitFor(() => expect(sent('POST', '/admin/shifts')[0]?.body).toEqual({ starts: '21:30', name: 'Night', branch_id: null }));
  });
  test('duty: on with the usual check-out, a shift, and off after checking out who is still on duty', async () => {
    await given();
    let duty = ORG.duty;
    on('GET', '/admin/org', () => ({ ...ORG, duty }));
    on('PATCH', '/admin/org', (req) => { duty = req.body.duty; return { ok: true }; });
    on('GET', '/admin/duty/open', { list: [{ id: 5, driverId: 8, branchId: 1, name: 'Karim Driver', shift: null, in: Date.now() - 3_600_000, driving: false, mine: true }] });
    on('POST', '/admin/duty/5/out', { ok: true });
    await show(Org);
    await press('Duty');
    await fireEvent(await waitFor(() => screen.getByLabelText('Drivers check in')), 'valueChange', true);
    await sees('Turn on driver duty');
    await press('Turn on');
    await waitFor(() => expect(sent('PATCH', '/admin/org')[0]?.body).toEqual({ duty: { on: true, shifts: [], checkout: { kind: 'time', at: '18:00' } } }));
    await sees('Shifts of duty');
    await typeIn('Name', 'Morning');
    await typeIn('From', '06:00');
    await typeIn('To', '14:00');
    await press('Add shift');
    await waitFor(() => expect(sent('PATCH', '/admin/org')[1]?.body.duty.shifts).toEqual([{ name: 'Morning', from: '06:00', to: '14:00' }]));
    await fireEvent(screen.getByLabelText('Drivers check in'), 'valueChange', false);
    await sees('1 drivers still on duty');
    await press('Check out all and turn off');
    await waitFor(() => expect(sent('POST', '/admin/duty/5/out')).toHaveLength(1));
    await waitFor(() => expect(sent('PATCH', '/admin/org')[2]?.body.duty.on).toBe(false));
  });
  test('rules and speed: a level and a number', async () => {
    await given();
    on('GET', '/admin/rules', RULES);
    on('PUT', '/admin/rules', RULES);
    await show(Org);
    await press('Rules and speed');
    await sees('Speed limit');
    const allow = screen.getAllByText('Allow');
    await fireEvent.press(allow.at(-1)); // the speed limit is the last rule
    await waitFor(() => expect(sent('PUT', '/admin/rules')[0]?.body).toEqual({ speed: { level: 'off' } }));
    await typeIn('Limit (km/h)', '2000');
    await press('Save');
    await sees('Write a whole number from 1 to 1440.');
    await typeIn('Limit (km/h)', '70');
    await press('Save');
    await waitFor(() => expect(sent('PUT', '/admin/rules')[1]?.body).toEqual({ speed: { value: 70 } }));
  });
  test('notifications say where they are switched on', async () => {
    await given();
    on('GET', '/admin/org', ORG);
    await show(Org);
    await press('Notifications');
    await sees('This is done on the website only.');
  });
  test('a failed answer says why', async () => {
    await given();
    on('GET', '/admin/org', { error: 'Server is restarting' }, 503);
    await show(Org);
    await press('Company');
    await sees('Server is restarting');
  });
  test('a dispatcher may not open them', async () => {
    await given(DISPATCHER);
    await show(Org);
    await sees('You may not do this.');
    expect(screen.queryByText('Rules and speed')).toBeNull();
  });
});

describe('plan and billing', () => {
  test('the plan, what to pay, the payments; a receipt needs its transaction ID', async () => {
    await given();
    on('GET', '/admin/billing', BILL);
    on('GET', '/files', []);
    await show(Billing);
    await sees('Trial');
    await sees('৳2,000');
    await sees('bKash 01700000000 (merchant)');
    await sees(/^Your trial ends in 5 days/);
    await sees(/bKash · TX12345/);
    await press('Send receipt');
    await sees('Write the transaction ID.');
    await typeIn('Transaction ID', 'TX999');
    await press('Send receipt');
    await sees('Choose a picture of the receipt.');
    expect(asked.filter((r) => r.method === 'POST' && r.path.startsWith('/files'))).toHaveLength(0);
  });
  test('what a plan costs comes from the server, and why not', async () => {
    await given();
    const plans = { daily: { minDays: 1, maxDays: 29, maxBuses: 15, rates: [{ upTo: 7, price: 18 }, { upTo: 29, price: 17 }], oneBranchUnder: 7 }, monthly: { minDays: 30, maxDays: 30, maxBuses: 50, rates: [{ upTo: 30, price: 16 }] }, enterprise: { minDays: 1, maxDays: 366, minBuses: 51, maxBuses: null, contact: true } };
    on('GET', '/admin/billing', { ...BILL, state: 'paid', plan: 'monthly', days: 30, daysLeft: 20, remindDays: 2, plans });
    on('GET', '/admin/billing/quote', () => ({ plan: 'monthly', amount: 2464, lines: [{ kind: 'buses', buses: 5, days: 30, price: 16, amount: 2400 }, { kind: 'extra', vehicles: 4, amount: 64 }] }));
    on('GET', '/files', []);
    await show(Billing);
    await sees('Monthly, 30 days');
    await sees(/30 days at once. Up to 50 buses/);
    await sees('5 buses × 30 days × ৳16');
    await sees('Vehicles above the plan: 4');
    await sees('৳2,464');
    expect(screen.queryByText(/ends in 20 days/)).toBeNull();
  });
  test('no payments yet', async () => {
    await given();
    on('GET', '/admin/billing', { ...BILL, state: 'paid', daysLeft: 40, payments: [] });
    on('GET', '/files', []);
    await show(Billing);
    await sees('No payments yet.');
    expect(screen.queryByText(/^Your trial ends/)).toBeNull();
  });
  test('a dispatcher may not see the plan', async () => {
    await given(DISPATCHER);
    await show(Billing);
    await sees('You may not do this.');
    expect(sent('GET', '/admin/billing')).toHaveLength(0);
  });
});

afterAll(async () => { await act(async () => {}); });
