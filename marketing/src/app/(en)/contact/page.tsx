import { pageMeta } from '@/lib/meta';
import { Contact } from '@/views/Contact';

export const metadata = pageMeta({
  title: 'Contact Routewell: Request a Demo or Get Support',
  description: 'Request a demo of Routewell, start the 30-day free trial, or get help with the Rider, Driver and Admin apps.',
  path: '/contact', both: true,
});

export default function Page() { return <Contact lang="en" />; }
