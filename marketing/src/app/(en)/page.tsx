import Link from 'next/link';
import { FleetDemo } from '@/components/FleetDemo';
import { HeroDemo } from '@/components/HeroDemo';
import { JsonLd } from '@/components/JsonLd';
import { Answers, Closing, DemoButtons, Faq, OFFER_LINE, PLAN_LINE, Road, StartButton } from '@/components/parts';
import { PriceCalc } from '@/components/PriceCalc';
import { APPS } from '@/content/apps';
import { HOME_FAQ } from '@/content/faq';
import { SOLUTIONS } from '@/content/solutions';
import { pageMeta } from '@/lib/meta';
import { BASE_BUSES, BASE_PRICE, BRANCHES, EXTRA_BUS, taka, TRIAL_DAYS } from '@/lib/pricing';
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

const PROBLEMS = [
  { need: 'People call all morning to ask where the bus is', answer: 'Riders see the bus on a map, with the minutes to their own stop. A “leave now” alert tells them when to walk.' },
  { need: 'You learn that a bus is late when it is already late', answer: 'Arrival times follow the real speed of the bus. A late trip changes its colour on your screen while it is still on the road.' },
  { need: 'GPS devices cost money before the first trip', answer: 'The driver’s Android phone is the tracker. There is no device, no wiring and no extra SIM card.' },
  { need: 'The internet drops on the road', answer: 'The phone saves each position and sends it later. Your office sees “Disconnected” instead of a bus that seems to stand still.' },
  { need: 'A bus breaks down with people in it', answer: 'Give the running trip another bus or driver. Riders keep their seats.' },
  { need: 'A driver is in trouble', answer: 'Two presses on SOS, and the call stays on the office screens until somebody answers it.' },
  { need: 'You hire a bus for one day', answer: 'Send its driver a link by WhatsApp. No app, no account, and it is on your map.' },
  { need: 'Nobody was planned to drive', answer: 'You see it hours before the trip leaves, not when riders are already waiting.' },
];

export default function Home() {
  return (
    <>
      <HeroDemo>
        <h1>Live bus tracking without a GPS device</h1>
        <p className="lead">Routewell uses the driver’s phone as the tracker. Riders see when their bus arrives, and your office runs every trip from one screen.</p>
        <div className="cta"><StartButton /><DemoButtons /></div>
        <p className="fine">{PLAN_LINE}</p>
      </HeroDemo>

      <section className="section wrap" id="demo">
        <h2>Now run a morning from the office</h2>
        <p className="intro">Four buses, one shift at 8:00. You are the transport desk. No login needed: this is a simulation, with trips and names that we made up.</p>
        <FleetDemo />
      </section>

      <section className="section tint">
        <div className="wrap">
          <h2>The problem, and what Routewell does about it</h2>
          <Answers rows={PROBLEMS} />
          <p className="more"><Link href="/features">See every feature</Link></p>
        </div>
      </section>

      <section className="section wrap">
        <h2>One bus, three apps</h2>
        <p className="intro">Bus tracking software only works when everybody around the bus uses it. So each person gets an app that shows their part and nothing else.</p>
        <div className="trio">
          {APPS.map((a) => (
            <article key={a.id}>
              <h3><Link href={`/features#${a.id}`}>{a.name}</Link></h3>
              <p className="who">{a.who}</p>
              <p>{a.short}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="section tint">
        <div className="wrap split">
          <div className="stay">
            <h2>From sign-up to the first live trip</h2>
            <p>You need a map, a driver with an Android phone, and a list of stops. Start with one bus and one route, and add the rest when it works.</p>
            <p><Link href="/how-it-works">Read the whole flow, step by step</Link></p>
          </div>
          <Road stops={FLOW} />
        </div>
      </section>

      <section className="section wrap who-for">
        <h2>Made for people who move people</h2>
        <ul>
          {SOLUTIONS.map((s) => (
            <li key={s.id}><Link href={`/solutions#${s.id}`}>{s.name}</Link><p>{s.teaser}</p></li>
          ))}
        </ul>
      </section>

      <section className="section green" id="price">
        <div className="wrap split even">
          <div>
            <h2>{taka(BASE_PRICE)} a month for {BASE_BUSES} buses</h2>
            <p>{BRANCHES} branches, every app and every feature are included. Each extra bus adds {taka(EXTRA_BUS)}. Riders are not counted, and there is no device to buy first.</p>
            {OFFER_LINE && <p>{OFFER_LINE}</p>}
            <p>The first {TRIAL_DAYS} days are free.</p>
            <p><Link href="/pricing">See what is included</Link></p>
          </div>
          <PriceCalc />
        </div>
      </section>

      <Faq items={HOME_FAQ} />
      <Closing />
      <JsonLd graph={[organization, website, software, faqPage(HOME_FAQ)]} />
    </>
  );
}
