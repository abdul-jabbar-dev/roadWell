import { BASE_BUSES, BASE_PRICE, BRANCHES, EXTRA_BUS, GRACE_DAYS, taka, TRIAL_DAYS } from '@/lib/pricing';

export type Qa = { q: string; a: string };

const noDevice: Qa = {
  q: 'Do we need to buy a GPS tracker for each bus?',
  a: 'No. The driver’s Android phone sends the location during a trip. There is nothing to buy, wire or repair. You need a driver with a smartphone and mobile data.',
};
const offline: Qa = {
  q: 'What happens when the driver loses internet?',
  a: 'The phone keeps recording and saves every position. When the connection is back, the newest position goes first, so the map is right at once, and the rest of the trip is filled in after it. Your office sees that the bus is disconnected in the meantime.',
};
const privacy: Qa = {
  q: 'Can anyone see where our buses are?',
  a: 'No. A person joins with your organization’s code and then waits until your office approves them. The code alone shows nothing. No customer can see another customer’s buses, routes or people.',
};
const alwaysOn: Qa = {
  q: 'Are drivers tracked all day?',
  a: 'No. The phone sends its location from the moment the driver presses Start until the trip ends.',
};
const iphone: Qa = {
  q: 'Does it work on iPhone?',
  a: 'The Rider, Driver and Admin apps are for Android. On an iPhone or a computer, riders and office staff open Routewell in the browser and see the same buses.',
};
const riders: Qa = {
  q: 'Do we pay for riders?',
  a: 'No. The price follows the number of buses. Add as many riders, drivers and office staff as you need.',
};
const afterTrial: Qa = {
  q: 'What happens after the free trial?',
  a: `You go on with the monthly plan, ${taka(BASE_PRICE)} for up to ${BASE_BUSES} buses, and pay by bKash, Nagad or bank transfer. If the date passes, everything keeps working for ${GRACE_DAYS} more days while the admin sees a reminder. After that the service pauses. Your data is not deleted.`,
};
const trial: Qa = {
  q: 'What is in the free trial?',
  a: `${TRIAL_DAYS} days with every feature, for ${BASE_BUSES} buses and ${BRANCHES} branches. We do not ask for payment details. There is one trial for each mobile number.`,
};
const extra: Qa = {
  q: 'What if we have more buses than the plan includes?',
  a: `Each bus above ${BASE_BUSES} adds ${taka(EXTRA_BUS)} a month. With ten buses that is ${taka(BASE_PRICE)} and four times ${taka(EXTRA_BUS)}, together ${taka(BASE_PRICE + 4 * EXTRA_BUS)}.`,
};
const setup: Qa = {
  q: 'How do we get started?',
  a: 'Create your organization and mark your main location on the map. Then draw a route, add a bus and give the driver a login. When the driver presses Start, you see the first bus move.',
};
const language: Qa = {
  q: 'Can drivers use it in Bangla?',
  a: 'Yes. The apps work in Bangla, English and Hindi. The driver’s screen opens in Bangla, with large buttons that are easy to read in the sun.',
};
const hired: Qa = {
  q: 'Can we track a hired bus or a driver from outside?',
  a: 'Yes. Your office sends the driver a private link for one trip. The driver opens it in the phone’s browser and presses Start. No app and no account. The link stops working after the trip.',
};

export const HOME_FAQ = [noDevice, offline, privacy, alwaysOn, iphone, language, trial, setup];
export const PRICING_FAQ = [trial, extra, afterTrial, riders, noDevice];
export const HOW_FAQ = [setup, privacy, hired, afterTrial];
export const QA = { hired };
