/**
 * The pretend trip in the hero. The road is the R of the logo, drawn as one line:
 * up the stem, round the bowl and down the leg. All sums, no DOM, so it renders on the server too.
 */
const UP = 300;
const TOP = 102;
const R = 84;
const BOWL = Math.PI * R;
const BACK = 14;
const LEG = Math.hypot(98, 132);
export const LENGTH = UP + TOP + BOWL + BACK + LEG;

export type Point = { x: number; y: number; angle: number };

/** Where the bus is after `d` of the road, in the coordinates of the logo (512 x 512). */
export function pointAt(d: number): Point {
  let left = Math.min(Math.max(d, 0), LENGTH);
  if (left <= UP) return { x: 170, y: 412 - left, angle: -90 };
  left -= UP;
  if (left <= TOP) return { x: 170 + left, y: 112, angle: 0 };
  left -= TOP;
  if (left <= BOWL) {
    const turn = left / R - Math.PI / 2;
    return { x: 272 + R * Math.cos(turn), y: 196 + R * Math.sin(turn), angle: (left / R) * (180 / Math.PI) };
  }
  left -= BOWL;
  if (left <= BACK) return { x: 272 - left, y: 280, angle: 180 };
  left -= BACK;
  const part = left / LEG;
  return { x: 258 + 98 * part, y: 280 + 132 * part, angle: (Math.atan2(132, 98) * 180) / Math.PI };
}

export const TRIP_MINUTES = 40;
export const STARTS_AT = 7 * 60 + 10; // 7:10 in the morning

export const STOPS = [
  { name: 'Mirpur 10', at: 0 },
  { name: 'Mirpur 1', at: 170 },
  { name: 'Technical', at: UP + 40 },
  { name: 'Gabtoli', at: UP + TOP + BOWL / 2 },
  { name: 'Savar office', at: LENGTH },
] as const;

/** The stop of the rider in the story. */
export const MY_STOP = 3;

const minutesTo = (from: number, to: number) => Math.ceil(((to - from) / LENGTH) * TRIP_MINUTES);

/** Minutes until the bus is at a stop, or null when it has passed. `delay` is time lost in jams that is still ahead. */
export function minutesUntil(stop: number, d: number, delay = 0): number | null {
  const at = STOPS[stop]?.at;
  if (at === undefined || d > at) return null;
  return minutesTo(d, at) + delay;
}

export function nextStop(d: number): number {
  const i = STOPS.findIndex((s) => s.at > d);
  return i === -1 ? STOPS.length - 1 : i;
}

export function clock(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = Math.round(minutes % 60);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
