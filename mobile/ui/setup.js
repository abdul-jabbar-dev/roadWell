// What the phone would have, for the tests of the screens: a pretend server answers (ui/server.js), and native parts are quiet.
/* global jest */
process.env.EXPO_PUBLIC_APP = 'admin';
global.IS_REACT_ACT_ENVIRONMENT = true;
const mockMemory = new Map();
jest.mock('expo-secure-store', () => ({ getItem: (k) => mockMemory.get(k) ?? null, setItem: (k, v) => mockMemory.set(k, v), deleteItemAsync: async (k) => mockMemory.delete(k) }));
jest.mock('expo-file-system', () => {
  const files = new Map();
  class File {
    constructor(dir, name) { this.name = name ?? String(dir); }
    get exists() { return files.has(this.name); }
    text() { return files.get(this.name); }
    textSync() { return files.get(this.name); }
    write(t) { files.set(this.name, t); }
    create() {}
    delete() { files.delete(this.name); }
    move() {}
  }
  class Directory { get exists() { return false; } list() { return []; } }
  return { File, Directory, Paths: { document: { list: () => [] }, cache: { uri: 'file:///cache/' } }, UploadType: { BINARY_CONTENT: 0 } };
});
jest.mock('expo-network', () => ({ addNetworkStateListener: () => ({ remove() {} }), getNetworkStateAsync: async () => ({ type: 'WIFI', isConnected: true }) }));
jest.mock('socket.io-client', () => ({ io: () => ({ on() {}, emit() {}, connect() {}, disconnect() {}, removeAllListeners() {}, connected: false, active: true }) }));
jest.mock('expo-updates', () => ({ isEmbeddedLaunch: true, manifest: null, checkForUpdateAsync: async () => ({ isAvailable: false }), fetchUpdateAsync: async () => ({}), reloadAsync: async () => {} }));
jest.mock('@maplibre/maplibre-react-native', () => {
  const React = require('react'), { View } = require('react-native');
  const Box = ({ children }) => React.createElement(View, null, children);
  const OfflineManager = { setMaximumAmbientCacheSize: async () => {}, clearAmbientCache: async () => {} };
  return new Proxy({ __esModule: true, OfflineManager }, { get: (o, k) => (k in o ? o[k] : Box) });
});
global.fetch = (...a) => require('./server.js').answer(...a);
// Signed in as a company admin of a pretend organization, before any part of the app is loaded.
mockMemory.set('session', JSON.stringify({ user: { id: 1, name: 'Asha Admin', avatar: null }, token: 'test' }));
mockMemory.set('config', JSON.stringify({ auth: 'local' }));
mockMemory.set('prefs', JSON.stringify({ lang: 'en', look: 'light', remind: true }));
