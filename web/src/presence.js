// Is the driver of a ride there right now? One word for it, and what changed since the page was opened.

/** -> { key, tone, label, since } */
export function presenceOf(bus) {
  const is = (key, tone, label, since = null) => ({ key, tone, label, since });
  if (bus.waiting) return is('idle', 'off', 'Not started');
  if (bus.paused) return is('paused', 'wait', 'Paused');
  const since = bus.lostAt ?? bus.seenAt ?? null;
  if (bus.link?.kind === 'gps') return is('nogps', 'wait', 'No location', since);
  if (bus.link || !bus.online) return is('offline', 'bad', 'Offline', since);
  return is('online', 'ok', 'Online');
}

const BACK = ['offline', 'nogps'];
function changed(from, to) {
  if (to === 'online') return from === 'idle' ? 'started the ride' : from === 'paused' ? 'goes on' : BACK.includes(from) ? 'is back online' : null;
  return { offline: 'went offline', nogps: 'lost the location', paused: 'paused the ride' }[to] ?? null;
}

/**
 * What happened between what `seen` holds and `list`. `seen` (bus id -> state) is brought up to date.
 * A vehicle seen for the first time tells nothing. -> [{ at, busId, name, driver, text, tone }]
 */
export function activity(seen, list, now = Date.now()) {
  const out = [], here = new Set();
  const tell = (was, text, tone) => out.push({ at: now, busId: was.busId, name: was.name, driver: was.driver, text, tone });
  for (const bus of list) {
    here.add(bus.busId);
    const was = seen.get(bus.busId), p = bus.trip && presenceOf(bus);
    const is = { busId: bus.busId, name: bus.name, driver: bus.trip?.driverName ?? '', trip: bus.trip?.id ?? null, key: p?.key ?? null };
    seen.set(bus.busId, is);
    if (!was) continue;
    if (was.trip !== is.trip) {
      if (was.trip != null) tell(was, 'ended the ride', 'off');
      if (is.key === 'online') tell(is, 'started the ride', 'ok');
    } else if (is.trip != null && was.key !== is.key) {
      const text = changed(was.key, is.key);
      if (text) tell(is, text, p.tone);
    }
  }
  for (const [id, was] of seen) {
    if (here.has(id)) continue;
    if (was.trip != null) tell(was, 'ended the ride', 'off');
    seen.delete(id);
  }
  return out;
}
