import { useSyncExternalStore } from 'react';
import * as SecureStore from 'expo-secure-store';
import { getLang, setLang, subscribeLang } from './i18n.js';
import { isRider } from './which.js';

// The driver's language stays on the phone. First start: Bangla when the phone itself is set to Bangla.
const KEY = 'lang';
const guess = () => { try { return /^bn/i.test(Intl.DateTimeFormat().resolvedOptions().locale) ? 'bn' : 'en'; } catch { return 'en'; } };
if (!isRider) {
  let saved = null;
  try { saved = SecureStore.getItem(KEY); } catch { /* first start */ }
  setLang(saved === 'bn' || saved === 'en' ? saved : guess());
}

export function chooseLang(next) {
  setLang(next);
  try { SecureStore.setItem(KEY, next); } catch { /* the choice is kept for this run only */ }
}
/** Re-draws the screen when the language changes. Returns the language. */
export const useLang = () => useSyncExternalStore(subscribeLang, getLang);
