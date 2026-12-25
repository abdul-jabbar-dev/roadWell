/**
 * Numbers on the site. Each one is a limit of the product or a test of ours, never an estimate.
 * Load: docs/ARCHITECTURE.md, section 8. 600 vehicles of 20 customers with 200 viewers (23 December 2026);
 * 1,200 open pages (24 December 2026). Passengers get positions every 4 seconds: the same file, section 4.
 */
export type Figure = { value: string; label: string };
const EN: Figure[] = [
  { value: '600', label: 'vehicles tracked at the same time in our load test' },
  { value: '1,200', label: 'screens open at the same moment in our load test' },
  { value: '4 sec', label: 'between position updates on a passenger’s map' },
  { value: '0', label: 'tracking devices to buy or install' },
];
const BN: Figure[] = [
  { value: '৬০০', label: 'গাড়ি একসাথে ট্র্যাক হয়েছে আমাদের লোড টেস্টে' },
  { value: '১,২০০', label: 'স্ক্রিন একই মুহূর্তে খোলা ছিল আমাদের লোড টেস্টে' },
  { value: '৪ সেকেন্ড', label: 'পরপর যাত্রীর ম্যাপে গাড়ির অবস্থান হালনাগাদ হয়' },
  { value: '০', label: 'ট্র্যাকিং যন্ত্র কিনতে বা বসাতে হয়' },
];
export const TESTED = { en: EN, bn: BN };
export const TESTED_NOTE = {
  en: 'Our own tests, December 2026: 600 simulated vehicles of 20 organizations, and 1,200 simulated screens. They are not customer figures.',
  bn: 'আমাদের নিজস্ব পরীক্ষা, ডিসেম্বর ২০২৬: ২০টি প্রতিষ্ঠানের ৬০০টি কৃত্রিম গাড়ি ও ১,২০০টি কৃত্রিম স্ক্রিন। এগুলো গ্রাহকের সংখ্যা নয়।',
};
