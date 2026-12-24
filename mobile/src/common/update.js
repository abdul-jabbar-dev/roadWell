// A new version of this app: our server says which one there is (server/src/apps.js), the app loads it by itself after a press,
// and Android's own installer puts it in place. Android always asks the person once; no app can go round that.
import { AppState } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as IntentLauncher from 'expo-intent-launcher';
import { RIDER } from './which.js';
import { SERVER, api, report } from './api.js';
import { safe } from './disk.js';
import { createStore } from './store.js';
import { newer } from './version.js';
import VERSIONS from '../../version.json';

const APP = RIDER ? 'rider' : 'driver', LATER = 'updateLater', AGAIN_MS = 6 * 3_600_000, LATER_MS = 24 * 3_600_000, READ = 1; // FLAG_GRANT_READ_URI_PERMISSION
export const VERSION = VERSIONS[APP].version;

const FIRST = { next: null, part: null, ready: false, error: false }; // next: { version, size }; part: 0 to 1 while it comes in
const update = createStore(FIRST);
export const useUpdate = update.use;
const file = () => new File(Paths.cache, 'update.apk');
const drop = () => { try { const f = file(); if (f.exists) f.delete(); } catch { /* the phone clears this folder by itself too */ } };

let askedAt = 0;
async function look() {
  if (Date.now() - askedAt < AGAIN_MS || update.get().part != null) return;
  askedAt = Date.now();
  let next;
  try { next = await api(`/app/${APP}`); } catch { askedAt = Date.now() - AGAIN_MS + 600_000; return; } // no internet: again in ten minutes at the earliest
  if (!next?.version || !newer(next.version, VERSION)) { drop(); update.set(FIRST); return; }
  if (next.version === update.get().next?.version) return;
  const said = safe.get(LATER);
  drop();
  update.set({ ...FIRST, next: said?.version === next.version && Date.now() - said.at < LATER_MS ? null : next });
}
export function beginUpdate() {
  look();
  const s = AppState.addEventListener('change', (now) => { if (now === 'active') look(); });
  return () => s.remove();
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
      await File.createDownloadTask(`${SERVER}/api/app/${APP}/file`, file(), { onProgress: ({ bytesWritten }) => { const now = Math.min(1, bytesWritten / next.size); if (now - shown > 0.02) { shown = now; update.set({ part: now }); } } }).downloadAsync();
      if (file().size !== next.size) throw new Error(`${file().size} of ${next.size} bytes`);
      update.set({ part: null, ready: true });
    }
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', { data: file().contentUri, type: 'application/vnd.android.package-archive', flags: READ });
  } catch (e) { drop(); update.set({ part: null, ready: false, error: true }); report(e?.message ?? 'Update', 'update'); }
}
