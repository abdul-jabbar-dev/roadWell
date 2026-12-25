import Link from 'next/link';
import { FleetDemo } from '@/components/FleetDemo';
import { Hero } from '@/components/Hero';
import { type Incident, Incidents } from '@/components/Incidents';
import { JsonLd } from '@/components/JsonLd';
import { Closing, DemoButtons, Faq, PLAN_LINE, PriceBand, Road, Stage, StartButton } from '@/components/parts';
import { PriceCalc } from '@/components/PriceCalc';
import { HOME_FAQ } from '@/content/faq';
import { SOLUTIONS } from '@/content/solutions';
import { pageMeta } from '@/lib/meta';
import { BASE_BUSES, BRANCHES, OFFER, TRIAL_DAYS } from '@/lib/pricing';
import { faqPage, organization, software, website } from '@/lib/schema';

export const metadata = pageMeta({
  title: 'Bus Tracking Software Without GPS Devices | Routewell',
  description: `Live bus tracking for staff, school, university and shuttle buses in Bangladesh. The driver’s phone is the GPS. ${TRIAL_DAYS} days free with ${BASE_BUSES} buses.`,
  path: '/',
  home: true,
});

const FLOW = [
  { title: 'Create your organization', text: 'Mark your office, factory, school or campus on the map. Every route starts or ends there.' },
  { title: 'Draw routes, add buses and drivers', text: 'Put the stops on the map. Give each driver a login.' },
  { title: 'Share one code with riders', text: 'They enter it in the app, and you approve each person.' },
  { title: 'Plan the trips once', text: 'Choose days and times. Each day’s trips are made from the plan.' },
  { title: 'The driver presses Start', text: 'The phone becomes the tracker until the trip ends.' },
  { title: 'Everyone sees the same bus', text: 'Riders see their minutes. The office sees every bus and what needs help.' },
];

const INCIDENTS: Incident[] = [
  { title: 'A bus will be late', text: 'The arrival time follows the real speed of the bus, and the trip changes its colour while it is still on the road.', tag: '9 min late', tone: 'bad', what: 'Bus 3, Mirpur to Savar', note: 'Arrives 8:06. The shift starts at 8:00.', at: 0.44 },
  { title: 'People call to ask where the bus is', text: 'Riders see the bus on a map, with the minutes to their own stop. A “leave now” alert tells them when to walk.', tag: '5 min away', tone: 'ok', what: 'What a rider at Gabtoli sees', note: 'Nobody has to call the driver.', at: 0.4 },
  { title: 'The internet drops on the road', text: 'The phone saves each position and sends it later. Your office sees “Disconnected” instead of a bus that seems to stand still.', tag: 'Disconnected', tone: 'wait', what: 'Bus 3, last seen 7:21', note: 'The road it drives now is saved on the phone.', at: 0.33 },
  { title: 'A bus breaks down with people in it', text: 'Give the running trip another bus or driver. Riders keep their seats.', tag: 'Changing bus', tone: 'wait', what: 'Bus 9 takes over the trip', note: 'Riders see the new bus.', at: 0.6 },
  { title: 'A driver is in trouble', text: 'Two presses on SOS, and the call stays on the office screens until somebody answers it.', tag: 'SOS', tone: 'bad', what: 'Bus 3, near Gabtoli', note: 'The call shows the bus and its place.', at: 0.52 },
  { title: 'You hire a bus for one day', text: 'Send its driver a link by WhatsApp. No app, no account, and it is on your map.', tag: 'On the map', tone: 'ok', what: 'Hired bus, one trip', note: 'The link works for this trip only.', at: 0.74 },
];

export default function Home() {
  return (
    <>
      <Hero>
        <h1>See every bus live, without a GPS device</h1>
        <p className="lead">Routewell is bus tracking software that uses the driver’s phone as the tracker. Riders know when to leave home, and your office sees a delay while there is still time to act.</p>
        <div className="cta"><StartButton /><DemoButtons /></div>
        <p className="fine">{PLAN_LINE}</p>
      </Hero>

      <section className="section wrap">
        <h2>One bus. Three people see what they need.</h2>
        <Stage
          office={{ name: 'The office', text: 'Every bus and every trip on one screen.', href: '/features#admin', alt: 'Routewell web app for the office: a live map with three buses above a table of trips with driver, next stop, arrival time and status' }}
          driver={{ name: 'The driver', text: 'Large buttons, in Bangla first. Press Start and drive.', href: '/features#driver', alt: 'Driver app in Bangla during a trip: next stop in 7 minutes, buttons for jam, breakdown and accident, and an SOS button' }}
          manager={{ name: 'The manager', text: 'What is late and what needs you, on the phone.', href: '/features#admin', alt: 'Admin app on a phone: buses on the road, trips on time, and a list of live trips with their status' }}
        />
        <p className="more">Riders have their own app: the bus on a map, and the minutes to their stop. <Link href="/features#rider">See the Rider app</Link></p>
      </section>

      <section className="section wrap">
        <h2>Mornings go wrong. This is what happens then.</h2>
        <Incidents items={INCIDENTS} />
        <p className="more"><Link href="/features">See every feature</Link></p>
      </section>

      <section className="section white" id="demo">
        <div className="wrap">
          <h2>Now run a morning from the office</h2>
          <p className="intro">Four buses, one shift at 8:00. You are the transport desk. No login needed: this is a simulation, with trips and names that we made up.</p>
          <FleetDemo />
        </div>
      </section>

      <section className="section wrap split">
        <div className="stay">
          <h2>From sign-up to the first live trip</h2>
          <p>You need a map, a driver with an Android phone, and a list of stops. Start with one bus and one route, and add the rest when it works.</p>
          <p><Link href="/how-it-works">Read the whole flow, step by step</Link></p>
        </div>
        <Road stops={FLOW} />
      </section>

      <section className="section green who-for">
        <div className="wrap">
          <h2>Made for people who move people</h2>
          <ul>
            {SOLUTIONS.map((s) => (
              <li key={s.id}><h3><Link href={`/solutions#${s.id}`}>{s.name}</Link></h3><p>{s.teaser}</p></li>
            ))}
          </ul>
        </div>
      </section>

      <PriceBand>
        {OFFER && <span className="pill sun">Launch offer for early customers</span>}
        <h2>{BASE_BUSES} buses, {BRANCHES} branches, every feature</h2>
        <PriceCalc />
        <p>The first {TRIAL_DAYS} days are free. Riders are not counted, and there is no device to buy first.</p>
        <p><Link href="/pricing">See what is included</Link></p>
      </PriceBand>

      <Faq items={HOME_FAQ} />
      <Closing />
      <JsonLd graph={[organization, website, software, faqPage(HOME_FAQ)]} />
    </>
  );
}
