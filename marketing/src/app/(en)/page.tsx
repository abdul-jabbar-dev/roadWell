import { pageMeta } from '@/lib/meta';
import { Home } from '@/views/Home';

export const metadata = pageMeta({
  title: 'Transport Management System in Bangladesh | Routewell',
  description: 'Transport management for companies, factories, schools, operators and logistics: live tracking, scheduling, drivers, goods and cost. 30 days free.',
  path: '/', both: true,
});

export default function Page() { return <Home lang="en" />; }
