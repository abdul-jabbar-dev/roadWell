// One answer for many people. When something changes in the office every open page loads its lists again in the same second.
// Worked out and zipped for each page on its own, that kept a server with 50 vehicles and 250 pages busy for 12 seconds, and
// the drivers' positions waited meanwhile. So an answer that is the same for all of them is made once.
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';

const KEEP_MS = 10_000; // the longest that something which was changed without forgetAnswers() stays old
const kept = new Map(); // what and for whom -> promise of a pack

/** A text to send, with its tag, and zipped the first time that somebody can take it that way. */
export function pack(text) {
  let zipped;
  const tag = createHash('sha1').update(text).digest('base64url').slice(0, 27);
  return { text, tag, zip: () => (zipped ??= gzipSync(text, { level: 6 })) };
}

/** Slow or costly mobile data: bigger than 1 KB goes zipped, and whoever has this answer already gets a tiny 304. */
export function deliver(req, res, p, send) {
  const big = p.text.length > 1024 && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
  const tag = `W/"${p.tag}${big ? '-z' : ''}"`;
  res.setHeader('ETag', tag);
  res.append('Vary', 'Accept-Encoding');
  if (req.method === 'GET' && res.statusCode === 200 && req.headers['if-none-match'] === tag) return res.status(304).end();
  if (!big) return send(p.text);
  res.setHeader('Content-Encoding', 'gzip');
  return send(p.zip());
}

/** Answers with what `make` returns. `key`: what it is and for whom; everybody with the same key must be allowed the same. */
export async function shared(res, key, make) {
  let answer = kept.get(key);
  if (!answer) {
    kept.set(key, (answer = make().then((x) => pack(JSON.stringify(x)))));
    const forget = () => { if (kept.get(key) === answer) kept.delete(key); };
    answer.then(() => setTimeout(forget, KEEP_MS).unref(), forget);
  }
  res.type('json').sendPack(await answer);
}

/** Something in these answers is different now. */
export const forgetAnswers = () => kept.clear();
