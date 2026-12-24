// What the app remembers: small secrets in the phone's safe, everything else in files of its own.
import * as SecureStore from 'expo-secure-store';
import { File, Paths } from 'expo-file-system';

export const safe = {
  get(key) { try { return JSON.parse(SecureStore.getItem(key)); } catch { return null; } },
  set(key, value) { try { SecureStore.setItem(key, JSON.stringify(value)); } catch { /* a full phone: it stays in memory */ } },
  drop: (key) => SecureStore.deleteItemAsync(key).catch(() => {}),
};

const at = (name) => new File(Paths.document, name);
/** Written beside the old one first, so that a phone that dies meanwhile still has one of them. */
export function writeFile(name, text) {
  try {
    const next = at(`${name}.new`), file = at(name);
    if (!next.exists) next.create();
    next.writeSync(text);
    if (file.exists) file.delete();
    next.moveSync(file);
  } catch { /* a full phone */ }
}
export function readFile(name) {
  for (const n of [name, `${name}.new`]) { try { const f = at(n); if (f.exists) return f.textSync(); } catch { /* the other one */ } }
  return null;
}
export const dropFile = (name) => { for (const n of [name, `${name}.new`]) { try { const f = at(n); if (f.exists) f.delete(); } catch { /* gone */ } } };
export const readJson = (name) => { try { return JSON.parse(readFile(name)); } catch { return null; } };
export const writeJson = (name, value) => writeFile(name, JSON.stringify(value));
/** The names of our files that begin like this. */
export const filesLike = (start) => { try { return Paths.document.list().filter((f) => f instanceof File && f.name.startsWith(start)).map((f) => f.name); } catch { return []; } };

/** A file with one JSON line for each item, for the outbox. A line cut off by a crash is left out. */
export const lineFile = (name) => ({
  read: () => (readFile(name) ?? '').split('\n').flatMap((line) => { try { return line ? [JSON.parse(line)] : []; } catch { return []; } }),
  append(items) {
    try { const f = at(name); if (!f.exists) f.create(); f.writeSync(items.map((x) => `${JSON.stringify(x)}\n`).join(''), { append: true }); } catch { /* a full phone: they stay in memory */ }
  },
  rewrite: (items) => (items.length ? writeFile(name, items.map((x) => `${JSON.stringify(x)}\n`).join('')) : dropFile(name)),
});
