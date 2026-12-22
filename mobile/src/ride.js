// What the driver can say about the bus, and the rules for choosing a ride.
import { t } from './i18n.js';
import { directionAt } from './campus.js';

export const STATUS = {
  empty: { glyph: 'seat-outline', icon: '🟦', label: 'Empty', hint: 'Nobody on board', bg: '#e0ecff', fg: '#1e4a9c' },
  seats: { glyph: 'seat-passenger', icon: '🟢', label: 'Seats free', hint: 'Still room to sit', bg: '#d7f0df', fg: '#1b5e2f' },
  full: { glyph: 'account-group', icon: '🟠', label: 'Full', hint: 'No more seats', bg: '#ffe8cc', fg: '#8a4600' },
  broken: { glyph: 'wrench', icon: '🔴', label: 'Broken', hint: 'Cannot go on', bg: '#fdecec', fg: '#8e1c1c' },
};

/** The kinds of bus an admin can pick: symbol in lists, body size on the map. Same as web/src/busIcons.js. */
const ICONS = {
  bus: { emoji: '🚌', w: 22, h: 42 }, coach: { emoji: '🚍', w: 24, h: 46 }, double: { emoji: '🚎', w: 24, h: 44 },
  mini: { emoji: '🚐', w: 20, h: 34 }, car: { emoji: '🚗', w: 18, h: 30 },
};
export const isFaculty = (bus, trip) => (trip?.audience ?? bus?.audience) === 'staff';
export const iconOf = (bus) => ICONS[bus?.icon] ?? ICONS.bus;

export const DIRECTION = { incoming: 'To university', outgoing: 'From university' };

/** At the university the ride leaves it; anywhere else it goes to the university. Without a position: mornings go in, afternoons go out. */
export const usualDirection = (date = new Date(), pos = null) => (pos?.lat != null ? directionAt(pos) : date.getHours() < 12 ? 'incoming' : 'outgoing');

/** Why this bus cannot be taken now, or null when it is free. */
export function notFree(bus, myId) {
  if (bus.status === 'broken') return t('Broken');
  if (bus.trip) return bus.trip.driverName ? t('With {name}', { name: bus.trip.driverName }) : t('On a trip');
  if (bus.online && bus.driverId !== myId) return t('In use');
  return null;
}

/** The shortest turn from one compass direction to another. */
export const turn = (from, to) => ((to - from + 540) % 360) - 180;

export const NEAR_M = 1000;

/** The closest other live bus within 1 km: { bus, metres }, or null. */
export function nearestBus(me, others, distance) {
  if (me?.lat == null) return null;
  const [first] = others.filter((b) => b.online && !b.waiting && b.lat != null)
    .map((bus) => ({ bus, metres: distance(me, bus) })).sort((a, b) => a.metres - b.metres);
  return first && first.metres <= NEAR_M ? first : null;
}

/** Where a dragged panel comes to rest. `tops` = resting places from high to low, `speed` in px/ms (down is +). */
export function settle(tops, y, speed) {
  if (Math.abs(speed) > 0.4) {
    const on = speed < 0 ? tops.findLastIndex((t) => t < y) : tops.findIndex((t) => t > y);
    return on === -1 ? (speed < 0 ? 0 : tops.length - 1) : on;
  }
  return tops.reduce((best, t, i) => (Math.abs(t - y) < Math.abs(tops[best] - y) ? i : best), 0);
}
