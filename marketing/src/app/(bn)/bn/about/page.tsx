import { pageMeta } from '@/lib/meta';
import { About } from '@/views/About';

export const metadata = pageMeta({
  title: 'Routewell সম্পর্কে',
  description: 'বাংলাদেশের প্রতিষ্ঠানের জন্য পরিবহন ব্যবস্থাপনা। আমাদের পদ্ধতি, তথ্যের গোপনীয়তা ও সেবার পরিধি।',
  path: '/about', lang: 'bn', both: true,
});

export default function Page() { return <About lang="bn" />; }
