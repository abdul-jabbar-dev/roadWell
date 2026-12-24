// How a test of a screen begins: the pretend server knows the usual answers, and the screen is drawn the way the app draws it.
import { act, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import '../src/admin/words.js';
import { clear, on } from './server.js';
import { Stack } from '../src/admin/nav.jsx';
import { reloadMe, setLive } from '../src/common/live.js';
import { BranchesFeed } from '../src/admin/place.js';

export const COMPANY = { id: 1, name: 'Asha Admin', role: 'admin', level: 'company', can: ['company', 'view', 'routes', 'buses', 'people', 'approve', 'trips', 'branch'], branchIds: [], org: { id: 1, name: 'Demo Transport', costs: true, duty: true }, billing: { state: 'active' }, email: 'admin@demo.test' };
export const DISPATCHER = { ...COMPANY, id: 1, name: 'Dina Dispatch', level: 'dispatcher', can: ['view', 'approve', 'trips'], branchIds: [1], billing: undefined };
export const BRANCHES = [{ id: 1, name: 'North', code: 'N', status: 'active', buses: 2, onRoad: 1, broken: 0, routes: 2, riders: 30, drivers: 3, managers: [] }, { id: 2, name: 'South', code: 'S', status: 'active', buses: 1, onRoad: 0, broken: 0, routes: 1, riders: 10, drivers: 1, managers: [] }];

/** The usual answers; a test adds its own with on(), which win. `me` keeps id 1: the app takes /me only for who is signed in. */
export async function given(me = COMPANY) {
  clear();
  setLive({ branches: null });
  on('GET', '/me', me);
  on('GET', '/admin/branches', BRANCHES);
  await act(async () => { await new Promise((r) => setTimeout(r, 60)); await reloadMe().catch(() => {}); }); // two asks within 50 ms share one answer
}
/** Draws a page as the app does: inside a tab, with Back, and the branches asked for once beside it (App.jsx). Both this and fireEvent are awaited. */
export function show(Page, props = {}) {
  return render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}><BranchesFeed /><Stack root={Page} rootProps={props} /></SafeAreaProvider>);
}
/** Waits until a text is on the screen. */
export const sees = (text) => waitFor(() => expect(screen.getAllByText(text).length).toBeGreaterThan(0));
export { act, screen, waitFor };
export { fireEvent } from '@testing-library/react-native';
export { on, asked } from './server.js';
