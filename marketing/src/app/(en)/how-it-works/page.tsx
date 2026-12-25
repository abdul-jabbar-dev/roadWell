import Image from 'next/image';
import Link from 'next/link';
import { JsonLd } from '@/components/JsonLd';
import { Closing, Faq, PageHead, Road } from '@/components/parts';
import { HOW_FAQ } from '@/content/faq';
import driverReady from '@/images/driverphone-ready-phone.webp';
import tripsPhone from '@/images/admin-trips-phone.webp';
import { pageMeta } from '@/lib/meta';
import { BASE_BUSES, BASE_PRICE, BRANCHES, EXTRA_BUS, GRACE_DAYS, taka, TRIAL_DAYS } from '@/lib/pricing';
import { faqPage } from '@/lib/schema';

const PATH = '/how-it-works';
export const metadata = pageMeta({
  title: 'How Bus Tracking Works, from Setup to Daily Trips',
  description: 'The full Routewell flow: set up routes and drivers, approve riders, plan trips, track buses live from the driver’s phone, handle delays and read the reports.',
  path: PATH,
});

const SETUP = [
  { title: 'Create your organization', text: 'Write its name and your mobile number, and mark your main location on the map. You are the first admin, and the free trial starts.' },
  { title: 'Draw the routes', text: 'Place the stops on the map. The road between them is drawn for you, and arrival times follow from it.' },
  { title: 'Add buses', text: 'Name, number plate, type and seats. Give a bus its usual route and driver, so that starting a trip takes one press.' },
  { title: 'Add drivers', text: 'Make a login for each driver. They install the Driver app and log in once.' },
  { title: 'Invite riders', text: 'Share one join code by notice board, email or WhatsApp. Each request waits until your office approves it.' },
  { title: 'Plan the timetable', text: 'Choose the days, the time, the bus and the driver. Mark holidays once for all trips.' },
];
const DAY = [
  { when: 'The evening before', title: 'The office checks tomorrow', text: 'Trips are written down 12 hours ahead. A trip without a driver or bus shows under “Needs you”.' },
  { when: '30 minutes before', title: 'The driver gets a reminder', text: 'The trip is open in the Driver app, with the stops and the time to leave.' },
  { when: 'Departure', title: 'The driver presses Start', text: 'The phone sends its position. The bus appears on the map for the office and for the riders of that route.' },
  { when: 'On the road', title: 'Riders know when to leave', text: 'They see the minutes to their stop, get a “leave now” alert, and can tell the driver that they are waiting.' },
  { when: 'If something happens', title: 'The office acts', text: 'Late, off route, broken down or disconnected: the trip changes its status. The office can message the driver, or change the bus or the driver.' },
  { when: 'Arrival', title: 'The trip ends by itself', text: 'The phone stops sending. The driven road, the delay and the people carried go into the reports.' },
];
const ROLES = [
  ['Company admin', 'Everything, in every branch, with billing and the team'],
  ['Branch admin', 'Routes, buses, drivers, riders and trips of the branches they were given'],
  ['Dispatcher', 'Runs the day: starts and ends trips, posts notices, approves riders'],
  ['Vendor', 'A company that rents you buses. Sees only its own buses, drivers and trips'],
  ['Driver', 'Drives, reports jams and breakdowns, marks seats, hands over parcels'],
  ['Rider', 'Sees the buses of your organization, books a seat, says “I am waiting here”'],
];

export default function HowItWorks() {
  return (
    <>
      <PageHead h1="How Routewell tracks your buses" lead="You set it up once. After that, a day of transport is mostly drivers pressing Start and your office looking at what needs a decision." trail={[{ name: 'How it works', path: PATH }]} />

      <section className="section wrap split">
        <div className="stay">
          <h2>Set up once</h2>
          <p>The office does this, on a computer or in the Admin app. You can begin with one route and one bus.</p>
        </div>
        <Road stops={SETUP} />
      </section>

      <section className="section white">
        <div className="wrap split">
          <div className="stay">
            <h2>Every working day</h2>
            <p>The same trip, seen by the office, the driver and the riders.</p>
            <div className="phones">
              <Image src={driverReady} alt="Driver app in Bangla before a trip: the trip is ready, with a large green start button" sizes="220px" />
              <Image src={tripsPhone} alt="Admin app: a map with buses and a list of trips marked on time, off route and waiting for driver" sizes="220px" />
            </div>
          </div>
          <Road stops={DAY} />
        </div>
      </section>

      <section className="section wrap">
        <h2>Who does what</h2>
        <p className="intro">Each person sees only what their work needs. The server checks every action, not only the screen.</p>
        <div className="table-box">
          <table>
            <thead><tr><th scope="col">Role</th><th scope="col">What they do in Routewell</th></tr></thead>
            <tbody>{ROLES.map(([role, does]) => <tr key={role}><th scope="row">{role}</th><td>{does}</td></tr>)}</tbody>
          </table>
        </div>
      </section>

      <section className="section wrap split">
        <div className="stay">
          <h2>What you pay, and when</h2>
          <p>One monthly plan, and a price for each bus above it. <Link href="/pricing">See pricing</Link></p>
        </div>
        <Road stops={[
          { title: `${TRIAL_DAYS} days free`, text: `${BASE_BUSES} buses and ${BRANCHES} branches, with everything switched on. We do not ask for payment details.` },
          { title: `${taka(BASE_PRICE)} each month`, text: `The same ${BASE_BUSES} buses and ${BRANCHES} branches. Each extra bus adds ${taka(EXTRA_BUS)}. Pay by bKash, Nagad or bank transfer. If you pay early, you lose no days.` },
          { title: `${GRACE_DAYS} extra days if you are late`, text: 'Buses keep running on the map while the admin sees a reminder.' },
          { title: 'Then a pause, not a delete', text: 'Riders and drivers cannot open the service until you pay. Your data stays.' },
        ]} />
      </section>

      <Faq items={HOW_FAQ} />
      <Closing />
      <JsonLd graph={[faqPage(HOW_FAQ)]} />
    </>
  );
}
