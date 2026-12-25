// Two kinds of updates. Small ones (JavaScript, words, design: server/src/js-updates.js) come by themselves; Updating.jsx shows how far.
// A new APK is only for changes in the native part: our server says which one there is (server/src/apps.js), the app loads it after
// a press, and Android's own installer puts it in place. Android always asks the person once; no app can go round that.
import { File, Paths } from 'expo-file-system';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Updates from 'expo-updates';
import { AppState } from 'react-native';
import { APP as WHICH } from './which.js';
import { SERVER, WAKE_MS, api, report } from './api.js';
import { safe } from './disk.js';
import { colorsNow } from './look.js';
import { createStore } from './store.js';
import { tidy } from './tidy.js';
import { atOnce, isNew, newer, onReturn } from './version.js';
import VERSIONS from '../../version.json';

const APP = WHICH, LATER = 'updateLater', TRIED = 'updateTried', HAD = 'updateHad', LATER_MS = 24 * 3_600_000, READ = 1; // FLAG_GRANT_READ_URI_PERMISSION
const VERSION = VERSIONS[APP].version, small = Updates.isEmbeddedLaunch ? null : Updates.manifest?.metadata?.number;
/** What "Me" shows: 1.0.3, or 1.0.3-2 with the second small update in it. */
export const SHOWN = small ? `${VERSION}-${small}` : VERSION;
/** The app for testing gets every update first. */
export const DEV = Updates.channel === 'development';
const ONLY = DEV ? '?channel=development' : '';

// next: { version, size } of a new APK; part: 0 to 1 while it comes in; open: its sheet is shown.
// small: null, or a small update on its way: { state: 'load' | 'start' | 'bad' | 'done', part }.
const FIRST = { next: null, part: null, ready: false, error: false, open: false, small: null };
const update = createStore(FIRST);
export const useUpdate = update.use;
const file = () => new File(Paths.cache, 'update.apk');
const drop = () => { try { const f = file(); if (f.exists) f.delete(); } catch { /* the phone clears this folder by itself too */ } };

/** The app begins again with what was loaded. Android's own page in between is white, also at night. */
const restart = () => { const c = colorsNow(); return Updates.reloadAsync({ reloadScreenOptions: { backgroundColor: c.bg, fade: true, spinner: { color: c.accent } } }); };
let isBusy = () => false; // a restart, or a sheet over the page, would be in the way now: on a trip for example
let asked = 0, loaded = false; // when the server was asked; is a small update waiting for the next start
/**
 * New JavaScript, words and design. The person sees that it comes in and how far it is, then the app starts again with it by itself.
 * In the way now: it is loaded quietly, and there the next time the app is opened.
 */
async function loadSmall() {
  if (!Updates.isEnabled) return;
  let id, sub;
  const seen = () => update.get().small?.state === 'load', at = (small) => update.set({ small }), away = () => { if (update.get().small?.state !== 'done') at(null); }; // that the last one worked stays to be read
  try {
    const got = await Updates.checkForUpdateAsync();
    if (!got.isAvailable) return away();
    id = got.manifest?.id;
    if (atOnce({ id, tried: safe.get(TRIED), busy: isBusy() })) at({ state: 'load', part: 0 });
    sub = Updates.addUpdatesStateChangeListener(({ context }) => { const part = Math.min(1, context?.downloadProgress || 0), now = update.get().small; if (seen() && part - now.part > 0.02) at({ state: 'load', part }); });
    await Updates.fetchUpdateAsync();
    loaded = true;
    if (!atOnce({ id, tried: safe.get(TRIED), busy: isBusy(), hidden: !seen() })) return away();
    at({ state: 'start', part: 1 });
    safe.set(TRIED, id);
    await new Promise((r) => setTimeout(r, 700)); // long enough to be read
    await restart();
  } catch (e) { if (update.get().small) at({ state: 'bad' }); report(e?.message ?? 'Update', 'small update'); } finally { sub?.remove(); }
}
export const againSmall = () => { update.set({ small: { state: 'load', part: 0 } }); loadSmall(); };
export const doneSeen = () => { if (update.get().small?.state === 'done') update.set({ small: null }); };
/** Put away: it still comes in, and is there the next time. */
export const hideUpdate = () => update.set({ small: null, open: false });
/** After an update of either kind the app says once that it worked; Updating.jsx takes it away. */
function sayDone() {
  if (isNew(safe.get(HAD), SHOWN)) update.set({ small: { state: 'done' } });
  safe.set(HAD, SHOWN);
}
/** When the app starts, also before somebody has logged in (a fault on that page can be mended too), and when it comes back later. */
async function ask() {
  let next = null;
  asked = Date.now();
  try { next = await api(`/app/${APP}${ONLY}`, { ms: WAKE_MS }); } catch (e) { if (!e.status) { asked = 0; return; } } // no internet: the next time
  if (next?.version && newer(next.version, VERSION)) {
    const said = safe.get(LATER);
    if (said?.version !== next.version || Date.now() - said.at > LATER_MS) update.set({ next });
  } else drop();
  await loadSmall(); // the server is awake now
}
/** `busy()`: a restart would be in the way now, on a trip for example. */
export function beginUpdate(busy = () => false) {
  let left = 0;
  isBusy = busy;
  sayDone();
  tidy();
  AppState.addEventListener('change', (now) => {
    if (now === 'background') left = Date.now();
    if (now !== 'active' || !left) return;
    const todo = onReturn({ away: Date.now() - left, asked: Date.now() - asked, loaded, busy: busy() });
    left = 0;
    if (todo === 'restart') restart().catch((e) => { loaded = false; report(e?.message ?? 'Update', 'restart'); });
    else if (todo) ask();
  });
  return ask();
}
export function later() { safe.set(LATER, { version: update.get().next?.version, at: Date.now() }); update.set({ next: null }); }

/** One press: load it, then open the installer. Pressed again after that: only the installer. */
export async function install() {
  const { next, part, ready } = update.get();
  if (!next) return;
  update.set({ open: true });
  if (part != null) return;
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
