// Which vehicles have been driving too fast for a while. One high reading of a GPS is nothing to act on.
import { useRef } from 'react';

export const FAST_KMH = 80;
const FOR_MS = 10_000;

/** -> [{ bus, kmh, since }] */
export function useSpeeding(list) {
  const fast = useRef(new Map()); // bus id -> since when
  const now = Date.now(), out = [];
  for (const bus of list) {
    const kmh = Math.round((bus.speed ?? 0) * 3.6);
    if (!bus.online || !bus.trip || kmh <= FAST_KMH) { fast.current.delete(bus.busId); continue; }
    if (!fast.current.has(bus.busId)) fast.current.set(bus.busId, now);
    const since = fast.current.get(bus.busId);
    if (now - since >= FOR_MS) out.push({ bus, kmh, since });
  }
  return out;
}
