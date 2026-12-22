import { useSyncExternalStore } from 'react';
import * as SecureStore from 'expo-secure-store';
import { File, Paths } from 'expo-file-system';

// What this person chose: their route, stop, walking time, alerts, whether they are a student or faculty, and `ready`: the first questions are answered.
// It stays on the phone.
// Notification choices: `alerts` is the master switch; then one switch for each kind, how early to be told, sound, vibration and quiet hours.
const START = {
  route: null, stop: null, walk: 5, alerts: true, autoBoard: true, ready: false,
  nLeave: true, nStarted: true, nProblems: true, nNotices: true, nBoarding: true,
  lead: 0, sound: true, vibrate: true, quiet: false,
};
const KEY = 'rider';
const listeners = new Set();
let prefs = START;
try { prefs = { ...START, ...JSON.parse(SecureStore.getItem(KEY)) }; } catch { /* first start */ }

export function setPrefs(patch) {
  prefs = { ...prefs, ...patch };
  SecureStore.setItem(KEY, JSON.stringify(prefs));
  listeners.forEach((l) => l());
}
export const usePrefs = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => prefs);

// The old copy of routes and trips (now kept by api.js with the server's ETag): removed once to free the space.
try { const old = new File(Paths.document, 'last.json'); if (old.exists) old.delete(); } catch { /* nothing to free */ }
