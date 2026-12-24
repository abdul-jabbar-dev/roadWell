// Decides which pins and names fit on the map, so that they never lie on top of each other.

const RAD = Math.PI / 180;
/** Screen position in dp, relative to nothing in particular: only the differences matter. */
function place({ lat, lng }, { zoom, bearing = 0, pitch = 0 }) {
  const world = 512 * 2 ** zoom;
  const x = ((lng + 180) / 360) * world;
  const y = (0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / (2 * Math.PI)) * world;
  const a = -bearing * RAD;
  return [x * Math.cos(a) - y * Math.sin(a), (x * Math.sin(a) + y * Math.cos(a)) * Math.cos(pitch * RAD)];
}

/**
 * items, most important first: { id, lat, lng, w, h, gap?, must? }.
 * `gap` makes it a name beside its point: below it, or above when there is no room. `must`: always shown.
 * Returns a Map from the id of each shown item to 'on', 'below' or 'above'.
 */
export function declutter(items, view) {
  const taken = [], shown = new Map();
  const free = (b) => taken.every((t) => Math.abs(t.x - b.x) * 2 >= t.w + b.w || Math.abs(t.y - b.y) * 2 >= t.h + b.h);
  for (const it of items) {
    const [x, y] = place(it, view);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue; // a stop without a place, or no view yet: it would block every other
    const spots = it.gap ? [['below', y + it.gap + it.h / 2], ['above', y - it.gap - it.h / 2]] : [['on', y]];
    const spot = spots.find(([, sy]) => it.must || free({ x, y: sy, w: it.w, h: it.h }));
    if (!spot) continue;
    taken.push({ x, y: spot[1], w: it.w, h: it.h });
    shown.set(it.id, spot[0]);
  }
  return shown;
}
export const nameWidth = (text) => Math.min(170, (text?.length ?? 0) * 7 + 20); // a stop or vehicle without a name still gets its place
