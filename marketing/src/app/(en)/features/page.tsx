import Image from 'next/image';
import Link from 'next/link';
import { Answers, Closing, PageHead } from '@/components/parts';
import { LOGIN_URL } from '@/lib/site';
import { APPS } from '@/content/apps';
import adminTrips from '@/images/admin-rail-desktop.webp';
import adminPhone from '@/images/admin-trips-phone.webp';
import { pageMeta } from '@/lib/meta';

const PATH = '/features';
export const metadata = pageMeta({
  title: 'Bus Tracking and Transport Management Features',
  description: 'Which transport problems Routewell solves, and how: live map and ETA, schedules, seats, SOS, branches, vendors, parcels, reports, and who sees your data.',
  path: PATH,
});

/** `need`: the problem, in the words of the person who has it. `name`: the feature. */
const row = (need: string, name: string, text: string) => ({ need, answer: <><strong>{name}.</strong> {text}</> });

const GROUPS = [
  { id: 'live', title: 'Knowing where the bus is', rows: [
    row('Riders and managers call the driver to ask where the bus is', 'Live map', 'Every bus on a trip, on one map, with its route, next stop and driver. Riders see the buses of their own routes.'),
    row('“It comes at about seven” is not a time', 'Arrival time at each stop', 'Worked out from the road and the speed of the bus, and corrected during the trip.'),
    row('Mobile data is weak on part of the road', 'Tracking without internet', 'The phone stores positions and sends them later, so the trip history has no hole.'),
    row('A dot that stands still can mean anything', 'Disconnected', 'The office sees in less than a minute that a phone has lost its internet or its GPS.'),
    row('A bus takes another road', 'Off route', 'The trip is marked when a bus leaves its planned road.'),
  ] },
  { id: 'planning', title: 'Planning the day', rows: [
    row('Somebody writes the same timetable every evening', 'Repeating trips', 'Plan once for the days you choose. Skip or change a single day.'),
    row('Buses are sent out on a holiday', 'Holidays and shifts', 'Set them for one branch or for everyone.'),
    row('One late trip makes the next one late', 'Late chain', 'You see how much later the next trip of that bus and driver will leave.'),
    row('A tired driver, or a licence that has run out', 'Checks before the start', 'Rest time, papers, or two trips at once: for each rule you choose to allow, warn or stop.'),
  ] },
  { id: 'riders', title: 'Riders and seats', rows: [
    row('Strangers should not see where your people travel', 'Join code with approval', 'One code for everyone, and nobody sees a bus before your office approves them.'),
    row('People stand because nobody knew the bus was full', 'Seat booking', 'Riders book a free seat. Regular riders can hold theirs.'),
    row('The bus leaves without somebody who was at the stop', 'Waiting at the stop', 'Riders say that they are waiting, and the driver and the office see how many.'),
    row('A change never reaches everyone', 'Notices', 'Tell riders in the app about an earlier bus or a closed road.'),
  ] },
  { id: 'safety', title: 'Safety on the road', rows: [
    row('A driver needs help and cannot make a call', 'SOS', 'Two presses. The call stays on the office screens, with the bus and its place, until somebody has seen it.'),
    row('Complaints about speed, and no way to check', 'Speed limit', 'Set your own limit. Driving over it for some time is written down with the highest speed.'),
    row('Calling a driver who is driving', 'Messages to the driver', 'Send a short text or ring the phone. The driver confirms with one press.'),
    row('Fitness or insurance runs out unnoticed', 'Vehicle and driver papers', 'Store them with their end date and get a warning 30 days before.'),
  ] },
  { id: 'fleet', title: 'Hired vehicles and parcels', rows: [
    row('A hired bus is invisible', 'Instant trips', 'A private link turns any driver’s phone into a tracker for one trip, in the browser.'),
    row('The company that rents you buses keeps asking for lists', 'Vendor login', 'It manages its own drivers and sees nothing else.'),
    row('Goods go missing between two offices', 'Parcels', 'Load goods on a trip, count them with the receiver, and confirm the handover with a code.'),
  ] },
  { id: 'reports', title: 'Reports and costs', rows: [
    row('“The bus is always late.” Is it?', 'Trip history', 'When each bus left and arrived, how late it was, and the road it drove in the last 30 days.'),
    row('Which shift starts without its people?', 'Shift arrival', 'Which buses reach the office before the shift starts.'),
    row('Nobody knows what a trip costs', 'Fuel and trip costs', 'Fuel, tolls and repairs for each trip, when you switch costs on.'),
    row('Overtime is a guess', 'Driver duty', 'How long each driver was on the road.'),
    row('A route changed, and nobody did it', 'Who changed what', 'A list of the changes your office made, kept for 180 days.'),
  ] },
];

