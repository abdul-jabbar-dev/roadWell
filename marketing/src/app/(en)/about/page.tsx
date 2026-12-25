import { pageMeta } from '@/lib/meta';
import { About } from '@/views/About';

export const metadata = pageMeta({
  title: 'About Routewell',
  description: 'Routewell provides transport management for organizations in Bangladesh. Our approach, our commitments on data and price, and the scope of the service.',
  path: '/about', both: true,
});

export default function Page() { return <About lang="en" />; }
