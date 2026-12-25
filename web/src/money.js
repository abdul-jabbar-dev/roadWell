export const taka = (n) => `৳${Number(n).toLocaleString('en-US')}`;
export const METHODS = { bkash: 'bKash', nagad: 'Nagad', bank: 'Bank', cash: 'Cash', free: 'Free' };
export const day = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
/** Periods end at midnight, so the last day that counts is the one before. */
export const lastDay = (until) => day(until - 1);
export const STATE = { trial: ['plan', 'Trial'], paid: ['ok', 'Paid'], grace: ['wait', 'Payment due'], expired: ['bad', 'Stopped'] };
const days = (n) => `${n} day${n === 1 ? '' : 's'}`;

/** Bought during the trial: both, in the order they are used. */
export const trialThen = (b) => (b?.trialDaysLeft > 0 ? `Trial: ${days(b.trialDaysLeft)} left, then ${days(b.boughtDays)} bought` : null);

/** One sentence for the customer's admin, or null while there is nothing to do. */
export function reminder(b) {
  if (b.state === 'expired') return `The service stopped because the plan ended on ${lastDay(b.until)}. Your data is safe. It opens again when the payment arrives.`;
  if (b.state === 'grace') return `Your plan ended on ${lastDay(b.until)}. Please pay by ${lastDay(b.cutoff)}, or the service stops for everyone.`;
  if (b.daysLeft <= (b.remindDays ?? 2)) return `Your ${b.state === 'trial' ? 'trial' : 'plan'} ends in ${days(b.daysLeft)}, on ${lastDay(b.until)}.`;
  return null;
}
