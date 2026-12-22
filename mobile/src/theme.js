import { Appearance, StyleSheet } from 'react-native';
import { useSyncExternalStore } from 'react';
import * as SecureStore from 'expo-secure-store';
import { isRider } from './which.js';
import { palette } from './palette.js';

// The colours come from the two logos. `brand` fills buttons, with `onBrand` written on it. `accent` is for words and
// icons on the card: the yellow of the student logo cannot be read there. Light or dark: see palette.js.
//
// `c` is one object that changes in place when the look changes. A style written once (StyleSheet.create) keeps the
// colours it was made with, so styles are written as `themed(() => StyleSheet.create({...}))`: made again after a change.
export const c = {};
export const shadow = { elevation: 3, shadowColor: '#0d443e', shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } };

const KEY = 'theme';
const listeners = new Set();
let choice = 'system'; // 'system' | 'light' | 'dark'
try { const saved = SecureStore.getItem(KEY); if (saved === 'light' || saved === 'dark') choice = saved; } catch { /* first start */ }
let dark = null, version = 0;

function apply() {
  const next = choice === 'dark' || (choice === 'system' && Appearance.getColorScheme() === 'dark');
  if (next === dark) return;
  dark = next;
  Object.assign(c, palette(isRider ? 'student' : 'driver', dark ? 'dark' : 'light'));
  shadow.shadowColor = c.shadow;
  version++;
  listeners.forEach((l) => l());
}
apply();
Appearance.addChangeListener(apply); // the phone's own switch, while the choice is "system"

export function chooseTheme(next) {
  choice = next;
  try { if (next === 'system') SecureStore.deleteItemAsync(KEY); else SecureStore.setItem(KEY, next); } catch { /* kept for this run only */ }
  apply();
}
export const isDark = () => dark;
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
const snapshot = () => `${choice}|${version}`;
/** Draws the screen again when the look changes. Returns { choice, dark }. */
export function useTheme() {
  useSyncExternalStore(subscribe, snapshot);
  return { choice, dark };
}

/** A style sheet that is made again after the look changed. Use it like `s.row`. */
export function themed(make) {
  let made, at = -1;
  return new Proxy({}, { get: (_, key) => { if (at !== version) { made = make(); at = version; } return made[key]; } });
}
export { StyleSheet };
