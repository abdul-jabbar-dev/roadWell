import { given, show, sees, screen, fireEvent, COMPANY, DISPATCHER, BRANCHES } from './helpers.jsx';
import More from '../src/admin/More.jsx';
import Me from '../src/admin/Me.jsx';

test('a company admin sees every group of pages', async () => {
  await given();
  await show(More);
  await sees('Routes');
  for (const w of ['Vehicles', 'People', 'Branches', 'Team and access', 'Organization settings', 'Plan and billing']) expect(screen.getAllByText(w).length).toBeGreaterThan(0);
});
test('a dispatcher sees only the pages of the day', async () => {
  await given(DISPATCHER);
  await show(More);
  await sees('Schedules');
  for (const w of ['Routes', 'Vehicles', 'Branches', 'Plan and billing']) expect(screen.queryByText(w)).toBeNull();
});
test('me shows who is signed in and logs out after asking', async () => {
  await given();
  await show(Me);
  await sees('Asha Admin');
  await fireEvent.press(screen.getAllByText('Log out')[0]);
  await sees('Log out of the app?');
});

test('a page under another one is not seen, so it asks the server nothing', async () => {
  const { Text } = require('react-native');
  const { useNav, useSeen } = require('../src/admin/nav.jsx');
  const Top = () => <Text>{useSeen() ? 'top seen' : 'top hidden'}</Text>;
  const Root = () => { const nav = useNav(); return <Text onPress={() => nav.push(Top)}>{useSeen() ? 'root seen' : 'root hidden'}</Text>; };
  await given();
  await show(Root);
  await sees('root seen');
  await fireEvent.press(screen.getByText('root seen'));
  await sees('top seen');
  expect(screen.getByText('root hidden', { includeHiddenElements: true })).toBeTruthy();
});
test('pages without the right to change keep their buttons away: a dispatcher has no Branches page to open', async () => {
  const { pagesFor, makePlace } = require('../src/admin/place.js');
  const ids = (me, b, id) => pagesFor(makePlace(me, b, id)).map((p) => p.id);
  expect(ids(DISPATCHER, BRANCHES, 'all')).toEqual(['places', 'schedules', 'parcels', 'reports']);
  expect(ids(COMPANY, BRANCHES, 'all')).not.toContain('branch'); // branch settings only inside one branch
  expect(ids(COMPANY, BRANCHES, 2)).toContain('branch');
  expect(makePlace(DISPATCHER, [BRANCHES[0]], 'all').id).toBe(1); // one branch: nothing to choose
});
