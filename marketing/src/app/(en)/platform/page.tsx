import { pageMeta } from '@/lib/meta';
import { Platform } from '@/views/Platform';

export const metadata = pageMeta({
  title: 'Fleet and Transport Management Platform',
  description: 'One platform for live fleet tracking, trip scheduling, staff transport, driver safety, goods delivery, vendor management, fuel and trip cost.',
  path: '/platform', both: true,
});

export default function Page() { return <Platform lang="en" />; }
