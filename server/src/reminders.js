// What is worth a notification, and when. Each thing is said once, to the person who can do something about it, and not at all
// when it has solved itself: a driver who drives already, a run that has its bus again, a rider whose bus has gone by.
import { all, get, run } from './db.js';
import { personOf } from './auth.js';
import { may, inScope, forRiders } from './scope.js';
import { seesView } from './sight.js';
import { snapshot, tripsNow } from './tracking.js';
import { mine as riderAt } from './riders.js';
import { planned, withProblems, clock, mayTell } from './schedule.js';
import { deliver, devicesOf } from './push.js';
import { allOrgs } from './orgs.js';
import { endsSoon } from './billing.js';

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const BEFORE = 30 * MIN;      // a driver hears of a trip this long before it leaves
const NOT_BEGUN = 5 * MIN;    // and again this long after, when it has not begun
const OFFICE_AFTER = 10 * MIN; // then the office
const STALE = HOUR;           // nobody is told of something older
const LATE = 10 * MIN;        // a run that will leave later than this is news for the office, an hour before
const RIDER_REST = 90 * MIN;  // one alert to a rider, then quiet: the next bus is for others

/** Is this the first time? In the database, so that it is still known after a restart, and while two servers run during one. */
const first = async (key, now) => !!(await get('INSERT INTO reminders_sent (key, at) VALUES (?, ?) ON CONFLICT DO NOTHING RETURNING key', key, now));

// ---------- the driver ----------
const WORDS = {
  bn: {
    go: (t) => ({ title: `আপনার ট্রিপ ${t.at}-এ`, body: `${t.bus}, ${t.line}। ছাড়ার আগে অ্যাপ খুলে “শুরু” চাপুন।` }),
    start: (t) => ({ title: 'ট্রিপ এখনো শুরু হয়নি', body: `${t.line}, ${t.at}-এ ছাড়ার কথা। অ্যাপ খুলে “শুরু” চাপুন, সমস্যা হলে অফিসে কল দিন।` }),
    gone: (t) => ({ title: `${t.at}-এর ট্রিপটি আপনার আর নেই`, body: `${t.line}: অফিস বদলেছে বা বাতিল করেছে। আপনাকে যেতে হবে না।` }),
  },
  en: {
    go: (t) => ({ title: `Your trip leaves at ${t.at}`, body: `${t.bus}, ${t.line}. Open the app and press Start before you leave.` }),
    start: (t) => ({ title: 'Your trip has not started', body: `${t.line} should have left at ${t.at}. Open the app and press Start, or call the office.` }),
    gone: (t) => ({ title: `The trip at ${t.at} is not yours any more`, body: `${t.line}: the office changed or cancelled it. You do not need to drive it.` }),
  },
};
const promised = new Map(); // trip id and driver -> what they were told, until they drive it
async function drivers(trips, now) {
  const out = []; // [driver id, which words, facts, seconds that it matters]
  for (const t of trips) {
    const key = `${t.id}:${t.driverId}`, due = Math.max(t.startAt, t.createdAt);
    if (t.begun || t.instant || t.self) { promised.delete(key); continue; }
    const facts = { at: clock(t.startAt), bus: t.busName, line: t.line, startAt: t.startAt };
    if (now >= due + NOT_BEGUN && now < due + STALE) { if (await first(`start:${key}`, now)) out.push([t.driverId, 'start', facts, STALE / 1000]); }
    else if (now >= t.startAt - BEFORE && now < due + NOT_BEGUN && (await first(`go:${key}`, now))) {
      promised.set(key, { driverId: t.driverId, facts });
      out.push([t.driverId, 'go', facts, (due + BEFORE - now) / 1000]);
    }
  }
  const still = new Set(trips.map((t) => `${t.id}:${t.driverId}`));
  for (const [key, p] of promised) {
    if (still.has(key)) continue;
    promised.delete(key);
    if (now < p.facts.startAt + BEFORE && (await first(`gone:${key}`, now))) out.push([p.driverId, 'gone', p.facts, STALE / 1000]);
  }
  const devices = await devicesOf([...new Set(out.map(([id]) => id))]);
  return out.flatMap(([id, what, facts, seconds]) => devices.filter((s) => s.user_id === id).map((sub) => ({ sub, message: { tag: 'trip', ...WORDS[sub.lang][what](facts), url: '/', seconds, urgent: true } })));
}

// ---------- the office ----------
const GROUP = { bus: 'need', driver: 'need', broken: 'stop', other: 'stop', late: 'late', missed: 'missed' };

