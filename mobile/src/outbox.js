/**
 * Everything the server must hear about is saved first and removed only when the server has
 * confirmed it, so nothing is lost without internet, after a crash or with an empty battery.
 * Online it holds one or two items at most and they leave at once; after a break it empties in batches.
 * No timers, because Android pauses them in the background: the next position retries.
 */
const BATCH = 200;
const KEEP = 40_000; // about a day of driving without any internet

export function createOutbox({ read, write, post, onSent = () => {}, onError = () => {}, onChange = () => {}, stuckMs = 15_000, now = Date.now }) {
  let items = read() ?? [];
  let running = null; // { controller, at, done }
  const save = () => { write(items); onChange(items); };

  async function drain(mine) {
    while (items.length && running === mine) {
      const batch = items.slice(0, BATCH);
      mine.at = now();
      let res;
      try { res = await post({ sentAt: now(), items: batch }, mine.controller.signal); } catch (e) {
        if (running !== mine) return;
        // The server can never accept a malformed batch: drop it rather than block everything behind it.
        if (e.status !== 400) return onError(e);
      }
      if (running !== mine) return;
      const gone = new Set(batch);
      items = items.filter((x) => !gone.has(x));
      save();
      if (res) onSent(res);
    }
  }

  return {
    get items() { return items; },
    add(...more) {
      items = [...items, ...more].slice(-KEEP);
      save();
    },
    /** Send what is waiting. Resolves when that is done or has failed. */
    flush() {
      if (running && now() - running.at < stuckMs) return running.done;
      running?.controller.abort();
      const mine = running = { controller: new AbortController(), at: now() };
      mine.done = drain(mine).finally(() => { if (running === mine) running = null; });
      return mine.done;
    },
  };
}
