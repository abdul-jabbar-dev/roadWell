import { STOPS } from '@/lib/trip';

const digits = (s: string | number) => String(s).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]!);

type Words = {
  stops: readonly string[]; map: string; yourStop: string; time: (t: string) => string;
  driver: string; ready: string; start: string; again: string; driving: string; jam: string; jamSent: string; cut: string; connect: string;
  saving: (n: number) => string; sentAll: (n: number) => string; tripOver: string;
  rider: string; leaves: string; minutes: (n: number) => string; untilStop: string; jamRider: string; here: string; atStop: string; onBoard: string; toOffice: (t: string) => string; waiting: string; lastSeen: (stop: string) => string;
  office: string; status: string; next: string; arrives: string; now: string; none: string;
  notStarted: string; onTime: string; late: (n: number) => string; arrived: string; arrivedLate: (n: number) => string; disconnected: string;
};

const en: Words = {
  stops: STOPS.map((s) => s.name),
  map: 'A bus route with five stops, from Mirpur 10 to the Savar office, and one bus on it',
  yourStop: 'Your stop',
  time: (t) => t,
  driver: 'You are the driver',
  ready: 'The trip is ready. Press Start before you leave.',
  start: 'Start',
  again: 'Drive again',
  driving: 'All good, drive on. The office sees you.',
  jam: 'Report a jam',
  jamSent: 'The office and the riders know about the jam.',
  cut: 'Lose the internet',
  connect: 'Internet is back',
  saving: (n) => `No internet. ${n} positions saved on the phone.`,
  sentAll: (n) => `Back online. ${n} saved positions sent.`,
  tripOver: 'You have arrived. The trip ended by itself.',
  rider: 'A rider at Gabtoli',
  leaves: 'The bus leaves Mirpur 10',
  minutes: (n) => `${n} min`,
  untilStop: 'until the bus is at your stop',
  jamRider: 'The driver reports a jam',
  here: 'It’s here',
  atStop: 'The bus is at your stop',
  onBoard: 'On board',
  toOffice: (t) => `You reach the office at ${t}`,
  waiting: 'No signal',
  lastSeen: (stop) => `Last seen after ${stop}`,
  office: 'The office',
  status: 'Status', next: 'Next stop', arrives: 'Arrives', now: 'Time now', none: 'None',
  notStarted: 'Waiting for driver', onTime: 'On time', late: (n) => `${n} min late`, arrived: 'Arrived on time', arrivedLate: (n) => `Arrived ${n} min late`, disconnected: 'Disconnected',
};

const bn: Words = {
  stops: ['মিরপুর ১০', 'মিরপুর ১', 'টেকনিক্যাল', 'গাবতলী', 'সাভার অফিস'],
  map: 'মিরপুর ১০ থেকে সাভার অফিস পর্যন্ত পাঁচ স্টপের একটি রুট, তার উপর একটি বাস',
  yourStop: 'আপনার স্টপ',
  time: (t) => digits(t.replace(/ [AP]M$/, '')),
  driver: 'আপনিই ড্রাইভার',
  ready: 'ট্রিপ তৈরি। গাড়ি ছাড়ার আগে “শুরু” চাপুন।',
  start: 'শুরু',
  again: 'আবার চালান',
  driving: 'ঠিক আছে, চালান। অফিস গাড়ি দেখছে।',
  jam: 'জ্যাম জানান',
  jamSent: 'অফিস আর যাত্রীরা জ্যামের কথা জেনেছে।',
  cut: 'ইন্টারনেট বন্ধ করুন',
  connect: 'ইন্টারনেট ফিরেছে',
  saving: (n) => `ইন্টারনেট নেই। ফোনে ${digits(n)}টি অবস্থান জমা আছে।`,
  sentAll: (n) => `ইন্টারনেট ফিরেছে। জমা ${digits(n)}টি অবস্থান চলে গেছে।`,
  tripOver: 'পৌঁছে গেছেন। ট্রিপ নিজেই শেষ হয়েছে।',
  rider: 'গাবতলীর যাত্রী',
  leaves: 'মিরপুর ১০ থেকে বাস ছাড়বে',
  minutes: (n) => `${digits(n)} মিনিট`,
  untilStop: 'পরে বাস আপনার স্টপে',
  jamRider: 'ড্রাইভার জ্যামের কথা জানিয়েছেন',
  here: 'এসে গেছে',
  atStop: 'বাস আপনার স্টপে',
  onBoard: 'বাসে আছেন',
  toOffice: (t) => `অফিসে পৌঁছাবেন ${t}-এ`,
  waiting: 'সিগন্যাল নেই',
  lastSeen: (stop) => `শেষ দেখা গেছে ${stop} পার হয়ে`,
  office: 'অফিস',
  status: 'অবস্থা', next: 'পরের স্টপ', arrives: 'পৌঁছাবে', now: 'এখন সময়', none: 'নেই',
  notStarted: 'ড্রাইভারের অপেক্ষায়', onTime: 'সময়মতো', late: (n) => `${digits(n)} মিনিট দেরি`, arrived: 'সময়মতো পৌঁছেছে', arrivedLate: (n) => `${digits(n)} মিনিট দেরিতে পৌঁছেছে`, disconnected: 'সংযোগ নেই',
};

export const WORDS = { en, bn };
