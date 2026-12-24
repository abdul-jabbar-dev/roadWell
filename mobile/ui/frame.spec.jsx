import { given, show, sees, screen, fireEvent, DISPATCHER } from './helpers.jsx';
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
