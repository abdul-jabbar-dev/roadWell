// A bus position arrives every second or two. Drawn as it comes, the bus jumps; glided, it drives.
const MIN_MS = 700, MAX_MS = 2500, FAR_M = 400; // a bigger jump than this is a new place, not driving
const lerp = (a, b, t) => a + (b - a) * t;

/** One bus on its way from `from` to `to`. Pure, so it can be tested without a phone. */
export function glide(g, now) {
  const t = Math.min(1, Math.max(0, (now - g.start) / g.ms));
  return { lat: lerp(g.from.lat, g.to.lat, t), lng: lerp(g.from.lng, g.to.lng, t), done: t >= 1 };
}

/** Starts a new glide from where the bus is drawn now to the new fix. */
export function retarget(g, fix, now) {
  const at = g ? glide(g, now) : fix;
  const far = Math.abs(at.lat - fix.lat) * 111_000 > FAR_M || Math.abs(at.lng - fix.lng) * 111_000 * Math.cos(fix.lat * Math.PI / 180) > FAR_M;
  const gap = g ? now - g.seen : MAX_MS;
  return { from: far || !g ? { lat: fix.lat, lng: fix.lng } : { lat: at.lat, lng: at.lng }, to: { lat: fix.lat, lng: fix.lng }, start: now, ms: Math.min(MAX_MS, Math.max(MIN_MS, gap)), seen: now };
}

