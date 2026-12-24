// Everything between "here is a position" and "the server has it": what is worth sending, how it is packed, what waits, and
// what is still to be told about messages. The rest of the app only knows this file and not how a packet travels.
//
// The way there (`by`) can be changed without touching anything else. Today it is HTTP (http.js); MQTT is planned. It needs:
//   send(packet, signal) → a promise of the answer { trip, messages? }. It is kept only when the SERVER has stored the packet:
//     what it holds is deleted from the phone then. The receipt of an MQTT broker is not enough, the server has to answer.
//   now(packet, signal) → the newest position alone, ahead of a backlog. Nobody misses it when it is lost.
// They fail with an error with `status` 400 (the server can never take this packet: it is dropped), 401 (the login has ended)
// or another one (kept and sent again), and without `status` when the server was not reached.
// packet: { sentAt, items: [{ k, trip, ts, … }], got?, seen? } and { sentAt, fix }. Plain JSON, with nothing of HTTP in it.
// No phone code in here: it is tested.
import { createOutbox } from './outbox.js';
import { due, packed } from './packets.js';

/** onAnswer(answer): the server has it. onError(e): it has not. onWaiting(items): something waits, or left. */
export function createUplink({ disk, by, receipts, onAnswer, onError, onWaiting, now = Date.now }) {
  let sent = null; // the last position that was worth sending
  const box = createOutbox({
    disk, now, onSent: onAnswer, onError, onChange: onWaiting,
    async post(items, signal) {
      const news = receipts.next(), answer = await by.send({ sentAt: now(), items, ...news.body }, signal);
      news.done();
      if (answer?.messages) receipts.came(answer.messages.map((m) => m.id));
      return answer;
    },
    first: ({ k, ...fix }, signal) => by.now({ sentAt: now(), fix }, signal).catch((e) => { if (!e.status || e.status === 401) throw e; }),
  });
  return {
    get waiting() { return box.items; },
    get age() { return box.age; },
    /**
     * In the order in which it happened: { k: 'fix', trip, fix } for a position, which goes only when it is worth it, and
     * { k, trip, ts, value? } for everything else. `sure`: written to the storage at once.
     */
    put(list, sure) {
      const items = [];
      for (const x of list) {
        if (x.k !== 'fix') items.push(x);
        else if (due(x.fix, sent)) { sent = x.fix; items.push({ k: 'fix', trip: x.trip, ...packed(x.fix) }); }
      }
      if (items.length) box.add(items, sure);
    },
    /** A new trip: its first position goes in any case. */
    fresh() { sent = null; },
    flush: box.flush,
    keep: box.keep,
  };
}
