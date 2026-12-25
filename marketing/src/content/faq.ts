import { BASE_BUSES, BASE_PRICE, BRANCHES, EXTRA_BUS, GRACE_DAYS, taka, takaBn, TRIAL_DAYS } from '@/lib/pricing';

export type Qa = { q: string; a: string };

const noDevice: Qa = {
  q: 'Do we need to buy a GPS tracker for each bus?',
  a: 'No. The driver’s Android phone sends the location during a trip. There is nothing to buy, wire or repair. You need a driver with a smartphone and mobile data.',
};
const offline: Qa = {
  q: 'What happens when the driver loses internet?',
  a: 'The trip is still recorded. Your office sees that the bus is out of contact, and gets the whole way when the network is back.',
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
  a: 'Yes. The driver app opens in Bangla and can be switched to English. The Rider and Admin apps are in English.',
};
const hired: Qa = {
  q: 'Can we track a hired bus or a driver from outside?',
  a: 'Yes. Your office sends the driver a private link for one trip. The driver opens it in the phone’s browser and presses Start. No app and no account. The link stops working after the trip.',
};

const PRICING_EN = [trial, extra, afterTrial, riders];
const USING_EN = [noDevice, setup, offline, privacy, alwaysOn, iphone, language, hired];

const n = (value: number) => value.toLocaleString('bn-BD');
const PRICING_BN: Qa[] = [
  { q: 'ফ্রি ট্রায়ালে কী থাকে?', a: `${n(TRIAL_DAYS)} দিন সব সুবিধা, ${n(BASE_BUSES)}টি গাড়ি ও ${n(BRANCHES)}টি ব্রাঞ্চের জন্য। টাকা দেওয়ার কোনো তথ্য লাগে না। একটি মোবাইল নম্বরে একবার।` },
  { q: 'প্ল্যানের চেয়ে বেশি গাড়ি থাকলে?', a: `${n(BASE_BUSES)}টির ওপরে প্রতিটি গাড়ির জন্য মাসে ${takaBn(EXTRA_BUS)} যোগ হয়। ১০টি গাড়ির জন্য মোট ${takaBn(BASE_PRICE + 4 * EXTRA_BUS)}।` },
  { q: 'ট্রায়ালের পর কী হয়?', a: `মাসে ${takaBn(BASE_PRICE)} দিয়ে চালিয়ে যান, বিকাশ, নগদ বা ব্যাংকে। সময় পার হলেও আরও ${n(GRACE_DAYS)} দিন সব চলে। তারপর সেবা থেমে যায়, আপনার তথ্য মোছা হয় না।` },
  { q: 'যাত্রীর জন্য আলাদা খরচ আছে?', a: 'না। দাম গাড়ির সংখ্যার ওপর। যাত্রী, ড্রাইভার ও অফিসের কর্মী যত দরকার যোগ করুন।' },
];
const USING_BN: Qa[] = [
  { q: 'প্রতিটি গাড়িতে কি জিপিএস ট্র্যাকার লাগবে?', a: 'না। ট্রিপের সময় ড্রাইভারের অ্যান্ড্রয়েড ফোন থেকেই অবস্থান আসে। একটি স্মার্টফোন ও মোবাইল ডেটা থাকলেই চলে।' },
  { q: 'শুরু করতে কী করতে হয়?', a: 'প্রতিষ্ঠান খুলে ম্যাপে মূল ঠিকানা দিন। তারপর রুট, গাড়ি ও ড্রাইভার যোগ করুন। ড্রাইভার “শুরু” চাপলেই গাড়ি ম্যাপে দেখা যায়।' },
  { q: 'ইন্টারনেট না থাকলে কী হয়?', a: 'ট্রিপের হিসাব চলতে থাকে। নেটওয়ার্ক ফিরলে অফিস পুরো পথ দেখতে পায়।' },
  { q: 'বাইরের কেউ কি আমাদের গাড়ি দেখতে পাবে?', a: 'না। কোড জানলেই হয় না, আপনার অফিস প্রত্যেককে অনুমতি দেয়। এক প্রতিষ্ঠান অন্য প্রতিষ্ঠানের কিছু দেখে না।' },
  { q: 'ড্রাইভারকে কি সারাদিন ট্র্যাক করা হয়?', a: 'না। শুধু ট্রিপ শুরু থেকে শেষ পর্যন্ত।' },
  { q: 'আইফোনে চলে?', a: 'তিনটি অ্যাপ অ্যান্ড্রয়েডের জন্য। আইফোন বা কম্পিউটারে যাত্রী ও অফিস ব্রাউজার থেকে ব্যবহার করতে পারে।' },
  { q: 'অ্যাপ কি বাংলায়?', a: 'ড্রাইভার অ্যাপ বাংলায় খোলে, ইংরেজিও করা যায়। যাত্রী ও অফিসের অ্যাপের মেনু এখন ইংরেজিতে, তবে রুট, গাড়ি ও নাম বাংলায় রাখা যায়।' },
  { q: 'ভাড়ার গাড়ি ট্র্যাক করা যায়?', a: 'হ্যাঁ। অফিস ড্রাইভারকে এক ট্রিপের একটি ব্যক্তিগত লিংক পাঠায়। অ্যাপ বা অ্যাকাউন্ট লাগে না, ট্রিপ শেষে লিংক বন্ধ হয়।' },
];
export const PRICING_FAQ = { en: PRICING_EN, bn: PRICING_BN };
export const USING_FAQ = { en: USING_EN, bn: USING_BN };
