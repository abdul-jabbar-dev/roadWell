import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { glide, retarget } from './glideMath.js';

/** The same buses, but with positions that move smoothly between fixes. About 15 frames a second, and only while one is moving. */
export function useGlide(buses) {
  const glides = useRef(new Map()); // busId -> { from, to, start, ms, seen, fix }
  const [, frame] = useState(0);
  const timer = useRef(null);

  const now = Date.now();
  for (const b of buses) {
    if (b.lat == null || b.lng == null) { glides.current.delete(b.busId); continue; }
    const g = glides.current.get(b.busId);
    if (!g || g.fix.lat !== b.lat || g.fix.lng !== b.lng) glides.current.set(b.busId, { ...retarget(g, b, now), fix: { lat: b.lat, lng: b.lng } });
  }

  // One timer for the life of the map. It only asks for a new frame while some bus is still gliding.
  useEffect(() => {
    timer.current = setInterval(() => {
      const t = Date.now();
      if (AppState.currentState === 'active' && [...glides.current.values()].some((g) => !glide(g, t).done)) frame((k) => k + 1);
    }, 66);
    return () => clearInterval(timer.current);
  }, []);

  const t = Date.now();
  return buses.map((b) => { const g = glides.current.get(b.busId); return g ? { ...b, ...pick(glide(g, t)) } : b; });
}
const pick = ({ lat, lng }) => ({ lat, lng });
