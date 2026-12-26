// What a customer pays and until when. Every price, limit and length of a plan stands here and nowhere else: the web and
// the apps ask for it (GET /config, /admin/billing), and what is charged is always worked out here, never sent by them.
// Nothing stores "paid until" by itself: it is the end of the latest payment, or of the trial when there is none. So the
// list of payments and the access of a customer cannot disagree.
import { z } from 'zod';

const DAY = 86_400_000;
const setting = (name, usual) => { const n = Number(process.env[name]); return process.env[name]?.trim() && Number.isInteger(n) && n >= 0 ? n : usual; };

export const TRIAL_DAYS = setting('TRIAL_DAYS', 10);
export const GRACE_DAYS = 7;       // after a trial or a month everything still works, and the admin is told to pay
export const REMIND_DAYS = 2;      // the admin hears of the end this long before
export const MONTH_DAYS = 30;
/** A trip that was started while the plan ran may go on this long after it ended. Then it ends by itself. */
export const TRIP_OVERRUN_HOURS = 12;
const LOWEST = 15;                 // BDT a day: no offer goes below it
export const METHODS = ['bkash', 'nagad', 'bank', 'cash', 'free'];

/** `price`: BDT for one bus for one day. All features and all apps are in every plan. */
export const PLANS = {
  daily: { minDays: 1, maxDays: 29, maxBuses: 15, rates: [{ upTo: 7, price: 18 }, { upTo: 29, price: 17 }], oneBranchUnder: 7, graceDays: 0 },
  monthly: { minDays: MONTH_DAYS, maxDays: MONTH_DAYS, maxBuses: 50, rates: [{ upTo: MONTH_DAYS, price: 16 }], graceDays: GRACE_DAYS },
  enterprise: { minDays: 1, maxDays: 366, minBuses: 51, maxBuses: null, contact: true, graceDays: GRACE_DAYS }, // its price is agreed: organizations.price_per_day
};
/** The offer of the monthly plan, BDT off one bus for the month. */
export const MONTHLY_OFFER = Math.min(setting('MONTHLY_OFFER', 0), (PLANS.monthly.rates[0].price - LOWEST) * MONTH_DAYS);
export const PRICE_PER_BUS = PLANS.monthly.rates[0].price * MONTH_DAYS - MONTHLY_OFFER; // a month, as the older apps show it
/** The price list as anybody may see it. */
export const priceList = () => ({ plans: { ...PLANS, monthly: { ...PLANS.monthly, offer: MONTHLY_OFFER } }, trialDays: TRIAL_DAYS, pricePerBus: PRICE_PER_BUS, tripOverrunHours: TRIP_OVERRUN_HOURS });

/** The midnight that ends the day of `ms`: nobody is cut off in the middle of a trip during the day. */
export const endOfDay = (ms) => new Date(ms).setHours(24, 0, 0, 0);
export const startOfDay = (ms) => new Date(ms).setHours(0, 0, 0, 0);
export const trialEnd = (days, now = Date.now()) => endOfDay(now + days * DAY);
export const addDays = (ms, days) => new Date(ms).setDate(new Date(ms).getDate() + days);
const daysTo = (until, now) => Math.ceil((until - now) / DAY);

// ---------- the plan a customer has ----------
/** `list`: the payments of one customer that bought a plan, oldest first. The period of `at`, with the buses added to it; before the first one that first, paid during the trial. */
function periodAt(list, at) {
  const p = list.findLast((x) => x.kind !== 'add' && x.from_at <= at) ?? list[0];
  return p && { ...p, buses: list.reduce((n, x) => (x.kind === 'add' && x.from_at >= p.from_at && x.until_at === p.until_at && x.from_at <= at ? n + x.buses : n), p.buses) };
}

/** `org` is a row of loadOrgs(). state: trial | paid | grace | expired. */
export function billingOf(org, now = Date.now()) {
  const until = org.paid_until ?? org.trial_until, period = periodAt(org.periods ?? [], now);
  const graceDays = PLANS[(org.periods ?? []).findLast((x) => x.kind !== 'add')?.plan]?.graceDays ?? (org.trial_stopped ? 0 : GRACE_DAYS), cutoff = addDays(until, graceDays); // a cancelled trial has no grace
  const state = now < until ? (org.paid_until == null ? 'trial' : 'paid') : now < cutoff ? 'grace' : 'expired';
  const maxBuses = period?.buses ?? org.max_buses, pricePerBus = period?.price_per_bus ?? PRICE_PER_BUS;
  // Bought during the trial: the trial runs out first, the bought days follow it.
  const trialDaysLeft = org.paid_until != null && now < org.trial_until ? daysTo(org.trial_until, now) : 0;
  return {
    trialDaysLeft, boughtDays: trialDaysLeft ? Math.round((org.paid_until - org.trial_until) / DAY) : 0,
    state, until, cutoff, graceDays, daysLeft: daysTo(until, now), remindDays: REMIND_DAYS, pricePerBus, maxBuses, monthly: pricePerBus * maxBuses,
    plan: period?.plan ?? null, days: period?.days ?? null, periodFrom: period?.from_at ?? null, periodEnds: period?.until_at ?? null, agreedPrice: org.price_per_day ?? null,
  };
}
/** The plan is over, but only just: trips that are on the road may still be finished. */
export const tripsMayFinish = (org, now = Date.now()) => { const b = billingOf(org, now); return b.state === 'expired' && now < b.cutoff + TRIP_OVERRUN_HOURS * 3_600_000; };
/** How many buses may be registered. */
export const busLimit = (org, now) => { const b = billingOf(org, now); return b.plan === 'enterprise' ? Infinity : b.maxBuses; };
export const oneBranch = (org, now) => { const b = billingOf(org, now); return !b.trialDaysLeft && b.plan === 'daily' && b.days < PLANS.daily.oneBranchUnder; };
/** Whom to remind now, and of what; null while there is nothing to say. Not for a plan so short that it was bought just now. */
export function endsSoon(org, now = Date.now()) {
  const b = billingOf(org, now);
  return ['trial', 'paid'].includes(b.state) && b.daysLeft <= REMIND_DAYS && !(b.days && b.days <= REMIND_DAYS) ? b : null;
}

