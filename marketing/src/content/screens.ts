/** Pictures of the released apps with demo data. The driver app has Bangla; the office and rider apps have English menus, so the Bangla pictures show them with Bangla data. */
import type { StaticImageData } from 'next/image';
import bnCost from '@/images/app/bn-cost.webp';
import bnDriver from '@/images/app/bn-driver.webp';
import bnFuel from '@/images/app/bn-fuel.webp';
import bnGoods from '@/images/app/bn-goods.webp';
import bnMap from '@/images/app/bn-map.webp';
import bnParcels from '@/images/app/bn-parcels.webp';
import bnRider from '@/images/app/bn-riderp.webp';
import bnSchedules from '@/images/app/bn-schedules.webp';
import bnToday from '@/images/app/bn-today.webp';
import bnTodayPhone from '@/images/app/bn-todayp.webp';
import bnVendors from '@/images/app/bn-vendors.webp';
import enCost from '@/images/app/en-cost.webp';
import enDriver from '@/images/app/en-driver.webp';
import enFuel from '@/images/app/en-fuel.webp';
import enGoods from '@/images/app/en-goods.webp';
import enMap from '@/images/app/en-map.webp';
import enParcels from '@/images/app/en-parcels.webp';
import enRider from '@/images/app/en-riderp.webp';
import enSchedules from '@/images/app/en-schedules.webp';
import enToday from '@/images/app/en-today.webp';
import enTodayPhone from '@/images/app/en-todayp.webp';
import enVendors from '@/images/app/en-vendors.webp';

export type Screen = { src: StaticImageData; alt: string };
const EN = {
  today: { src: enToday, alt: 'Office dashboard: seven of eight vehicles on the road, and a live list with route, next stop, free seats and minutes to arrival' },
  map: { src: enMap, alt: 'Live map of Dhaka with seven vehicles on five routes' },
  schedules: { src: enSchedules, alt: 'Day plan: one row for each vehicle with its trips on a time line' },
  vendors: { src: enVendors, alt: 'Vendor report: 81 percent on time against a target of 90, with the penalty and the bill worked out' },
  fuel: { src: enFuel, alt: 'Fuel check: expected and filled litres for each vehicle, with two vehicles marked for a review' },
  cost: { src: enCost, alt: 'Trip cost: total, cost per kilometre and per rider, the split by fuel, vendor rent, toll and maintenance, and the margin of each route' },
  parcels: { src: enParcels, alt: 'Parcel list with sender, receiver, handover code, vehicle and status' },
  office: { src: enTodayPhone, alt: 'Admin app: vehicles on the road, trips on time, and live trips with their status' },
  driver: { src: enDriver, alt: 'Driver app during a trip: speed, next stop, arrival time, buttons for jam, breakdown and accident, and SOS' },
  goods: { src: enGoods, alt: 'Driver app on a delivery trip with three parcels, the distance left and the arrival time' },
  rider: { src: enRider, alt: 'Rider app: the bus reaches Khilkhet in 7 minutes, leave in 4 minutes' },
} satisfies Record<string, Screen>;
export type ScreenId = keyof typeof EN;
const BN: Record<ScreenId, Screen> = {
  today: { src: bnToday, alt: 'অফিসের ড্যাশবোর্ড: আটটির মধ্যে সাতটি গাড়ি রাস্তায়, চলতি ট্রিপের রুট, পরের স্টপ, খালি সিট ও সময়' },
  map: { src: bnMap, alt: 'ঢাকার লাইভ ম্যাপে পাঁচটি রুটে সাতটি গাড়ি' },
  schedules: { src: bnSchedules, alt: 'দিনের পরিকল্পনা: প্রতিটি গাড়ির সারিতে সময় অনুযায়ী ট্রিপ' },
  vendors: { src: bnVendors, alt: 'ভেন্ডর রিপোর্ট: লক্ষ্যের বিপরীতে সময়ানুবর্তিতা, জরিমানা ও বিল' },
  fuel: { src: bnFuel, alt: 'তেলের হিসাব: প্রতিটি গাড়িতে কত লাগার কথা আর কত ভরা হয়েছে' },
  cost: { src: bnCost, alt: 'ট্রিপের খরচ: মোট, প্রতি কিলোমিটার ও যাত্রীপ্রতি খরচ, আর রুটভিত্তিক লাভ' },
  parcels: { src: bnParcels, alt: 'পার্সেলের তালিকা: প্রেরক, প্রাপক, কোড, গাড়ি ও অবস্থা' },
  office: { src: bnTodayPhone, alt: 'ফোনে অ্যাডমিন অ্যাপ: রাস্তায় কত গাড়ি, কতটি সময়মতো, আর চলতি ট্রিপ' },
  driver: { src: bnDriver, alt: 'চলতি ট্রিপে ড্রাইভার অ্যাপ: গতি, পরের স্টপ, পৌঁছানোর সময়, জ্যাম, গাড়ি নষ্ট ও দুর্ঘটনার বোতাম, আর SOS' },
  goods: { src: bnGoods, alt: 'পণ্যবাহী ট্রিপে ড্রাইভার অ্যাপ: তিনটি পার্সেল, বাকি পথ ও পৌঁছানোর সময়' },
  rider: { src: bnRider, alt: 'যাত্রী অ্যাপ: খিলক্ষেত স্টপে বাস আসতে ৭ মিনিট, ৪ মিনিটের মধ্যে বের হতে হবে' },
};
export const SCREENS = { en: EN as Record<ScreenId, Screen>, bn: BN };
