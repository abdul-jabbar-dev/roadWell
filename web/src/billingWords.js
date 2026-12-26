// Said about plans and prices. The numbers come from the server (server/src/billing.js), never from here.
import { taka } from './money.js';
const days = (n) => `${n} day${n === 1 ? '' : 's'}`, buses = (n) => `${n} bus${n === 1 ? '' : 'es'}`;

export const PLAN = { daily: 'Daily', monthly: 'Monthly', enterprise: 'Enterprise', add: 'Add buses now' };
export const BILLING = {
  title: 'What will it cost?', plan: 'Plan', days: 'Days', buses: 'Buses', more: 'Buses to add', total: 'To pay',
  rule: { daily: (p) => `Up to ${p.maxBuses} buses, ${p.minDays} to ${p.maxDays} days. Under ${p.oneBranchUnder} days: one branch.`, monthly: (p) => `Up to ${p.maxBuses} buses, ${p.maxDays} days.`, enterprise: (p) => `From ${p.minBuses} buses, no upper limit. Contact us for the price.`, add: () => 'You pay for the days that are left.' },
  rates: (p) => (p.rates ? p.rates.map((r, i) => `${taka(r.price)}${p.rates.length > 1 ? ` (${i ? p.rates[i - 1].upTo + 1 : p.minDays}–${r.upTo} days)` : ''}`).join(', ') : 'Contact us'),
  perDay: 'Price for one bus for one day', all: 'All features and all three apps are in every plan. No base fee, and nothing renews by itself.',
  payingFor: (w) => `You are paying for: ${w.kind === 'add' ? `${buses(w.buses)} more` : `${PLAN[w.plan]} plan, ${buses(w.buses)}${w.days ? `, ${days(w.days)}` : ''}`}. Choose it above before you send.`,
  line: (l) => ({ buses: `${buses(l.buses)} × ${days(l.days)} × ${taka(l.price)}`, more: `${buses(l.buses)} more × ${days(l.days)} × ${taka(l.price)}`, offer: 'Offer' })[l.kind] ?? l.kind,
  runs: (b) => (b.plan ? `${PLAN[b.plan]}, ${days(b.days)}` : null), upTo: (b) => (b.plan === 'enterprise' ? 'no limit' : null),
  landing: (p) => `From ${taka(p.monthly.rates[0].price)} per bus a day`, landingMore: (p) => `Daily: ${BILLING.rates(p.daily)}. Monthly: ${BILLING.rates(p.monthly)}. More than ${p.monthly.maxBuses} buses: contact us. Riders are not counted, and there is no base fee. Pay by bKash, Nagad or bank.`,
  confirm: (to) => `After paying, message ${to} on bKash or WhatsApp to confirm.`,
  then: (p) => `Then from ${taka(p.monthly.rates[0].price)} per bus a day`,
  freeDays: (n) => `Free for ${n} days. No payment details needed.`, trade: 'Trade licence number', optional: 'if you have one', phone: 'Phone', agreed: 'Enterprise price, ৳ per bus a day', giveFree: 'Give it free',
};
/** About which vehicles take a place in the plan. */
export const PLACES = {
  active: 'Active vehicles', activeMore: 'Deactivate the ones you do not use now, to buy a smaller plan.', off: 'Deactivated vehicles', offMore: 'They keep their history and take no place in your plan.',
  activate: 'Activate', deactivate: 'Deactivate', rule: 'You can have as many active vehicles as your plan has buses. When it is full, one vehicle a day can take the place of another.',
  sure: 'Its history stays. Its schedules need another vehicle. You can activate it again later.',
};

/** The window that opens when every place of the plan is taken. */
export const LIMIT = {
  title: 'Your plan is full', lead: 'Choose the vehicles you want to run.', more: 'New vehicles to add', swap: 'Change one for another', swapMore: 'Free, once a day.', out: 'Which one to deactivate', swapGo: 'Swap them',
  pay: 'Or pay for more places', price: (n, days, amount) => `${n} more for the ${days} days left: ${amount}`, to: (payTo) => (payTo ? `Send it by bKash to ${payTo}, then tell us here.` : 'Contact Bahonix for the payment details.'),
  reference: 'bKash TrxID', send: 'Send receipt', sent: 'Sent. The vehicles are turned on when we have approved the payment.', ask: 'To buy more places, ask your company admin.', billing: 'Open Plan and billing',
};

/** The rules of a day plan: shown where it is bought. `h`: hours, from the server. */
export const dayRules = (h) => [
  'A day plan gives 24 hours for each day, from the moment it is switched on. If a trial or a plan is still running, it starts when that ends.',
  `A trip started while the plan runs can be finished, for up to ${h} hours after the plan ends.`,
  `After those ${h} hours the trip ends by itself. No new trip can be started until you buy again.`,
];
export const dayNote = (h) => `Day plan: a trip still on the road when it ends has ${h} hours to finish.`;
