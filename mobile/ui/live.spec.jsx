// A list on the screen is asked for again when the connection is back, not when it drops.
/* global jest */
import { Text } from 'react-native';
import { act, render, screen } from '@testing-library/react-native';
import { asked, on } from './server.js';
import { login } from '../src/common/api.js';
import { begin, useGet } from '../src/common/live.js';

const mockHeard = {};
jest.mock('socket.io-client', () => ({ io: () => ({ on: (event, f) => { mockHeard[event] = f; }, emit() {}, connect() {}, disconnect() {}, removeAllListeners() {}, connected: false, active: true }) }));

const ME = { id: 1, name: 'Asha', role: 'admin', org: { id: 1 } };
const later = () => act(async () => { await new Promise((r) => setTimeout(r, 80)); });
const times = () => asked.filter((r) => r.path === '/admin/list').length;
function List() {
  const { data } = useGet('/admin/list');
  return <Text>{data?.name}</Text>;
}

test('a drop asks nothing; the return asks once', async () => {
  on('GET', '/config', {});
  on('POST', '/auth/login', { token: 't' });
  on('GET', '/me', ME);
  on('GET', '/admin/list', { name: 'the list' });
  await act(async () => { await login('admin@demo.test', 'password123'); begin(); });
  await act(async () => mockHeard.connect());
  await render(<List />);
  await later();
  expect(screen.getByText('the list')).toBeTruthy();
  const first = times();
  await act(async () => mockHeard.disconnect('transport close'));
  await later();
  expect(times()).toBe(first);
  await act(async () => mockHeard.connect());
  await later();
  expect(times()).toBe(first + 1);
});
