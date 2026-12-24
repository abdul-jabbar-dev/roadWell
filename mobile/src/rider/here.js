// Where the rider is. It is used on this phone only; it is sent just while the rider says "I am waiting here" (waiting.js).
// Asked for while the app is open, never behind it.
import { AppState } from 'react-native';
import * as Location from 'expo-location';
import { metres } from '../common/line.js';
import { createStore, isAwake } from '../common/store.js';

const ROUGH_M = 150;       // a position worse than this says too little about which stop is near
const OLD_MS = 30_000;     // but it is better than one of this age
const STEP_M = 8, EVERY_MS = 5000;
/** `state`: off (never asked), denied, closed (the phone's own switch), finding, on. `at`: { lat, lng, accuracy, ts, manual }. */
const store = createStore({ state: 'off', at: null });
export const useHere = store.use;
export const hereNow = store.get;

let watch = null, turn = 0, heard = 0;
/** Is the place still being told? A phone that lies still says the same again and again; one without GPS says nothing. */
export const fresh = () => Date.now() - heard < 15_000;
/** Small jumps of a phone that lies still are left out, unless the new position is much surer. */
export function better(old, now) {
  if (!old || old.manual) return true;
  if (now.accuracy > ROUGH_M && now.ts - old.ts < OLD_MS) return false;
  if (now.ts - old.ts > OLD_MS * 4) return true;
  return metres(old, now) > Math.max(STEP_M, Math.min(now.accuracy, 40) / 2) || now.accuracy < old.accuracy * 0.6;
}
function take(p, last = false) {
  const { latitude: lat, longitude: lng, accuracy } = p?.coords ?? {};
  if (lat == null || (lat === 0 && lng === 0)) return;
  const now = { lat, lng, accuracy: accuracy ?? 999, ts: p.timestamp || Date.now() };
  if (!last) heard = Date.now(); // not by the time of the reading: the clock of the phone may be wrong
  if (store.get().at?.manual) return;
  if (better(store.get().at, now)) store.set({ at: now, state: 'on' }); else store.set({ state: 'on' });
}
const stop = () => { turn++; watch?.remove(); watch = null; };

/** `ask`: the rider pressed the button. Otherwise nothing is asked. */
export async function find(ask = false) {
  if (ask && store.get().at?.manual) store.set({ at: null });
  if (store.get().at?.manual) return;
  const mine = ++turn, gone = () => mine !== turn;
  let ok = await Location.getForegroundPermissionsAsync().catch(() => null);
  if (!ok?.granted && ask) ok = await Location.requestForegroundPermissionsAsync().catch(() => null);
  if (gone()) return;
  if (!ok?.granted) { store.set({ state: ask || store.get().state === 'denied' ? 'denied' : 'off', at: null }); return; }
  let on = await Location.hasServicesEnabledAsync().catch(() => true);
  if (!on && ask) { await Location.enableNetworkProviderAsync().catch(() => {}); on = await Location.hasServicesEnabledAsync().catch(() => true); }
  if (gone()) return;
  if (!on) { store.set({ state: 'closed', at: null }); return; }
  if (!store.get().at) store.set({ state: 'finding' });
  watch?.remove(); watch = null;
  Location.getLastKnownPositionAsync({ maxAge: 10 * 60_000, requiredAccuracy: 200 }).then((p) => p && !gone() && !store.get().at && take(p, true), () => {}); // at once, until the right one is there
  const w = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, distanceInterval: 0, timeInterval: EVERY_MS }, (p) => take(p)).catch(() => null);
  if (gone()) { w?.remove(); return; }
  watch = w;
  if (!w) store.set({ state: 'closed' });
}
/** The rider tapped the map: that is where they are, until they ask for their own place again. */
export function standAt(lat, lng) { stop(); store.set({ at: { lat, lng, accuracy: 0, ts: Date.now(), manual: true }, state: 'on' }); }
export const forgetHere = () => { stop(); store.set({ at: null, state: 'off' }); };

AppState.addEventListener('change', (now) => { if (now === 'background') stop(); else if (now === 'active' && !watch && isAwake()) find().catch(() => {}); });
