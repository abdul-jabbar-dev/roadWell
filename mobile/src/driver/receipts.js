// What this phone still has to tell the server about the messages of the office: which ones arrived and which ones were read.
// Each is told once, with the next request; a request without news carries nothing about messages.
export function createReceipts() {
  let came = new Set(), read = new Set(), hello = true; // hello: this phone knows of no message yet and asks for all that are unread
  return {
    came: (ids) => { for (const id of ids) came.add(id); },
    read: (id) => read.add(id),
    /** The server knows already, another way. */
    told: (id) => read.delete(id),
    again: () => { hello = true; },
    /** For one request: `body` goes with it, `done` is called when it has arrived. What fails goes with the next one. */
    next() {
      const got = [...came].slice(-50), seen = [...read].slice(-50), first = hello;
      return {
        body: { ...(got.length && { got }), ...((seen.length || first) && { seen }) },
        done() { for (const id of got) came.delete(id); for (const id of seen) read.delete(id); if (first) hello = false; },
      };
    },
  };
}
