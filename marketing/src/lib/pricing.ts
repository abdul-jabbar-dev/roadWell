/**
 * The price list. Every page, the calculator and the data for search engines read it from here.
 * The product bills by the same numbers: server/src/billing.js there. Change both together.
 */
export const DAY_RATE = 16;        // monthly plan: BDT for one vehicle for one day
export const SHORT_RATE = 18;      // daily plan, up to a week
export const LONG_RATE = 17;       // daily plan, 8 to 29 days
export const MONTH_DAYS = 30;
export const DAILY_BUSES = 15;     // the most vehicles of the daily plan
export const MONTHLY_BUSES = 50;   // the most of the monthly plan; above it the price is agreed
export const TRIP_OVERRUN_HOURS = 12; // the server's number (billing.js)
export const ONE_BRANCH_UNDER = 7; // a daily plan of fewer days covers one branch
export const TRIAL_DAYS = 10;
export const TRIAL_BUSES = 5;
export const GRACE_DAYS = 7;       // after the trial or a month; the daily plan has none

export const PER_VEHICLE = DAY_RATE * MONTH_DAYS;
const count = (buses: number) => Math.max(1, Math.floor(buses) || 1);
export const monthlyPrice = (buses: number) => count(buses) * PER_VEHICLE;

/** ৳1,20,000: grouped the way people in Bangladesh read it. */
export const taka = (amount: number) => `৳${amount.toLocaleString('en-IN')}`;
export const takaBn = (amount: number) => `৳${amount.toLocaleString('bn-BD')}`;
