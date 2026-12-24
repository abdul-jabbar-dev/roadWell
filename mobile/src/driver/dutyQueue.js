// A check-in pressed without the internet: kept on the phone with the time it was pressed, and sent when the internet is back.
// The server takes that time, so the duty begins when the driver came, not when the network did. Plain logic, so it can be tested.

/**
 * `load()` and `save(value)`: where the waiting check-in is kept, so it outlives a closed app. `send(at)`: asks the server, and
 * throws an error whose `status` is 0 when there was no answer.
 */
export function createDutyQueue({ load, save, send, now = Date.now }) {
  let waiting = load()?.at ?? null, sending = null;
  const keep = (at) => { waiting = at; save(at == null ? null : { at }); };
  return {
    /** When the check-in that still waits was pressed, or null. */
    get: () => waiting,
    /** Press check in: sent at once when it can be. Returns 'sent', or 'waiting' when the phone has no internet. Other errors are thrown. */
    async checkIn() {
      const at = waiting ?? now();
      keep(at);
      return (await this.flush()) ?? 'waiting';
    },
    /** Sends what waits. 'sent', or null when it still waits. A refusal of the server ends the wait, and is thrown. */
    flush() {
      if (waiting == null) return Promise.resolve('sent');
      sending ??= (async () => {
        try { await send(waiting); keep(null); return 'sent'; } catch (e) { if (e?.status === 0) return null; keep(null); throw e; } finally { sending = null; }
      })();
      return sending;
    },
    /** Checked out, or the office turned duty off: nothing waits any more. */
    drop: () => keep(null),
  };
}
