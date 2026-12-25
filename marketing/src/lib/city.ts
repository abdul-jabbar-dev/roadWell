/**
 * The city of the site: one made-up street map behind the hero, the page heads and the demos. Not to scale.
 * Streets are a grid that `warp` bends a little. All sums, no DOM. `scripts/city.ts` draws the picture from the same sums.
 */
export type XY = readonly [number, number];
export type Place = { x: number; y: number; angle: number };

/** The picture reaches from LEFT/TOP over WIDTH x HEIGHT units. */
export const LEFT = -300, TOP = -300, WIDTH = 2400, HEIGHT = 1700;

export const warp = ([u, v]: XY): XY => [
  u + 70 * Math.sin(v / 270 + 1) + 26 * Math.sin(u / 150 + v / 190),
  v + 58 * Math.sin(u / 330) + 22 * Math.sin(v / 130 + u / 240),
];

export type Road = { points: readonly XY[]; at: readonly number[]; corners: readonly number[] };

/** A road through these corners of the grid, bent like the streets. `corners` says how far along each corner is, from 0 to 1. */
export function roadOf(grid: readonly XY[], steps = 24): Road {
  const points: XY[] = [warp(grid[0]!)], far = [0], corners = [0];
  grid.slice(1).forEach((b, n) => {
    const a = grid[n]!;
    for (let i = 1; i <= steps; i++) {
      const p = warp([a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps]), q = points.at(-1)!;
      far.push(far.at(-1)! + Math.hypot(p[0] - q[0], p[1] - q[1]));
      points.push(p);
    }
    corners.push(far.at(-1)!);
  });
  const all = far.at(-1)!;
  return { points, at: far.map((d) => d / all), corners: corners.map((d) => d / all) };
}

export const pathOf = ({ points }: Road) => `M${points.map((p) => p.map(Math.round).join(' ')).join('L')}`;

/** Where a bus is after the part `t` of the road. */
export function along({ points, at }: Road, t: number): Place {
  const part = Math.min(Math.max(t, 0), 1);
  const n = Math.min(Math.max(at.findIndex((d) => d >= part), 1), at.length - 1);
  const a = points[n - 1]!, b = points[n]!, k = (part - at[n - 1]!) / (at[n]! - at[n - 1]!);
  return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, angle: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI };
}

/** The route in the hero. Buses come from one edge of the picture and leave at another. */
export const ROUTE = roadOf([[1650, 130], [1210, 130], [1210, 390], [930, 390], [930, 650], [1230, 650], [1230, 850], [1700, 850]]);
export const STOPS = [
  { id: 'mirpur', at: ROUTE.corners[1]!, right: true },
  { id: 'technical', at: ROUTE.corners[3]!, right: false },
  { id: 'gabtoli', at: ROUTE.corners[4]!, right: false },
  { id: 'savar', at: ROUTE.corners[6]!, right: true },
] as const;
export type StopId = (typeof STOPS)[number]['id'];

/** The stop of the rider in the story, and their way to it on foot. */
export const MY_STOP = STOPS[2].at;
export const WALK = 4;
const ROUTE_MINUTES = 40;
/** Two buses, half a route apart. */
export const GAP = 0.5;
const wrap = (t: number) => ((t % 1) + 1) % 1;
export const bothBuses = (t: number) => [wrap(t), wrap(t + GAP)] as const;
/** `t` of the first bus when it is this many minutes before my stop. */
export const before = (minutes: number) => MY_STOP - minutes / ROUTE_MINUTES;

/** Whole minutes until the next bus is at my stop. 0: it is there. */
export function minutesLeft(t: number): number {
  const left = Math.min(...bothBuses(t).map((b) => wrap(MY_STOP - b))) * ROUTE_MINUTES;
  return Math.round(left * 10) / 10 >= GAP * ROUTE_MINUTES ? 0 : Math.floor(left + 0.05);
}
/** What the app tells the rider to do. `inMinutes`: how long they can still stay at home. */
export function advise(left: number): { say: 'wait'; inMinutes: number } | { say: 'go' | 'close' | 'here' } {
  if (left > WALK + 2) return { say: 'wait', inMinutes: left - WALK - 2 };
  return { say: left >= WALK ? 'go' : left > 0 ? 'close' : 'here' };
}
