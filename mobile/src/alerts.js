// What is worth a notification? Compares two looks at the live data and says what changed. No phone code in here, so it is easy to test.
import { t } from './i18n.js';

const BAD = { broken: 'is broken', full: 'is full' };

/**
 * prev, cur: { buses: [{ busId, name, status, routeId }], notices: [{ id, text, route_id }], waitingAhead, onboard, mine: { state, busName } }
 * who: { role: 'student' | 'driver', route (student's chosen route id or null), types (which kinds the person wants; all when missing) }
 * Returns [{ title, body }]. The first look (prev == null) says nothing: it is only what was already true.
 */
export function changes(prev, cur, who) {
  if (!prev) return [];
  const out = [];
  const wants = (kind) => who.types?.[kind] !== false;
  const oldNotice = new Set(prev.notices.map((n) => n.id));
  for (const n of wants('notices') ? cur.notices : []) {
    if (oldNotice.has(n.id)) continue;
    if (who.role === 'student' && who.route && n.route_id && n.route_id !== who.route) continue;
    out.push({ title: n.route_name ? t('Notice · {route}', { route: n.route_name }) : t('Notice from the university'), body: n.text });
  }
  const before = new Map(prev.buses.map((b) => [b.busId, b]));
  if (who.role === 'student') {
    for (const b of cur.buses) {
      const was = before.get(b.busId);
      if (!was || (who.route && b.routeId !== who.route)) continue;
      if (wants('started') && was.waiting && !b.waiting) out.push({ title: `${b.name} has started`, body: 'The driver is on the way. Open the app to see when it reaches your stop.' });
      if (!wants('problems') || was.status === b.status || !BAD[b.status]) continue;
      out.push({ title: `${b.name} ${BAD[b.status]}`, body: b.status === 'broken' ? 'It has stopped. Please look at the other buses.' : 'There is no seat left. The next bus may be better.' });
    }
    if (wants('boarding') && cur.mine?.state === 'onboard' && prev.mine?.state !== 'onboard') out.push({ title: `You are on ${cur.mine.busName ?? 'the bus'}`, body: 'Counted on the bus automatically.' });
  } else {
    if (cur.waitingAhead > prev.waitingAhead) out.push({ title: t('{n} waiting ahead', { n: cur.waitingAhead }), body: t('Students are waiting at the next stops.') });
    if (cur.onboard > prev.onboard) out.push({ title: t('{n} on your bus', { n: cur.onboard }), body: t('Students are boarding.') });
  }
  return out;
}
