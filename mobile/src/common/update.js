// Two kinds of updates. Small ones (JavaScript, words, design: server/src/js-updates.js) come by themselves and need nothing.
// A new APK is only for changes in the native part: our server says which one there is (server/src/apps.js), the app loads it after
// a press, and Android's own installer puts it in place. Android always asks the person once; no app can go round that.
import { File, Paths } from 'expo-file-system';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Updates from 'expo-updates';
import { RIDER } from './which.js';
import { SERVER, WAKE_MS, api, report } from './api.js';
import { safe } from './disk.js';
import { createStore } from './store.js';
import { newer } from './version.js';
import VERSIONS from '../../version.json';

const APP = RIDER ? 'rider' : 'driver', LATER = 'updateLater', LATER_MS = 24 * 3_600_000, READ = 1; // FLAG_GRANT_READ_URI_PERMISSION
const VERSION = VERSIONS[APP].version, small = Updates.isEmbeddedLaunch ? null : Updates.manifest?.metadata?.number;
/** What "Me" shows: 1.0.3, or 1.0.3-2 with the second small update in it. */
export const SHOWN = small ? `${VERSION}-${small}` : VERSION;
/** The app for testing gets every update first. */
export const DEV = Updates.channel === 'development';
const ONLY = DEV ? '?channel=development' : '';

const FIRST = { next: null, part: null, ready: false, error: false }; // next: { version, size }; part: 0 to 1 while it comes in
const update = createStore(FIRST);
export const useUpdate = update.use;
const file = () => new File(Paths.cache, 'update.apk');
const drop = () => { try { const f = file(); if (f.exists) f.delete(); } catch { /* the phone clears this folder by itself too */ } };

/** New JavaScript, words and design: loaded quietly, and there the next time the app is opened. */
async function loadSmall() {
  if (!Updates.isEnabled) return;
  try { if ((await Updates.checkForUpdateAsync()).isAvailable) await Updates.fetchUpdateAsync(); } catch (e) { report(e?.message ?? 'Update', 'small update'); }
}
/** Asked once, when the app starts, also before somebody has logged in: a fault on that page can be mended too. */
export async function beginUpdate() {
  let next = null;
  try { next = await api(`/app/${APP}${ONLY}`, { ms: WAKE_MS }); } catch (e) { if (!e.status) return; } // no internet: the next time
  if (next?.version && newer(next.version, VERSION)) {
    const said = safe.get(LATER);
    if (said?.version !== next.version || Date.now() - said.at > LATER_MS) update.set({ next });
  } else drop();
  await loadSmall(); // the server is awake now
}
export function later() { safe.set(LATER, { version: update.get().next?.version, at: Date.now() }); update.set({ next: null }); }

/** One press: load it, then open the installer. Pressed again after that: only the installer. */
export async function install() {
  const { next, part, ready } = update.get();
  if (!next || part != null) return;
  try {
    if (!ready || !file().exists) {
      update.set({ part: 0, error: false, ready: false });
      drop();
      let shown = 0;
      await File.createDownloadTask(`${SERVER}/api/app/${APP}/file${ONLY}`, file(), { onProgress: ({ bytesWritten }) => { const now = Math.min(1, bytesWritten / next.size); if (now - shown > 0.02) { shown = now; update.set({ part: now }); } } }).downloadAsync();
      if (file().size !== next.size) throw new Error(`${file().size} of ${next.size} bytes`);
      update.set({ part: null, ready: true });
    }
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', { data: file().contentUri, type: 'application/vnd.android.package-archive', flags: READ });
  } catch (e) { drop(); update.set({ part: null, ready: false, error: true }); report(e?.message ?? 'Update', 'update'); }
}
