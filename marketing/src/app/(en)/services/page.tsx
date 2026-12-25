import { Hub, Results } from '@/components/Detail';
import { pageMeta } from '@/lib/meta';

export const metadata = pageMeta({ title: 'Transport Management Services for Companies', description: 'Transport management services for companies: live fleet tracking, staff transport, trip planning, drivers, parcels, hired vehicles, reports and cost control.', path: '/services' });

export default function Services() {
  return (
    <Hub kind="services" h1="Everything company transport needs, from one partner" lead="People, vehicles, drivers and goods. Begin with the service you need today and add the others when you are ready." title="Seven services, one monthly plan">
      <Results title="How we work with you" items={[
        { title: 'Start small', text: 'Choose one route or one branch, and use it on real working days.' },
        { title: 'See the result', text: 'Compare delays, calls and costs with the weeks before.' },
        { title: 'Grow at your pace', text: 'Add vehicles, branches and services. You do not change the system.' },
      ]} />
    </Hub>
  );
}
