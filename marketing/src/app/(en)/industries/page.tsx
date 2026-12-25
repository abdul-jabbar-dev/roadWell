import { pageMeta } from '@/lib/meta';
import { Industries } from '@/views/Industries';

export const metadata = pageMeta({
  title: 'Transport Management by Industry',
  description: 'Transport management for corporate offices, garments and manufacturing, schools and universities, transport operators, logistics, healthcare and hospitality.',
  path: '/industries', both: true,
});

export default function Page() { return <Industries lang="en" />; }
