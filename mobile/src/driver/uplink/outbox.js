// Everything the server must hear about waits in here and leaves only when the server has confirmed it: nothing is lost
// without internet, after a crash or with an empty battery.
// With internet there are one or two items in it at a time, and they are never written to the phone's storage: a write
// every two seconds for a whole day would wear it out. What stays longer is written, one line for each item.
// No timers, because Android stops them while the screen is off: every new position is the clock.
import { metres } from '../../common/line.js';

export const BATCH = 200;       // the server takes no more at once
export const MOST = 8000;       // about a day without internet, thinned; a megabyte or so
const WRITE_MS = 6000;          // unconfirmed for this long: on to the storage
const THIN_M = 40, THIN_MS = 30_000; // without internet the line on the map needs no more than this
const LOOSE = 5;                // thinned only when at least this many wait
const WAITS = [0, 2000, 4000, 8000, 15_000]; // after so many failures in a row

/**
 * disk: { read() → items, append(items), rewrite(items) }. post(items, signal) → the answer.
 * first(fix, signal): sends the newest position alone, ahead of a backlog, so that the vehicle on the map is where it is now.
 * onError(e) and onSent(answer, count) tell what happened, onChange(items) that something waits or left.
 */
export function createOutbox({ disk, post, first, onSent = () => {}, onError = () => {}, onChange = () => {}, stuckMs = 20_000, now = Date.now }) {
  let items = disk.read(), written = new Set(items), onDisk = items.length;
  let running = null; // { controller, at, done, batch }
  let fails = 0, notBefore = 0;

  function write(force) {
    const loose = items.filter((x) => !written.has(x));
    if (!loose.length || !(force || now() - (loose[0].ts ?? 0) > WRITE_MS)) return;
    disk.append(loose);
    for (const x of loose) written.add(x);
    onDisk += loose.length;
  }
  /** Lines of what is gone are left in the file until most of it is old; an empty box has an empty file. */
  function tidy() {
    if (!onDisk || (items.length && onDisk < 2 * items.length + 500)) return;
    written = new Set(items.filter((x) => written.has(x)));
    onDisk = written.size;
    disk.rewrite([...written]);
  }

  const isFix = (x, trip) => x?.k === 'fix' && x.trip === trip;
  function push(x) {
    const [b, a] = [items.at(-1), items.at(-2)]; // the newest is always kept; the one before it only when it says something
    if (items.length >= LOOSE && isFix(x, x.trip) && isFix(a, x.trip) && isFix(b, x.trip) && !running?.batch.has(b)
      && x.ts - a.ts < THIN_MS && metres(a, x) < THIN_M) { items = [...items.slice(0, -1), x]; written.delete(b); return; }
    items = [...items, x];
    if (items.length > MOST) { const half = items.length / 2; items = items.filter((y, i) => y.k !== 'fix' || i > half || i % 2); written = new Set(items.filter((y) => written.has(y))); }
  }

  async function drain(mine) {
    while (running === mine) {
      const batch = items.slice(0, BATCH);
      if (!batch.length && !mine.empty) return;
      mine.empty = false; mine.at = now(); mine.batch = new Set(batch);
      let answer;
      try {
        const newest = first && items.length > LOOSE && items.findLast((x) => x.k === 'fix');
        if (newest && newest !== mine.told) { mine.told = newest; await first(newest, mine.controller.signal); }
        if (running !== mine) return;
        mine.at = now();
        answer = await post(batch, mine.controller.signal);
      } catch (e) {
        if (running !== mine) return;
        // The server can never take a malformed batch: drop it rather than hold up everything behind it.
        if (e.status !== 400) { notBefore = now() + WAITS[Math.min(++fails, WAITS.length - 1)]; write(); return onError(e); }
      }
      if (running !== mine) return;
      fails = 0; notBefore = 0;
      items = items.filter((x) => !mine.batch.has(x));
      for (const x of mine.batch) written.delete(x);
      tidy();
      onChange(items);
      if (answer) onSent(answer, batch.length);
    }
  }

  return {
    get items() { return items; },
    /** How long the oldest one waits already, in ms. */
    get age() { return items.length ? now() - items[0].ts : 0; },
    /** `sure`: written at once. For what the driver did: a position more or less is nothing, the end of a trip is. */
    add(more, sure = false) {
      for (const x of more) push(x);
      write(sure);
      onChange(items);
    },
    /**
     * Send what waits; ends when that is done or has failed. After a failure it holds back for some seconds, unless `soon`:
     * the network is back, or the driver pressed something. `ask`: also when nothing waits, to hear what the server has to say.
     */
    flush({ soon = false, ask = false } = {}) {
      if (running && now() - running.at < stuckMs) return running.done;
      if (!running && ((!items.length && !ask) || (!soon && now() < notBefore))) return Promise.resolve();
      running?.controller.abort(); // the answer will not come any more
      const mine = running = { controller: new AbortController(), at: now(), batch: new Set(), empty: ask };
      mine.done = drain(mine).finally(() => { if (running === mine) running = null; });
      return mine.done;
    },
    /** Before the app may be stopped. */
    keep: () => write(true),
    clear() { running?.controller.abort(); running = null; items = []; written = new Set(); onDisk = 0; disk.rewrite([]); onChange(items); },
  };
}
