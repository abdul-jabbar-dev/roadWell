// Two languages for the driver app: English and Bangla. Pure code (no phone parts), so it can be tested.
// Every text is written in English at the place where it is used: `t('Pause')`. The Bangla words live in bn.js, under the same English text.
// A text without a Bangla entry shows in English. `{name}` marks a place for a value.
import BN from './bn.js';

let lang = 'en';
const listeners = new Set();
export const getLang = () => lang;
export function setLang(next) {
  if (next !== 'en' && next !== 'bn') return;
  lang = next;
  listeners.forEach((l) => l());
}
export const subscribeLang = (l) => { listeners.add(l); return () => listeners.delete(l); };

const DIGITS = '০১২৩৪৫৬৭৮৯';
/** 12:30 → ১২:৩০ in Bangla; unchanged in English. */
export const digits = (v) => (lang === 'bn' ? String(v).replace(/\d/g, (d) => DIGITS[d]) : v);

export function t(en, vars) {
  if (typeof en !== 'string') return en;
  const text = digits(lang === 'bn' ? BN[en] ?? en : en);
  return vars ? text.replace(/\{(\w+)\}/g, (_, k) => (typeof vars[k] === 'number' ? digits(vars[k]) : vars[k] ?? '')) : text;
}

/** Bangla people say the part of the day: সকাল 8:30, not 8:30 AM. */
export const dayPart = (hour) => (hour < 4 ? 'রাত' : hour < 6 ? 'ভোর' : hour < 12 ? 'সকাল' : hour < 15 ? 'দুপুর' : hour < 18 ? 'বিকাল' : hour < 20 ? 'সন্ধ্যা' : 'রাত');
