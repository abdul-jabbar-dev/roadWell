import { along, type Place, roadOf, type XY } from './city.ts';

/**
 * The pretend morning of an office with four buses. All sums, no DOM.
 * The clock stops while something waits for the visitor, who plays the office.
 */

/** Corners of the city grid, see city.ts. The Mirpur bus takes the road of the hero. */
const P = {
  office: [1230, 850], hemayetpur: [1230, 650], gabtoli: [930, 650], technical: [930, 390], mirpur: [1230, 130],
  uttara: [1590, 130], ashulia: [1590, 850], dhanmondi: [560, 650], motijheel: [560, 130], narayanganj: [300, 390],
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
  { id: 'narayanganj', road: [P.narayanganj, [560, 390], P.dhanmondi, P.gabtoli, P.hemayetpur, P.office], leaves: 418, minutes: 57, noDriver: true },
  { id: 'motijheel', road: [P.motijheel, P.dhanmondi, P.gabtoli, P.hemayetpur, P.office], leaves: 420, minutes: 50, breaks: { after: 22, minutes: 8 } },
  { id: 'uttara', road: [P.uttara, P.ashulia, P.office], leaves: 420, minutes: 48, jam: { after: 18, minutes: 8 } },
  { id: 'mirpur', road: [P.mirpur, [1230, 390], P.technical, P.gabtoli, P.hemayetpur, P.office], leaves: 425, minutes: 45 },
];
export const ROADS = TRIPS.map((t) => roadOf(t.road));
export const OFFICE = along(ROADS[0]!, 1);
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

export const placeOf = (m: Morning, i: number): Place => along(ROADS[i]!, m.rides[i]!.done / TRIPS[i]!.minutes);
