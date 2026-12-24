// The newest version of the three phone apps. We release one by making a release on GitHub with the file in it, for example
// Routewell-Rider-1.0.3.apk: the name says which app and which version. Some phones give a file another name (rider.bin):
// then the version is the one in the tag of the release. The app asks here and loads the file by itself.
// A pre-release is a development release: only the apps for testing (Routewell-Rider-Dev-1.0.4.apk) get it.
// GitHub is asked only when an app asks, and at most every ten minutes; the files never go through this server.
import express from 'express';

const REPO = process.env.APP_REPO || 'abdul-jabbar-dev/roadWell';
const FROM = process.env.APP_RELEASES_URL ?? `https://api.github.com/repos/${REPO}/releases?per_page=20`; // '' switches it off
const FRESH_MS = 10 * 60_000, NAME = /(rider|driver|admin).*\.(apk|bin)$/i, VERSION = /\d+\.\d+\.\d+/;

const parts = (v) => v.split('.').map(Number);
const newer = (a, b) => { const x = parts(a), y = parts(b), i = x.findIndex((n, k) => n !== y[k]); return i >= 0 && x[i] > y[i]; };
/** { rider, driver, admin, 'rider-dev', 'driver-dev', 'admin-dev' }: each { version, size, url } of the highest version in these releases, or missing. */
export function newestOf(releases) {
  const out = {};
  for (const r of releases) {
    if (r.draft) continue;
    for (const a of r.assets ?? []) {
      const dev = /dev/i.test(a.name), app = a.name.match(NAME) && a.name.match(NAME)[1].toLowerCase() + (dev ? '-dev' : ''), [version] = a.name.match(VERSION) ?? r.tag_name?.match(VERSION) ?? [];
      if (app && version && (dev || !r.prerelease) && a.state !== 'starter' && a.size > 0 && (!out[app] || newer(version, out[app].version))) out[app] = { version, size: a.size, url: a.browser_download_url };
    }
  }
  return out;
}

let known = {}, etag = null, askedAt = 0, asking = null;
async function ask() {
  try {
    const res = await fetch(FROM, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'routewell', ...(etag && { 'if-none-match': etag }) }, signal: AbortSignal.timeout(10_000) });
    if (res.ok) { known = newestOf(await res.json()); etag = res.headers.get('etag'); }
    else if (res.status !== 304) console.error('[apps]', res.status); // what we knew stays good
  } catch (e) { console.error('[apps]', e.message); }
}
async function newest(app) {
  if (FROM && Date.now() - askedAt > FRESH_MS) { askedAt = Date.now(); asking = ask(); }
  await asking;
  return Object.hasOwn(known, app) ? known[app] : null;
}

export const appsApi = express.Router();
const wanted = (req) => newest(req.params.app + (req.query.channel === 'development' ? '-dev' : ''));
appsApi.get('/app/:app', async (req, res) => { const a = await wanted(req); res.json(a && { version: a.version, size: a.size }); });
/** Also the link for somebody who does not have the app yet. */
appsApi.get('/app/:app/file', async (req, res) => { const a = await wanted(req); if (a) res.redirect(302, a.url); else res.status(404).json({ error: 'There is no such app yet' }); });
