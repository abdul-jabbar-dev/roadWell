/** The short facts on the front page: what it costs and what it does. Each one is true of the product, never an estimate. */
import { DAY_RATE, taka, takaBn, TRIAL_DAYS } from '@/lib/pricing';

export type Figure = { value: string; label: string };
const n = (v: number) => v.toLocaleString('bn-BD');
const EN: Figure[] = [
  { value: taka(DAY_RATE), label: 'a vehicle a day in the monthly plan, every feature' },
  { value: `${TRIAL_DAYS} days`, label: 'free to try, no payment details' },
  { value: 'Live', label: 'map, arrival times and alerts for riders' },
  { value: '0', label: 'tracking devices to buy or install' },
];
const BN: Figure[] = [
  { value: takaBn(DAY_RATE), label: 'গাড়িপ্রতি দিনে, মাসিক প্ল্যানে, সব সুবিধাসহ' },
  { value: `${n(TRIAL_DAYS)} দিন`, label: 'ফ্রি ট্রায়াল, টাকার তথ্য লাগে না' },
  { value: 'লাইভ', label: 'ম্যাপ, পৌঁছানোর সময় ও যাত্রীর অ্যালার্ট' },
  { value: '০', label: 'ট্র্যাকিং যন্ত্র কিনতে বা বসাতে হয়' },
];
export const FACTS = { en: EN, bn: BN };