/** The time a new payment buys. It follows the last period, days of grace included. After a real stop it starts today; a day plan starts
 * at this moment, so that each day bought is 24 hours. */
export function nextPeriod(org, days, now = Date.now(), plan = null) {
  const { state, until } = billingOf(org, now);
  const from = state !== 'expired' ? until : plan === 'daily' ? now : startOfDay(now);
  return { from, until: addDays(from, days) };
}

// ---------- what it costs ----------
/** What somebody wants to buy. There is no price in it: that is worked out here. */
export const wish = z.object({
  kind: z.enum(['period', 'add']).default('period'), plan: z.enum(Object.keys(PLANS)).optional(),
  days: z.coerce.number().int().min(1).max(366).optional(), buses: z.coerce.number().int().min(1).max(10_000),
});
const no = (code, error) => ({ error, code });
const total = (lines) => lines.reduce((n, l) => n + l.amount, 0);

/** What a new period costs, as the lines of a bill, or { error, code }. `branches`, `vehicles`: how many are active. A fee of a payment service will be one more line. */
export function quote(org, { plan, days, buses }, { now = Date.now(), branches = 0, vehicles = 0 } = {}) {
  const p = PLANS[plan];
  if (!p) return no('plan', 'Choose a plan');
  days = plan === 'monthly' ? MONTH_DAYS : days;
  if (!Number.isInteger(days) || days < p.minDays || days > p.maxDays) return no('days', plan === 'daily' ? `The daily plan is for ${p.minDays} to ${p.maxDays} days. For longer, take the monthly plan.` : `Choose ${p.minDays} to ${p.maxDays} days`);
  if (!Number.isInteger(buses) || buses < 1) return no('buses', 'How many buses?');
  if (p.maxBuses && buses > p.maxBuses) return no('too_many_buses', `The ${plan} plan is for up to ${p.maxBuses} buses. ${plan === 'daily' && buses <= PLANS.monthly.maxBuses ? 'Take the monthly plan.' : 'For more, contact Bahonix.'}`);
  if (p.minBuses && buses < p.minBuses) return no('buses', `The enterprise plan starts at ${p.minBuses} buses`);
  if (p.contact && !org.price_per_day) return no('contact', 'The price of the enterprise plan is agreed with Bahonix. Contact us.');
  if (plan === 'daily' && days < p.oneBranchUnder && branches > 1) return no('branches', `Under ${p.oneBranchUnder} days there is one branch. Take ${p.oneBranchUnder} days or more, or pause the other branches.`);
  if (!p.contact && buses < vehicles) return no('too_few_buses', `You have ${vehicles} active vehicles. Deactivate ${vehicles - buses} first, or choose ${vehicles} buses.`);
  const { from, until } = nextPeriod(org, days, now, plan);
  if (until <= now) return no('days', `Choose more than ${daysTo(now, from) - 1} days: the days since the last plan ended count too`);
  const price = p.contact ? org.price_per_day : p.rates.find((r) => days <= r.upTo).price, offer = plan === 'monthly' ? MONTHLY_OFFER : 0;
  const lines = [{ kind: 'buses', buses, days, price, amount: buses * days * price }];
  if (offer) lines.push({ kind: 'offer', amount: -offer * buses });
  return { kind: 'period', plan, days, buses, pricePerBus: price * MONTH_DAYS - offer, from, until, lines, amount: total(lines) };
}

/** More buses in the period that runs now: they pay for the days that are left, today included. */
export function quoteMore(org, { buses }, { now = Date.now() } = {}) {
  const b = billingOf(org, now), p = PLANS[b.plan];
  if (!p || b.periodEnds <= now) return no('no_plan', 'There is no running plan to add buses to. Buy a plan with more buses.');
  if (b.periodFrom > now) return no('not_begun', 'Buses can be added when the plan has begun');
  if (!Number.isInteger(buses) || buses < 1) return no('buses', 'How many buses?');
  if (p.maxBuses && b.maxBuses + buses > p.maxBuses) return no('too_many_buses', `The ${b.plan} plan is for up to ${p.maxBuses} buses. ${b.plan === 'daily' ? 'Take the monthly plan next.' : 'For more, contact Bahonix.'}`);
  const days = daysTo(b.periodEnds, now), amount = Math.round((buses * days * b.pricePerBus) / MONTH_DAYS);
  return { kind: 'add', plan: b.plan, days, buses, pricePerBus: b.pricePerBus, from: now, until: b.periodEnds, lines: [{ kind: 'more', buses, days, price: b.pricePerBus / MONTH_DAYS, amount }], amount };
}

export const paymentView = (p) => ({
  id: p.id, amount: p.amount, method: p.method, reference: p.reference, months: p.months, buses: p.buses, pricePerBus: p.price_per_bus, from: p.from_at, until: p.until_at, at: p.created_at,
  plan: p.plan ?? null, days: p.days ?? null, kind: p.kind, lines: p.lines ? JSON.parse(p.lines) : [],
});
