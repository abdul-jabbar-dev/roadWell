/**
 * The price list. Every page, the calculator and the data for search engines read it from here.
 * The product still bills in another way: see server/src/billing.js there.
 */
type Offer = { base: number; extraBus: number; until?: { en: string; bn: string } };
export const REGULAR = { base: 2500, extraBus: 500 }; // BDT a month: the plan, and each bus above it
/**
 * The launch offer. To end it, write `undefined` in place of the braces: the regular price then stands alone everywhere.
 * `until` is shown as it is written. Set it once decided, such as
 * `{ en: 'until 31 March 2027', bn: '৩১ মার্চ ২০২৭ পর্যন্ত' }`, or a number of customers.
 */
export const OFFER: Offer | undefined = { base: 1200, extraBus: 350, until: undefined } as Offer;

/** What a customer pays now. */
export const BASE_PRICE = (OFFER ?? REGULAR).base;
export const EXTRA_BUS = (OFFER ?? REGULAR).extraBus;
export const BASE_BUSES = 6;    // in the plan, and in the free trial
export const BRANCHES = 3;      // in the base price, and in the free trial
export const TRIAL_DAYS = 30;
export const GRACE_DAYS = 7;

export const extraBuses = (buses: number) => Math.max(0, Math.floor(buses) - BASE_BUSES || 0);
export const monthlyPrice = (buses: number, price = OFFER ?? REGULAR) => price.base + extraBuses(buses) * price.extraBus;

/** ৳1,20,000: grouped the way people in Bangladesh read it. */
export const taka = (amount: number) => `৳${amount.toLocaleString('en-IN')}`;
export const takaBn = (amount: number) => `৳${amount.toLocaleString('bn-BD')}`;
