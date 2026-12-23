// What a trip carried in all, for the reports. The seats and parcels of a running trip say only what is on board now.
import { all, get, run } from './db.js';
import { parsePlan } from './tracking.js';
import { spentOn } from './expenses.js';

const SLIP_MS = 30_000; // who gets off this soon never got on: the driver pressed the wrong seat
const addOff = (tripId, n) => run('UPDATE dispatches SET got_off = got_off + ? WHERE id = ?', n, tripId);

/** Somebody on board leaves the trip. */
export async function gotOff(tripId, since = 0) {
  if (Date.now() - (since ?? 0) > SLIP_MS) await addOff(tripId, 1);
}

const raised = new Map(); // tripId -> the people just counted in, who may still be a slip
/** The number of people without a seat changed. */
export async function countOff(tripId, before, now) {
  const last = raised.get(tripId), fresh = last && Date.now() - last.at <= SLIP_MS ? last.by : 0;
  if (now > before) {
    if (raised.size > 500) raised.clear();
    raised.set(tripId, { at: Date.now(), by: fresh + now - before });
  } else if (now < before) {
    const slip = Math.min(fresh, before - now);
    if (last) last.by = fresh - slip;
    if (before - now > slip) await addOff(tripId, before - now - slip);
  }
}

/** A parcel leaves the trip without being delivered. Taken off before the trip was over, it was only planned wrong. */
export async function parcelBack(p) {
  if (!p.trip_id) return;
  const over = (await get('SELECT ended_at FROM dispatches WHERE id = ?', p.trip_id))?.ended_at;
  if (p.status === 'failed' || over) await run('UPDATE dispatches SET parcels_back = parcels_back + 1, back_kg = back_kg + ? WHERE id = ?', p.weight_kg, p.trip_id);
}

/**
 * The trips of a time with what they carried. `logs`: the rows of trip_log from that time.
 * `money`: also what was paid on them.
 * Returns `of(log)`: what to add to such a row, and `unseen`: rows for the trips that never sent a position.
 */
export async function carriedBetween(orgId, from, to, logs, money) {
  const during = 'org_id = ? AND created_at < ? AND (ended_at IS NULL OR ended_at >= ?)', args = [orgId, to, from];
  const inIt = `trip_id IN (SELECT id FROM dispatches WHERE ${during})`;
  const [trips, seats, parcels, spent] = await Promise.all([
    all(`SELECT d.*, b.name AS bus_name, b.plate, u.name AS driver_name, r.name AS route_name,
        (SELECT COUNT(*) FROM trip_log t WHERE t.bus_id = d.bus_id AND t.started >= d.created_at AND (d.ended_at IS NULL OR t.started <= d.ended_at)) AS logs
      FROM (SELECT * FROM dispatches WHERE ${during}) d JOIN buses b ON b.id = d.bus_id LEFT JOIN users u ON u.id = d.driver_id LEFT JOIN routes r ON r.id = d.route_id`, ...args),
    all(`SELECT trip_id, SUM(CASE state WHEN 'boarded' THEN 1 ELSE 0 END) AS boarded, SUM(CASE state WHEN 'absent' THEN 1 ELSE 0 END) AS absent FROM trip_seats WHERE ${inIt} GROUP BY trip_id`, ...args),
    all(`SELECT trip_id, COUNT(*) AS total, SUM(CASE status WHEN 'delivered' THEN 1 ELSE 0 END) AS delivered, SUM(CASE status WHEN 'failed' THEN 1 ELSE 0 END) AS failed,
        SUM(weight_kg) AS kg, SUM(CASE status WHEN 'delivered' THEN COALESCE(cash_taken, 0) ELSE 0 END) AS cash, SUM(CASE WHEN differs > 0 THEN 1 ELSE 0 END) AS differ FROM parcels WHERE ${inIt} GROUP BY trip_id`, ...args),
    money ? spentOn(`(SELECT id FROM dispatches WHERE ${during})`, ...args) : new Map(),
  ]);
  const load = (d) => {
    const s = seats.find((x) => x.trip_id === d.id), p = parcels.find((x) => x.trip_id === d.id);
    const carried = Number(s?.boarded ?? 0) + d.walk_on + d.got_off, absent = Number(s?.absent ?? 0);
    const total = Number(p?.total ?? 0) + d.parcels_back, delivered = Number(p?.delivered ?? 0), failed = Number(p?.failed ?? 0) + d.parcels_back;
    return {
      trip_id: d.id,
      riders: d.seats != null || carried || absent ? { carried, gotOff: d.got_off, absent, seats: d.seats } : null, // null: nobody counted
      parcels: d.load_kg != null || total ? { total, delivered, failed, open: total - delivered - failed, kg: Math.round((Number(p?.kg ?? 0) + d.back_kg) * 10) / 10, cash: Number(p?.cash ?? 0), differ: Number(p?.differ ?? 0) } : null,
      spent: spent.get(d.id) ?? null,
    };
  };
  // A trip that changed its vehicle or driver has a row for each part. What it carried is said once, at the last one.
  const parts = new Map(trips.flatMap((d) => (parsePlan(d.plan)?.legs ?? []).filter((l) => l.started).map((l) => [`${l.busId}-${l.started}`, d.id])));
  const last = new Map();
  for (const t of logs) {
    const d = !parts.has(`${t.bus_id}-${t.started}`) && trips.find((x) => x.bus_id === t.bus_id && t.started >= x.created_at && (x.ended_at == null || t.started <= x.ended_at));
    if (d && (last.get(d)?.started ?? 0) < t.started) last.set(d, t);
  }
  const owner = new Map([...last].map(([d, t]) => [t, d]));
  return {
    of: (t) => {
      const part = parts.get(`${t.bus_id}-${t.started}`), d = owner.get(t);
      return part ? { trip_id: part, went_on: true, riders: null, parcels: null, spent: null } : d ? load(d) : { trip_id: null, riders: null, parcels: null, spent: null };
    },
    unseen: trips.filter((d) => !Number(d.logs) && d.created_at >= from).map((d) => ({
      org_id: d.org_id, branch_id: d.branch_id, bus_id: d.bus_id, started: d.created_at, last_seen: d.ended_at ?? d.created_at, ended: d.ended_at, driver_id: d.driver_id, driver_name: d.driver_name,
      bus_name: d.bus_name, plate: d.plate, route_name: d.route_name ?? parsePlan(d.plan)?.title ?? null, trip_type: d.trip_type, no_gps: true, ...load(d),
    })),
  };
}
