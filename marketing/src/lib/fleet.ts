/**
 * The pretend morning of an office with four buses. All sums, no DOM.
 * The clock stops while something waits for the visitor, who plays the office.
 */
export type XY = readonly [number, number];

/** Rough places on a map of 640 x 430. Not to scale. */
const P = {
  office: [66, 96], hemayetpur: [150, 196], gabtoli: [262, 226], mirpur: [330, 132], ashulia: [236, 60], uttara: [452, 58],
  dhanmondi: [356, 288], motijheel: [486, 316], narayanganj: [574, 392],
} satisfies Record<string, XY>;

export type TripId = 'mirpur' | 'uttara' | 'motijheel' | 'narayanganj';
type Trip = {
  id: TripId; road: readonly XY[];
  leaves: number; minutes: number;          // of the day; of driving
  jam?: { after: number; minutes: number }; // the driver reports it
  breaks?: { after: number; minutes: number }; // until another bus has taken over
  noDriver?: boolean;
};
export const TRIPS: readonly Trip[] = [
  { id: 'narayanganj', road: [P.narayanganj, P.motijheel, P.dhanmondi, P.gabtoli, P.hemayetpur, P.office], leaves: 418, minutes: 57, noDriver: true },
  { id: 'motijheel', road: [P.motijheel, P.dhanmondi, P.gabtoli, P.hemayetpur, P.office], leaves: 420, minutes: 50, breaks: { after: 22, minutes: 8 } },
  { id: 'uttara', road: [P.uttara, P.ashulia, P.office], leaves: 420, minutes: 48, jam: { after: 18, minutes: 8 } },
  { id: 'mirpur', road: [P.mirpur, P.gabtoli, P.hemayetpur, P.office], leaves: 425, minutes: 45 },
];
export const OFFICE: XY = P.office;
export const OPENS = 415; // 6:55
export const SHIFT = 480; // 8:00

export type Status = 'noDriver' | 'planned' | 'onTime' | 'late' | 'jam' | 'broken' | 'changing' | 'arrived';
type Ride = { driver: boolean; done: number; lost: number; jamLeft: number | null; fix: 'no' | 'needed' | 'coming' | 'done'; fixLeft: number };
export type Morning = { now: number; rides: Ride[] };

export const MORNING: Morning = {
  now: OPENS,
  rides: TRIPS.map((t) => ({ driver: !t.noDriver, done: 0, lost: 0, jamLeft: null, fix: 'no', fixLeft: 0 })),
};

/** The trip that waits for a decision of the office, or -1. */
export const needsYou = (m: Morning) => m.rides.findIndex((r) => !r.driver || r.fix === 'needed');
export const isOver = (m: Morning) => m.rides.every((r, i) => r.done >= TRIPS[i]!.minutes);

/** The office gives the trip a driver, or another bus. */
export const decide = (m: Morning, i: number): Morning => ({
  ...m,
  rides: m.rides.map((r, n) => {
    if (n !== i) return r;
    if (!r.driver) return { ...r, driver: true };
    const minutes = TRIPS[i]!.breaks?.minutes ?? 0;
    return r.fix === 'needed' ? { ...r, fix: 'coming', fixLeft: minutes, lost: r.lost + minutes } : r;
  }),
});

function drive(r: Ride, t: Trip, now: number, dt: number): Ride {
  if (now < t.leaves || r.done >= t.minutes) return r;
  if (r.jamLeft) return { ...r, jamLeft: Math.max(0, r.jamLeft - dt) };
  if (r.fix === 'coming') { const fixLeft = Math.max(0, r.fixLeft - dt); return { ...r, fixLeft, fix: fixLeft ? 'coming' : 'done' }; }
  const done = Math.min(r.done + dt, t.minutes);
  if (t.jam && r.jamLeft === null && done >= t.jam.after) return { ...r, done, jamLeft: t.jam.minutes, lost: r.lost + t.jam.minutes };
  if (t.breaks && r.fix === 'no' && done >= t.breaks.after) return { ...r, done, fix: 'needed' };
  return { ...r, done };
}

const STEP = 0.25;
export function advance(m: Morning, minutes: number): Morning {
  let { now, rides } = m;
  for (let left = minutes; left > 0 && needsYou({ now, rides }) < 0 && !isOver({ now, rides }); left -= STEP) {
    const dt = Math.min(left, STEP), at = now;
    rides = rides.map((r, i) => drive(r, TRIPS[i]!, at, dt));
    now += dt;
  }
  return { now, rides };
}

export function statusOf(m: Morning, i: number): Status {
  const r = m.rides[i]!, t = TRIPS[i]!;
  if (!r.driver) return 'noDriver';
  if (r.done >= t.minutes) return 'arrived';
  if (r.fix === 'needed') return 'broken';
  if (r.fix === 'coming') return 'changing';
  if (r.jamLeft) return 'jam';
  if (r.lost) return 'late';
  return m.now < t.leaves ? 'planned' : 'onTime';
}
/** Minute of the day at which it reaches the office, or null while nobody can say. */
export function arrivesAt(m: Morning, i: number): number | null {
  const r = m.rides[i]!, t = TRIPS[i]!;
  return !r.driver || r.fix === 'needed' ? null : t.leaves + t.minutes + r.lost;
}

export function placeOf(m: Morning, i: number): XY {
  const { road, minutes } = TRIPS[i]!;
  const legs = road.slice(1).map((b, n) => Math.hypot(b[0] - road[n]![0], b[1] - road[n]![1]));
  let left = (m.rides[i]!.done / minutes) * legs.reduce((a, b) => a + b, 0);
  for (const [n, leg] of legs.entries()) {
    if (left <= leg) {
      const a = road[n]!, b = road[n + 1]!, part = left / leg;
      return [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part];
    }
    left -= leg;
  }
  return road.at(-1)!;
}