async function office(trips, now) {
  const people = await all("SELECT * FROM users WHERE role = 'admin' AND status = 'active' AND id IN (SELECT user_id FROM push_subs)");
  if (!people.length) return [];
  const users = (await Promise.all(people.map(personOf))).filter((u) => u.orgId != null && may(u, 'trips')), out = [];
  for (const org of new Set(users.map((u) => u.orgId))) {
    const runs = withProblems(org, await planned(org, now - 3 * HOUR, now + 15 * HOUR, { states: ['waiting', 'missed'] }), now).filter((r) => r.problem && r.runId);
    const news = [];
    for (const r of runs) {
      const kind = GROUP[r.problem.kind];
      if (kind === 'missed' ? now - r.from > 2 * HOUR : kind === 'late' ? r.leaves - r.from < LATE || r.from - now > HOUR : !mayTell(now, r.from)) continue;
      if (kind === 'missed' && (await get("SELECT 1 AS x FROM reminders_sent WHERE key IN (?, ?)", `need:${r.runId}`, `stop:${r.runId}`))) continue; // they knew
      if (await first(`${kind}:${r.runId}`, now)) news.push({ branchId: r.branchId, name: r.name, at: r.from, text: kind === 'missed' ? 'It did not start' : r.problem.text });
    }
    for (const t of trips.filter((x) => x.orgId === org && !x.begun && !x.instant)) {
      const due = Math.max(t.startAt, t.createdAt);
      if (now >= due + OFFICE_AFTER && now < due + STALE && (await first(`idle:${t.id}`, now))) news.push({ branchId: t.branchId, name: t.line, at: t.startAt, text: `${t.driver} has not started the trip` });
    }
    if (!news.length) continue;
    news.sort((a, b) => a.at - b.at);
    for (const u of users.filter((x) => x.orgId === org)) {
      const mine = news.filter((n) => inScope(u, n.branchId));
      if (!mine.length) continue;
      const line = (n) => `${clock(n.at)} ${n.name}: ${n.text}`;
      const message = mine.length === 1 ? { title: `${mine[0].name}, ${clock(mine[0].at)}`, body: mine[0].text } : { title: `${mine.length} trips need you`, body: [...mine.slice(0, 3).map(line), mine.length > 3 && `and ${mine.length - 3} more`].filter(Boolean).join('\n') };
      for (const sub of await devicesOf([u.id])) out.push({ sub, message: { tag: 'office', ...message, url: `/#/${u.level !== 'company' && u.branchIds.length === 1 ? u.branchIds[0] : 'all'}/schedules`, seconds: 2 * 3600, urgent: true } });
    }
  }
  return out;
}

// ---------- the plan ----------
const ENDS = {
  bn: (n) => ({ title: `আপনার প্ল্যান আর ${n.toLocaleString('bn')} দিন আছে`, body: 'সার্ভিস চালু রাখতে “Billing” পাতা থেকে রিনিউ করুন।' }),
  en: (n) => ({ title: `Your plan ends in ${n} day${n === 1 ? '' : 's'}`, body: 'Renew it under Billing to keep the service on.' }),
};
/** Two days before the end, once and in the daytime, to those who can renew. */
async function plans(_trips, now) {
  const hour = new Date(now).getHours(), out = [];
  if (hour < 9 || hour >= 21) return out;
  for (const org of allOrgs()) {
    const b = org.status === 'active' && endsSoon(org, now);
    if (!b || !(await first(`plan:${org.id}:${b.until}`, now))) continue;
    const admins = await all("SELECT id FROM users WHERE org_id = ? AND role = 'admin' AND admin_level = 'company' AND status = 'active'", org.id);
    for (const sub of await devicesOf(admins.map((u) => u.id))) out.push({ sub, message: { tag: 'plan', ...ENDS[sub.lang](b.daysLeft), url: '/#/billing', seconds: DAY / 1000, urgent: false } });
  }
  return out;
}

// ---------- the rider ----------
/** Time to leave for the stop: the bus is as far away as the walk, and two minutes. */
async function riders(trips, now) {
  if (!trips.some((t) => t.begun)) return [];
  const list = await all("SELECT s.*, u.org_id FROM push_subs s JOIN users u ON u.id = s.user_id WHERE s.stop_id IS NOT NULL AND u.role = 'rider' AND u.status = 'active' AND (s.told_at IS NULL OR s.told_at < ?)", now - RIDER_REST), out = [], buses = new Map();
  for (const s of list) {
    if (!buses.has(s.org_id)) buses.set(s.org_id, snapshot(s.org_id).filter((b) => b.trip && !b.waiting && b.online && !b.status?.match(/full|broken/) && forRiders(b.trip.type)));
    if (riderAt(s.user_id)?.busId != null) continue; // on board
    const next = buses.get(s.org_id).filter((b) => seesView({ id: s.user_id, orgId: s.org_id }, b) && (!s.direction || b.trip.direction === s.direction)).map((b) => ({ b, eta: b.etas.find((e) => e.stopId === s.stop_id) })).filter((x) => x.eta).sort((x, y) => x.eta.seconds - y.eta.seconds)
      .find((x) => { const spare = x.eta.seconds - s.walk * 60; return spare <= 120 && spare >= -45; });
    if (!next || !(await get('UPDATE push_subs SET told_at = ? WHERE id = ? AND (told_at IS NULL OR told_at < ?) RETURNING id', now, s.id, now - RIDER_REST))) continue;
    const min = Math.max(1, Math.round(next.eta.seconds / 60));
    out.push({ sub: s, message: { tag: 'stop', title: s.walk ? 'Leave now for your bus' : 'Your bus is almost there', body: `${next.b.name} reaches ${next.eta.name} in ${min} min`, url: '/', seconds: Math.max(60, next.eta.seconds), urgent: true } });
  }
  return out;
}

let busy = false, cleaned = 0;
/** Looks once at everything. Returns how many notifications arrived. */
export async function remind(now = Date.now()) {
  if (busy) return 0; // a slow service of a browser: the next round comes soon
  busy = true;
  try {
    const trips = tripsNow();
    if (now - cleaned > DAY / 4) { cleaned = now; await run('DELETE FROM reminders_sent WHERE at < ?', now - 3 * DAY); }
    const lists = [];
    for (const part of [drivers, office, plans, riders]) lists.push(...await part(trips, now).catch((e) => { console.error('[reminders]', e.message); return []; }));
    return await deliver(lists);
  } catch (e) { console.error('[reminders]', e.message); return 0; } finally { busy = false; }
}
export const startReminders = () => setInterval(remind, Number(process.env.REMIND_MS) || 30_000).unref();
