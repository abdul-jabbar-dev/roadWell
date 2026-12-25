import { Hub } from '@/components/Detail';
import { pageMeta } from '@/lib/meta';

export const metadata = pageMeta({ title: 'Industries: Offices, Factories, Schools, Logistics', description: 'Transport management for corporate offices, factories and garments, schools, universities, transport operators, and logistics and distribution companies.', path: '/industries' });

export default function Industries() {
  return <Hub kind="industries" h1="Made for organizations that move people and goods" lead="A factory gate, a school and a warehouse have different mornings. See how Routewell fits yours." title="Find your industry" />;
}
