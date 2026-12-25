import Link from 'next/link';
import { Directory } from '@/components/Detail';
import { Hero } from '@/components/Hero';
import { JsonLd } from '@/components/JsonLd';
import { Closing, DemoButtons, PLAN_LINE, Stage, StartButton } from '@/components/parts';
import { linksOf } from '@/content/details';
import { pageMeta } from '@/lib/meta';
import { BASE_BUSES, TRIAL_DAYS } from '@/lib/pricing';
import { organization, software, website } from '@/lib/schema';

export const metadata = pageMeta({
  title: 'Transport Management for Companies in Bangladesh | Routewell',
  description: `Run staff buses, school transport, hired vehicles and goods from one place. Live tracking, planning, drivers and costs. ${TRIAL_DAYS} days free with ${BASE_BUSES} buses.`,
  path: '/',
  home: true,
});

export default function Home() {
  return (
    <>
      <Hero>
        <h1>Company transport that runs on time</h1>
        <p className="lead">Routewell helps companies, factories, schools and transport operators manage buses, drivers and goods from one place.</p>
        <div className="cta"><StartButton /><DemoButtons /></div>
        <p className="fine">{PLAN_LINE}</p>
      </Hero>

      <section className="section wrap">
        <h2>What does transport cost your business today?</h2>
        <p className="intro">Late shifts, wasted fuel, missing goods and endless calls. These are the problems we solve most directly.</p>
        <Directory links={linksOf('solutions').slice(0, 6)} />
        <p className="more"><Link href="/solutions">All problems we solve</Link></p>
      </section>

      <section className="section white">
        <div className="wrap">
          <h2>One system for the whole journey</h2>
          <Stage
            office={{ name: 'Your office', text: 'Every vehicle and every trip on one screen.', href: '/services/live-fleet-tracking', alt: 'Office screen: a live map with three buses above a list of trips with driver, next stop, arrival time and status' }}
            driver={{ name: 'Your drivers', text: 'Large buttons, in Bangla first.', href: '/services/driver-management', alt: 'Driver’s phone in Bangla during a trip: next stop in 7 minutes, buttons for jam, breakdown and accident, and SOS' }}
            manager={{ name: 'Your managers', text: 'What is late, and what needs a decision.', href: '/services/reports-and-costs', alt: 'Manager’s phone: buses on the road, trips on time, and a list of live trips with their status' }}
          />
          <p className="more"><Link href="/services">See our seven services</Link></p>
        </div>
      </section>

      <section className="section green who-for">
        <div className="wrap">
          <h2>Made for organizations that move people and goods</h2>
          <ul className="six">
            {linksOf('industries').map((s) => <li key={s.href}><h3><Link href={s.href}>{s.name}</Link></h3><p>{s.teaser}</p></li>)}
          </ul>
        </div>
      </section>

      <section className="section wrap split">
        <div><h2>Good for your people, and for your budget</h2></div>
        <div>
          <p className="intro">Employees arrive on time. Vehicles are used well. Vendor bills can be checked. And there is no equipment to buy first.</p>
          <p className="more"><Link href="/why-routewell">What your company gains</Link></p>
          <p><Link href="/live-demo">Try a morning at the transport desk</Link></p>
        </div>
      </section>

      <Closing />
      <JsonLd graph={[organization, website, software]} />
    </>
  );
}
