// What a customer pays and until when. Nothing stores "paid until" by itself: it is the end of the latest payment,
// or of the trial when there is none. So the list of payments and the access of a customer cannot disagree.
const DAY = 86_400_000;
export const TRIAL_DAYS = 30;
export const GRACE_DAYS = 7;       // after the end everything still works, and the admin is told to pay
export const PRICE_PER_BUS = 400;  // BDT a month, for a new customer; each can have its own
export const METHODS = ['bkash', 'nagad', 'bank', 'cash', 'free'];

/** The midnight that ends the day of `ms`: nobody is cut off in the middle of a trip during the day. */
export const endOfDay = (ms) => new Date(ms).setHours(24, 0, 0, 0);
export const trialEnd = (days, now = Date.now()) => endOfDay(now + days * DAY);

/** 31 January + 1 month is 28 February, not 3 March. */
export function addMonths(ms, months) {
  const d = new Date(ms), date = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  d.setDate(Math.min(date, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return d.getTime();
}

/** `org` is a row of loadOrgs(). state: trial | paid | grace | expired. */
export function billingOf(org, now = Date.now()) {
  const until = org.paid_until ?? org.trial_until;
  const cutoff = new Date(until).setDate(new Date(until).getDate() + GRACE_DAYS);
  const state = now < until ? (org.paid_until == null ? 'trial' : 'paid') : now < cutoff ? 'grace' : 'expired';
  return { state, until, cutoff, daysLeft: Math.ceil((until - now) / DAY), pricePerBus: org.price_per_bus, maxBuses: org.max_buses, monthly: org.price_per_bus * org.max_buses };
}

/** The time a new payment buys. It follows the last period, days of grace included; after a real stop it starts today. */
export function nextPeriod(org, months, now = Date.now()) {
  const { state, until } = billingOf(org, now);
  const from = state === 'expired' ? new Date(now).setHours(0, 0, 0, 0) : until;
  return { from, until: addMonths(from, months) };
}

export const paymentView = (p) => ({ id: p.id, amount: p.amount, method: p.method, reference: p.reference, months: p.months, buses: p.buses, pricePerBus: p.price_per_bus, from: p.from_at, until: p.until_at, at: p.created_at });
