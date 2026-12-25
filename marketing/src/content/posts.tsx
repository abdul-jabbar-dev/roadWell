import Link from 'next/link';
import type { ReactNode } from 'react';

export type Post = { slug: string; title: string; seo: string; description: string; date: string; body: ReactNode };

const COMPARE = [
  ['What you buy', 'A device and a SIM card for each vehicle', 'Nothing, when the driver has an Android phone'],
  ['Setup', 'A technician wires it into the vehicle', 'The driver installs an app and logs in'],
  ['Works when', 'Always, also when the bus is parked', 'During a trip, from Start to End'],
  ['What it knows', 'The vehicle', 'The trip: its driver, route, stops, riders and seats'],
  ['Hired bus for one day', 'Not practical', 'Send the driver a link'],
  ['A driver who needs help', 'Only with an extra SOS button', 'SOS, jam and breakdown buttons are on the screen'],
  ['Depends on', 'The power and wiring of the vehicle', 'The driver pressing Start and a charged phone'],
  ['Theft and engine lock', 'Yes, with many devices', 'No'],
];
const PLAN = [
  ['Shift starts', '8:00'], ['Time to walk in and check in', '10 minutes'], ['Bus should arrive', '7:50'], ['Usual drive in the morning', '45 minutes'],
  ['Six stops, one minute each', '6 minutes'], ['Reserve for a normal jam', '10 minutes'], ['Bus leaves the first stop', '6:49'],
];

/** Newest first. A new post here gets its page, its place on /blog and in the sitemap by itself. */
export const POSTS: Post[] = [
  {
    slug: 'gps-tracker-vs-phone-tracking',
    title: 'GPS tracker or the driver’s phone: which one should track your bus?',
    seo: 'Bus GPS Tracker or Phone Tracking: Which One to Use',
    description: 'A fair comparison of wired GPS trackers and phone-based bus tracking: cost, setup, riders, hired buses, theft. Includes when a GPS device is better.',
    date: '2026-12-25',
    body: <>
      <p>Both put a bus on a map. They answer different questions, and for some fleets a wired device is the right choice. We make a phone-based system, so read this knowing that. We have tried to be fair.</p>
      <h2>Side by side</h2>
      <div className="table-box">
        <table className="compare">
          <thead><tr><td /><th scope="col">Wired GPS tracker</th><th scope="col">Routewell on the driver’s phone</th></tr></thead>
          <tbody>{COMPARE.map(([what, gps, phone]) => <tr key={what}><th scope="row">{what}</th><td data-for="Wired GPS tracker">{gps}</td><td data-for="Routewell">{phone}</td></tr>)}</tbody>
        </table>
      </div>
      <h2>Choose a GPS device when</h2>
      <ul className="plain">
        <li>you want to know where a vehicle is at night or when it is parked</li>
        <li>theft is your main worry, and you want to stop the engine from far away</li>
        <li>your drivers have no smartphone</li>
      </ul>
      <h2>Choose the phone when</h2>
      <ul className="plain">
        <li>people wait for your buses and need the arrival time</li>
        <li>you plan trips, drivers and seats, not only vehicles</li>
        <li>you rent buses, or their number changes</li>
        <li>you want to try it this week with one bus</li>
      </ul>
      <h2>The weak side of a phone</h2>
      <p>A phone tracks only when the driver starts the trip, and it needs a charge. So the office must see quickly when a trip has not started or a phone went silent. In Routewell a planned trip that nobody has started is shown as late, and a phone without a signal as disconnected.</p>
      <p>Routewell does not connect to wired GPS devices today. <Link href="/how-it-works">See how it works with a phone</Link>.</p>
    </>,
  },
  {
    slug: 'staff-bus-timetable-before-the-shift',
    title: 'How to plan a staff bus so that it arrives before the shift',
    seo: 'Staff Bus Timetable: How to Arrive Before the Shift',
    description: 'Plan a staff bus timetable backwards from the start of the shift: arrival, drive, stops and reserve. With a worked example and what to check each month.',
    date: '2026-12-25',
    body: <>
      <p>Most staff bus timetables begin with the time the bus leaves. The people on it care about another time: when their shift starts. Plan from that end.</p>
      <h2>Count backwards</h2>
      <p>Here is one route with example numbers. Put in your own.</p>
      <div className="table-box"><table><tbody>{PLAN.map(([what, time]) => <tr key={what}><th scope="row">{what}</th><td>{time}</td></tr>)}</tbody></table></div>
      <p>Tell riders the time for their own stop, not only the first departure. Somebody at the fourth stop who knows only “6:49” will either wait for twenty minutes or miss the bus.</p>
      <h2>Measure the drive at the right hour</h2>
      <p>A drive that takes 30 minutes on a Friday can take much longer on a working morning. Drive the route at the real hour on two or three working days, and use the slower one. The history of earlier trips is even better, when you have it.</p>
      <h2>Give each trip one driver and one spare plan</h2>
      <ul className="plain">
        <li>Write the driver and the bus next to every trip the evening before.</li>
        <li>Decide who is called when a driver is ill. One name is enough.</li>
        <li>Check that the same bus is not needed for another trip too early after this one.</li>
      </ul>
      <h2>Look at it once a month</h2>
      <p>Compare the planned and the real arrival. If a route is late more than once a week, it does not have a bad driver. It has too little time. Move the departure, or remove a stop.</p>
      <p>In Routewell the plan makes each day’s trips by itself, and the shift arrival report does this comparison. <Link href="/services/trip-planning">See trip planning</Link>.</p>
    </>,
  },
  {
    slug: 'questions-before-school-bus-tracking',
    title: 'Nine questions to ask before your school buys bus tracking',
    seo: 'School Bus Tracking App: 9 Questions to Ask First',
    description: 'A checklist for schools that compare bus tracking apps: who can see the bus, what is stored and for how long, what happens without internet, and the real cost.',
    date: '2026-12-25',
    body: <>
      <p>A map with a moving bus looks the same in every sales demo. The differences show later. Ask these questions of every company you talk to, and of us.</p>
      <h2>About children and privacy</h2>
      <ol className="plain">
        <li><strong>Who can see the bus?</strong> A code that is passed around in a chat group is not enough. The school should approve each person, and be able to remove one.</li>
        <li><strong>What is stored, and for how long?</strong> Ask for a number of days. “As long as necessary” is not an answer.</li>
        <li><strong>Can one family see another?</strong> They should see that a seat is taken, not whose it is.</li>
      </ol>
      <h2>About bad days</h2>
      <ol className="plain" start={4}>
        <li><strong>What happens when the driver has no internet?</strong> The map should say so. A bus that seems to stand still worries parents more than an honest “no signal”.</li>
        <li><strong>What does the driver do in an emergency?</strong> It must work without typing and without a phone call.</li>
        <li><strong>What if the bus is changed in the middle of a trip?</strong> Families should go on seeing their trip, not an empty map.</li>
      </ol>
      <h2>About cost</h2>
      <ol className="plain" start={7}>
        <li><strong>What do we pay in the first year, with devices, installation and SIM cards?</strong> Compare that sum, not the monthly price.</li>
        <li><strong>Do we pay for each student?</strong> If so, the price grows every January.</li>
        <li><strong>Can we try it with our own buses first?</strong> A week of real mornings tells you more than any demo.</li>
      </ol>
      <p>Our own answers are on the pages about <Link href="/why-routewell#privacy">privacy</Link> and <Link href="/pricing">pricing</Link>.</p>
    </>,
  },
];

export const postOf = (slug: string) => POSTS.find((p) => p.slug === slug);
export const longDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
