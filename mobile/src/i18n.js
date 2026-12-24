// The rider app speaks English. Pure code (no phone parts), so it can be tested. The driver app has its own words: driver/words.js.
/** `{name}` marks a place for a value. */
export const t = (en, vars) => (vars && typeof en === 'string' ? en.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '') : en);
export const digits = (v) => v;
