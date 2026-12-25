// What the apps leave behind on the phone, put away once at each start. Nothing here is needed again; what is, comes back from the server.
import { Directory, File, Paths } from 'expo-file-system';
import { leftOver } from './version.js';

const PICTURES = 10_000_000; // of faces, papers and receipts that were looked at: Android's picture part would keep 40 MB
const WAIT_MS = 8000; // the first page comes first
const listOf = (...path) => { try { const d = new Directory(...path); return d.exists ? d.list().filter((f) => f instanceof File) : []; } catch { return []; } };
function clean(kind, files) {
  for (const f of files) try { if (leftOver(kind, { name: f.name, size: f.size, at: f.modificationTime })) f.delete(); } catch { /* the next start */ }
}
export function tidy() {
  return setTimeout(() => {
    clean('picture', listOf(Paths.cache, 'ImagePicker')); // the phone's copy of a chosen photo, 3 to 8 MB each
    clean('picture', listOf(Paths.cache, 'ImageManipulator')); // the small one, when the app was closed over an open form
    clean('update', listOf(Paths.document, 'okhttp')); // a second copy of every small update, in a store of 50 MB that "clear cache" leaves alone
    clean('answer', listOf(Paths.document));
    try { const d = new Directory(Paths.cache, 'image_cache'); if (d.exists && d.size > PICTURES) d.delete(); } catch { /* the next start */ }
  }, WAIT_MS);
}
