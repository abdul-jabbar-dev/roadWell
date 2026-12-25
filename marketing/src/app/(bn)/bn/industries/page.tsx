import { pageMeta } from '@/lib/meta';
import { Industries } from '@/views/Industries';

export const metadata = pageMeta({
  title: 'ইন্ডাস্ট্রি অনুযায়ী পরিবহন ব্যবস্থাপনা',
  description: 'কর্পোরেট অফিস, গার্মেন্টস, স্কুল ও বিশ্ববিদ্যালয়, পরিবহন ব্যবসা, লজিস্টিকস, হাসপাতাল ও হোটেলের পরিবহন ব্যবস্থাপনা।',
  path: '/industries', lang: 'bn', both: true,
});

export default function Page() { return <Industries lang="bn" />; }
