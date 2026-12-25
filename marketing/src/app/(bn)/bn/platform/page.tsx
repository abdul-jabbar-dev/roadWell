import { pageMeta } from '@/lib/meta';
import { Platform } from '@/views/Platform';

export const metadata = pageMeta({
  title: 'ফ্লিট ও পরিবহন ব্যবস্থাপনা প্ল্যাটফর্ম',
  description: 'লাইভ ট্র্যাকিং, সময়সূচি, স্টাফ পরিবহন, ড্রাইভারের নিরাপত্তা, ডেলিভারি, ভেন্ডর, তেল ও ট্রিপের খরচ, এক প্ল্যাটফর্মে।',
  path: '/platform', lang: 'bn', both: true,
});

export default function Page() { return <Platform lang="bn" />; }
