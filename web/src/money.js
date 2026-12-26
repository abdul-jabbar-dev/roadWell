export const taka = (n) => `৳${Number(n).toLocaleString('en-US')}`;
export const METHODS = { bkash: 'bKash', nagad: 'Nagad', bank: 'Bank', cash: 'Cash', free: 'Free' };
export const day = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
/** Trials and months end at midnight, so the last day that counts is the one before. A day plan can end at any hour: then say which. */
const midnight = (ms) => (ms + 6 * 3_600_000) % 86_400_000 === 0; // of Dhaka, wherever the phone thinks it is
export const lastDay = (until) => (midnight(until) ? day(until - 1) : `${day(until)}, ${new Date(until).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dhaka' })}`);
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
