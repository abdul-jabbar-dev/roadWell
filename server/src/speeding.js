// Driving too fast, judged here for every position, so that it counts whether an office page is open or not.
// The limit is the organization's rule `speed` (rules.js); one high reading of a GPS is nothing: it has to last.
import { run } from './db.js';
import { rulesOf } from './rules.js';

export const HOLD_MS = 10_000;  // this long above the limit before it counts
const fast = new Map();         // bus id -> { trip, since, kmh, saved }

/**
 * After each position of a bus on a trip. `trip`: its row of `dispatches`. `fix.ts`: our time.
 * Saves one event for each time above the limit, once it has lasted, with the highest speed until then.
 */
export function judge(bus, trip, fix) {
  const rule = rulesOf(bus.org_id).speed, kmh = Math.round((fix.speed ?? 0) * 3.6), was = fast.get(bus.id);
  if (!trip || rule.level === 'off' || fix.speed == null || kmh <= rule.value) {
    if (was) fast.delete(bus.id);
    return;
  }
  const now = was?.trip === trip.id ? was : { trip: trip.id, since: fix.ts, kmh: 0, saved: false };
  now.kmh = Math.max(now.kmh, kmh);
  fast.set(bus.id, now);
  if (!now.saved && fix.ts - now.since >= HOLD_MS) {
    now.saved = true;
    run('INSERT INTO trip_events (org_id, trip_id, bus_id, driver_id, phone_ts, ts, type, value) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING',
      bus.org_id, trip.id, bus.id, trip.driver_id ?? 0, now.since, now.since, 'speeding', String(now.kmh)).catch((e) => console.error('[speeding]', e.message));
  }
}

/** For the view of a bus: { kmh, since, limit } while it has been too fast for long enough, else null. */
export function speedingOf(bus) {
  const f = fast.get(bus.id);
  return f?.saved ? { kmh: f.kmh, since: f.since, limit: rulesOf(bus.org_id).speed.value } : null;
}
export const forgetSpeeding = (busId) => fast.delete(busId);
