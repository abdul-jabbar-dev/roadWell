import { pageMeta } from '@/lib/meta';
import { Contact } from '@/views/Contact';

export const metadata = pageMeta({
  title: 'Routewell-এর সাথে যোগাযোগ ও ডেমো',
  description: 'Routewell-এর ডেমোর অনুরোধ করুন, ৩০ দিনের ফ্রি ট্রায়াল শুরু করুন, অথবা অ্যাপ নিয়ে সাহায্য নিন।',
  path: '/contact', lang: 'bn', both: true,
});

export default function Page() { return <Contact lang="bn" />; }
