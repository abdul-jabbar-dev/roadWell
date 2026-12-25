// The sheet that says how far an update is: it comes, it ends by itself, it can be put away, and nothing of it is seen on a trip.
/* global jest */
import { act, render, screen, fireEvent } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as Updates from 'expo-updates';
import { on } from './server.js';
import Updating from '../src/common/Updating.jsx';
import { beginUpdate, hideUpdate } from '../src/common/update.js';
import { safe } from '../src/common/disk.js';

let id = 0, tell, end;
/** A small update waits on the server; `come()` says how far it is, `end()` finishes it. */
function waiting() {
  id += 1;
  Object.assign(Updates, {
    isEnabled: true, checkForUpdateAsync: async () => ({ isAvailable: true, manifest: { id: `u${id}` } }), reloadAsync: jest.fn(async () => {}),
    addUpdatesStateChangeListener: (f) => { tell = f; return { remove() {} }; }, fetchUpdateAsync: () => new Promise((ok, no) => { end = { ok: () => ok({}), no: () => no(new Error('no net')) }; }),
  });
  on('GET', '/app/admin', null);
}
const draw = () => render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}><Updating /></SafeAreaProvider>);
const later = (ms = 50) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const begin = async (busy) => { beginUpdate(busy); await later(); };
beforeEach(() => { hideUpdate(); waiting(); });

test('it is seen while it comes in, and the app starts again with it', async () => {
  await draw();
  await begin();
  expect(screen.getByText('The app is being updated')).toBeTruthy(); expect(screen.getByText('0%')).toBeTruthy();
  await act(async () => tell({ context: { downloadProgress: 0.42 } }));
  expect(screen.getByText('42%')).toBeTruthy();
  await act(async () => end.ok());
  await later();
  expect(screen.getByText('Loaded. The new version starts…')).toBeTruthy(); expect(Updates.reloadAsync).not.toHaveBeenCalled();
  await later(800);
  expect(Updates.reloadAsync).toHaveBeenCalledTimes(1);
});
test('put away: it still comes in, without a restart', async () => {
  await draw();
  await begin();
  await fireEvent.press(screen.getByText('Hide'));
  await act(async () => end.ok());
  await later(800);
  expect(screen.queryByText('The app is being updated')).toBeNull(); expect(Updates.reloadAsync).not.toHaveBeenCalled();
});
test('on a trip nothing is seen and nothing restarts', async () => {
  await draw();
  await begin(() => true);
  expect(screen.queryByText('The app is being updated')).toBeNull();
  await act(async () => end.ok());
  await later(800);
  expect(Updates.reloadAsync).not.toHaveBeenCalled();
});
test('it fails: that is said, and can be tried again', async () => {
  await draw();
  await begin();
  await act(async () => end.no());
  await later();
  expect(screen.getByText('It was not updated')).toBeTruthy();
  await fireEvent.press(screen.getByText('Try again'));
  await later();
  expect(screen.getByText('0%')).toBeTruthy();
});
test('after it the app says that it worked, also when the server has nothing newer, and only once', async () => {
  safe.set('updateHad', '0.0.1'); Updates.checkForUpdateAsync = async () => ({ isAvailable: false });
  await draw();
  await begin(); await later(300);
  expect(screen.getByText(/^The app is updated/)).toBeTruthy();
  await later(6000);
  expect(screen.queryByText(/^The app is updated/)).toBeNull();
  await begin();
  expect(screen.queryByText(/^The app is updated/)).toBeNull();
}, 15_000);
