// Small updates of the phone apps: new JavaScript, words and design, without a new APK. The app (expo-updates) asks once when it
// starts, loads the files itself and shows them the next time it is opened.
// `node scripts/release.mjs` in mobile/ writes updates/<app>-<version of the APK>.json and the files; a deploy sends them out.
// `development` in it is for the apps for testing, `manifest` for everybody.
// An APK only gets what was made for its own version, because the native part of another one can differ.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { pipeline } from 'node:stream';
import express from 'express';

const DIR = process.env.JS_UPDATES_DIR || path.join(import.meta.dirname, '../updates');
const known = new Map(); // these files only change with a deploy
function updateFor(app, version, channel) {
  if (!/^(rider|driver|admin)$/.test(app) || !/^\d+\.\d+\.\d+$/.test(version ?? '')) return null;
  const name = `${app}-${version}`;
  const of = (x) => (channel === 'development' && x?.development) || x?.manifest || null;
  if (known.has(name)) return of(known.get(name));
  let one = null;
  try { one = (JSON.parse(fs.readFileSync(path.join(DIR, `${name}.json`), 'utf8'))); } catch (e) { if (e.code !== 'ENOENT') console.error('[updates]', name, e.message); else return null; }
  known.set(name, one);
  return of(one);
}

export const jsUpdates = express.Router();
jsUpdates.get('/app/:app/js', (req, res) => {
  const m = updateFor(req.params.app, req.get('expo-runtime-version'), req.get('expo-channel-name'));
  res.set({ 'expo-protocol-version': '1', 'expo-sfv-version': '0', 'cache-control': 'private, max-age=0' });
  if (!m || m.id === req.get('expo-current-update-id')?.toLowerCase()) return res.status(204).end(); // nothing new
  res.type('application/expo+json').send(JSON.stringify(m));
});
/**
 * A file never changes: its name is the hash of what is in it. It lies there zipped, so sending it costs no work.
 * Not to be stored on the way: the app keeps it itself, and its network part would keep every old one beside it, up to 50 MB.
 */
jsUpdates.get('/app/js/:file', (req, res) => {
  const { file } = req.params, from = path.join(DIR, 'files', `${file}.br`);
  if (!/^[0-9a-f]{64}$/.test(file) || !fs.existsSync(from)) return res.status(404).json({ error: 'Not found' });
  res.set({ 'content-type': 'application/octet-stream', 'cache-control': 'no-store', vary: 'Accept-Encoding' });
  const zipped = /\bbr\b/.test(req.get('accept-encoding') ?? '');
  if (zipped) res.set({ 'content-encoding': 'br', 'content-length': fs.statSync(from).size });
  pipeline(...[fs.createReadStream(from), ...(zipped ? [] : [zlib.createBrotliDecompress()]), res], () => {});
});
