import type { Status, TripId } from '@/lib/fleet';
import { clock } from '@/lib/clock';

const digits = (s: string | number) => String(s).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]!);

type Words = {
  time: (m: number) => string; map: string; office: string; trips: Record<TripId, string>;
  status: Record<Status, string>; late: (n: number) => string; arrives: (t: string) => string; unknown: string;
  needsYou: string; noDriver: string; giveDriver: string; broken: string; giveBus: string;
  moving: string; watch: string; over: string; result: (n: number) => string; again: string;
};

const en: Words = {
  time: clock,
  map: 'A simple map with four bus trips on their way to the Savar office',
  office: 'Savar office',
  trips: { narayanganj: 'Narayanganj', motijheel: 'Motijheel', uttara: 'Uttara', mirpur: 'Mirpur' },
  status: { noDriver: 'No driver', planned: 'Planned', onTime: 'On time', late: 'Late', jam: 'Traffic jam', broken: 'Broken down', changing: 'Changing bus', arrived: 'Arrived' },
  late: (n) => `${n} min late`,
  arrives: (t) => `Arrives ${t}`,
  unknown: 'No arrival time',
  needsYou: 'Decision needed',
  noDriver: 'The 6:58 trip from Narayanganj has no driver yet. Rahim is free.',
  giveDriver: 'Assign Rahim',
  broken: 'The Motijheel bus has broken down on the road. Bus 9 is close by.',
  giveBus: 'Send Bus 9',
  moving: 'No decision needed',
  watch: 'Passengers on each route see their own arrival time.',
  over: 'All four buses have arrived',
  result: (n) => `The shift starts at 8:00, and ${n} of 4 buses came before it. Two trips needed a decision, and the driver reported one traffic jam.`,
  again: 'Restart the simulation',
};

const bn: Words = {
  time: (m) => { const [t, half] = clock(m).split(' '); return `${half === 'AM' ? 'সকাল' : 'বিকেল'} ${digits(t!)}`; },
  map: 'চারটি বাস সাভার অফিসের পথে, একটি সহজ ম্যাপে',
  office: 'সাভার অফিস',
  trips: { narayanganj: 'নারায়ণগঞ্জ', motijheel: 'মতিঝিল', uttara: 'উত্তরা', mirpur: 'মিরপুর' },
  status: { noDriver: 'ড্রাইভার নেই', planned: 'ছাড়বে', onTime: 'সময়মতো', late: 'দেরি', jam: 'জ্যামে', broken: 'বাস নষ্ট', changing: 'বাস বদলাচ্ছে', arrived: 'পৌঁছেছে' },
  late: (n) => `${digits(n)} মিনিট দেরি`,
  arrives: (t) => `পৌঁছাবে ${t}`,
  unknown: 'সময় জানা নেই',
  needsYou: 'আপনার সিদ্ধান্ত দরকার',
  noDriver: 'নারায়ণগঞ্জের ৬:৫৮-এর ট্রিপে এখনো ড্রাইভার নেই। রহিম ফাঁকা আছেন।',
  giveDriver: 'রহিমকে দায়িত্ব দিন',
  broken: 'মতিঝিলের বাসটি রাস্তায় নষ্ট হয়েছে। কাছেই ৯ নম্বর বাস আছে।',
  giveBus: '৯ নম্বর বাস পাঠান',
  moving: 'এখন কোনো সিদ্ধান্ত লাগবে না',
  watch: 'প্রতিটি রুটের যাত্রী নিজের বাস আসার সময় দেখছেন।',
  over: 'চারটি বাসই পৌঁছে গেছে',
  result: (n) => `শিফট শুরু ৮:০০টায়। তার আগেই ৪টির মধ্যে ${digits(n)}টি বাস এসেছে। দুটি ট্রিপে আপনার সিদ্ধান্ত লেগেছে, আর জ্যামের খবর ড্রাইভার নিজেই জানিয়েছেন।`,
  again: 'আবার শুরু করুন',
};

export const FLEET_WORDS = { en, bn };