const SEES = [
  ['Company admin', 'Every branch, the team and the bill'],
  ['Branch admin and dispatcher', 'The buses, trips and people of the branches they were given'],
  ['Vendor', 'Only its own buses, drivers and trips'],
  ['Driver', 'Their own trips, the seats, how many wait at each stop, and the parcels they carry'],
  ['Rider', 'The buses of your organization and which seats are taken, never by whom'],
  ['Another customer of Routewell', 'Nothing'],
];
const SECURITY = [
  { need: 'When a driver is tracked', answer: 'From Start until the trip ends, also with the screen off. Never before or after a trip.' },
  { need: 'When a rider is located', answer: 'Only with the app open, and only if the rider allows it. The place is sent while the rider waits, is beside a bus or rides in it.' },
  { need: 'Who gets in', answer: 'People join with a code and wait for your approval. The server checks the role and the organization on every request.' },
  { need: 'Where data is kept', answer: 'In a Postgres database in London. Photos and papers are in private storage and open only through our server, after a check of rights.' },
  { need: 'How long', answer: 'The driven road is deleted after 30 days, and the list of changes after 180 days.' },
  { need: 'What we never do', answer: 'We do not sell data and there are no ads in the apps.' },
];

export default function Features() {
  return (
    <>
      <PageHead h1="Transport problems, and the feature that solves each one" lead="Everything on this page is in the one plan. Use the live map alone at first, and switch the rest on when you need it." trail={[{ name: 'Features', path: PATH }]}>
        <nav className="jump" aria-label="On this page">
          {GROUPS.map((g) => <a key={g.id} href={`#${g.id}`}>{g.title}</a>)}
          <a href="#apps">The three apps</a><a href="#security">Security and data</a>
        </nav>
      </PageHead>
      {GROUPS.map((g) => (
        <section className="section wrap split feature" id={g.id} key={g.id}>
          <h2>{g.title}</h2>
          <Answers rows={g.rows} />
        </section>
      ))}

      <section className="section white" id="apps">
        <div className="wrap">
          <h2>The three apps</h2>
          <p className="intro">For Android. On an iPhone or a computer, <a href={LOGIN_URL}>open Routewell in the browser</a>.</p>
          {APPS.map((a) => (
            <article className={`app-show ${a.image.wide ? 'wide' : ''}`} id={a.id} key={a.id}>
              <figure className={a.image.wide ? 'shot' : 'phone'}>
                <Image src={a.image.src} alt={a.image.alt} sizes={a.image.wide ? '(min-width: 1200px) 1120px, 94vw' : '300px'} />
                <figcaption>Demo data{a.image.wide ? '. The Rider app on Android has the same parts.' : ''}</figcaption>
              </figure>
              <div>
                <h3>{a.name}</h3>
                <p className="who">{a.who}</p>
                <p>{a.lead}</p>
                <Answers rows={a.does.map((d) => ({ need: d.title, answer: d.text }))} />
              </div>
            </article>
          ))}
          <figure className="shot">
            <Image className="on-wide" src={adminTrips} alt="Routewell web app for the office: a live map with three buses above a table of trips with driver, next stop, arrival time and status" sizes="(min-width: 1200px) 1120px, 94vw" />
            <Image className="on-phone" src={adminPhone} alt="Routewell for the office on a phone: a live map with three buses above a list of trips with their status" sizes="300px" />
            <figcaption>The office in the browser. Demo data.</figcaption>
          </figure>
        </div>
      </section>

      <section className="section wrap" id="security">
        <h2>Security, and who sees what</h2>
        <p className="intro">Where people travel is private. This is how it stays that way.</p>
        <Answers rows={SECURITY} />
        <div className="table-box">
          <table>
            <thead><tr><th scope="col">Person</th><th scope="col">What they can see</th></tr></thead>
            <tbody>{SEES.map(([who, what]) => <tr key={who}><th scope="row">{who}</th><td>{what}</td></tr>)}</tbody>
          </table>
        </div>
        <p className="more"><Link href="/policies/privacy">Read the privacy policy</Link></p>
      </section>
      <Closing />
    </>
  );
}
