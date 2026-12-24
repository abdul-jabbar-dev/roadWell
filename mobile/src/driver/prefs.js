// What the driver chose for this phone: language, light or dark, reminders. Read at once, so that the first screen is right.
import { createStore } from './store.js';
import { safe } from './disk.js';
import { LANGS } from './words.js';

const KEY = 'prefs', had = safe.get(KEY) ?? {};
const prefs = createStore({
  lang: LANGS.some(([k]) => k === had.lang) ? had.lang : 'bn',
  look: ['light', 'dark'].includes(had.look) ? had.look : 'auto',
  remind: had.remind !== false,
});
export const getPrefs = prefs.get;
export const usePref = (key) => prefs.use((s) => s[key]);
export function setPref(patch) { prefs.set(patch); safe.set(KEY, prefs.get()); }
