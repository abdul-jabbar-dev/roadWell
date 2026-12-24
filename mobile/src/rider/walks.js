// How long on foot from the rider to a place they tapped on the map: along the streets when the server says so quickly,
// else straight across. Either way it is "about". No phone code in here, so that it can be tested.
import { metres } from '../common/line.js';
import { walkMinutes } from './pick.js';

const SLOW_MS = 4000;    // waited no longer: then the straight time
const FAR_M = 5000;      // the server walks no farther
const PER_MIN = 6;       // the server answers a rider this often
const MISS_MS = 60_000;  // a straight time is asked again after this; a real one stays for the day
const round = (x, n) => Math.round(x * 10 ** n) / 10 ** n;
/** The rider within about 100 m, the place within about 10 m: a phone that moves a little asks nothing new. */
export const walkKey = (from, to) => `${round(from.lat, 3)},${round(from.lng, 3)}>${round(to.lat, 4)},${round(to.lng, 4)}`;
/** Straight across, at least a minute. */
export const roughWalk = (from, to) => ({ minutes: Math.max(1, walkMinutes(metres(from, to))), real: false });

/** `ask(from, to)`: the real way { meters, seconds }, or it throws. Answers { minutes, real }; `get` is what is known already. */
export function makeWalks({ ask, slow = SLOW_MS, now = Date.now }) {
  let known = new Map(), day = new Date(now()).toDateString(), asked = [];
  const waiting = new Map();
  const fresh = () => { const d = new Date(now()).toDateString(); if (d !== day) { known = new Map(); day = d; } };
  const get = (from, to) => { fresh(); const k = known.get(walkKey(from, to)); return k && (k.real || now() - k.at < MISS_MS) ? k : null; };
  const keep = (key, answer, of) => { const kept = { ...answer, at: now() }; if (of === day) known.set(key, kept); return kept; };
  function time(from, to) {
    const had = get(from, to), key = walkKey(from, to);
    if (had) return Promise.resolve(had);
    if (waiting.has(key)) return waiting.get(key);
    asked = asked.filter((at) => now() - at < 60_000);
    const rough = roughWalk(from, to), of = day;
    if (metres(from, to) > FAR_M || asked.length >= PER_MIN) return Promise.resolve(keep(key, rough, of));
    asked.push(now());
    // A real answer that comes late is kept for the next time.
    const real = Promise.resolve().then(() => ask(from, to)).then((w) => (w?.seconds > 0 ? keep(key, { minutes: Math.max(1, Math.round(w.seconds / 60)), real: true }, of) : null), () => null);
    let timer;
    const late = new Promise((ok) => { timer = setTimeout(() => ok(null), slow); });
    const answer = Promise.race([real, late]).then((got) => { clearTimeout(timer); waiting.delete(key); return got ?? (known.get(key)?.real ? known.get(key) : keep(key, rough, of)); });
    waiting.set(key, answer);
    return answer;
  }
  return { get, time, clear() { known = new Map(); } };
}
