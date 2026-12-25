import { pageMeta } from '@/lib/meta';
import { Home } from '@/views/Home';

export const metadata = pageMeta({
  title: 'প্রতিষ্ঠানের পরিবহন ব্যবস্থাপনা | Routewell',
  description: 'কোম্পানি, কারখানা, স্কুল, পরিবহন ব্যবসা ও লজিস্টিকসের পরিবহন ব্যবস্থাপনা: লাইভ ট্র্যাকিং, সময়সূচি, ড্রাইভার, পণ্য ও খরচ। ৩০ দিন ফ্রি।',
  path: '/', lang: 'bn', both: true,
});

export default function Page() { return <Home lang="bn" />; }
