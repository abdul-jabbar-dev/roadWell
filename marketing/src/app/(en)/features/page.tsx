import Link from 'next/link';
import { Answers, Closing, PageHead } from '@/components/parts';
import { pageMeta } from '@/lib/meta';

const PATH = '/features';
export const metadata = pageMeta({
  title: 'Transport Management Features',
  description: 'Which transport problems Routewell solves, and how: live map, arrival times, schedules, seats, SOS, vendors, goods, fuel and reports.',
  path: PATH,
});

/** `need`: the problem, in the words of the person who has it. `name`: the feature. */
const row = (need: string, name: string, text: string) => ({ need, answer: <><strong>{name}.</strong> {text}</> });

const GROUPS = [
  { id: 'live', more: '/services/live-fleet-tracking', title: 'Knowing where the bus is', rows: [
    row('Riders and managers call the driver to ask where the bus is', 'Live map', 'Every bus on a trip, on one map, with its route, next stop and driver. Riders see the buses of their own routes.'),
    row('“It comes at about seven” is not a time', 'Arrival time at each stop', 'Worked out from the road and the speed of the bus, and corrected during the trip.'),
    row('Part of the road has no mobile network', 'Nothing gets lost', 'The trip is recorded all the way, and your office receives it when the network is back.'),
    row('A dot that stands still can mean anything', 'Out of contact', 'The office sees that a vehicle is out of contact, instead of believing that it stands still.'),
    row('A bus takes another road', 'Off route', 'The trip is marked when a bus leaves its planned road.'),
  ] },
  { id: 'planning', more: '/services/trip-planning', title: 'Planning the day', rows: [
    row('Somebody writes the same timetable every evening', 'Repeating trips', 'Plan once for the days you choose. Skip or change a single day.'),
    row('Buses are sent out on a holiday', 'Holidays and shifts', 'Set them for one branch or for everyone.'),
    row('One late trip makes the next one late', 'Late chain', 'You see how much later the next trip of that bus and driver will leave.'),
    row('A tired driver, or a licence that has run out', 'Checks before the start', 'Rest time, papers, or two trips at once: for each rule you choose to allow, warn or stop.'),
  ] },
  { id: 'riders', more: '/services/passenger-transport', title: 'Riders and seats', rows: [
    row('Strangers should not see where your people travel', 'Join code with approval', 'One code for everyone, and nobody sees a bus before your office approves them.'),
    row('People stand because nobody knew the bus was full', 'Seat booking', 'Riders book a free seat. Regular riders can hold theirs.'),
    row('The bus leaves without somebody who was at the stop', 'Waiting at the stop', 'Riders say that they are waiting, and the driver and the office see how many.'),
    row('A change never reaches everyone', 'Notices', 'Tell riders in the app about an earlier bus or a closed road.'),
  ] },
  { id: 'safety', more: '/services/driver-management', title: 'Safety on the road', rows: [
    row('A driver needs help and cannot make a call', 'SOS', 'Two presses. The call stays on the office screens, with the bus and its place, until somebody has seen it.'),
    row('Complaints about speed, and no way to check', 'Speed limit', 'Set your own limit. Driving over it for some time is written down with the highest speed.'),
    row('Calling a driver who is driving', 'Messages to the driver', 'Send a short text or ring the phone. The driver confirms with one press.'),
    row('Fitness or insurance runs out unnoticed', 'Vehicle and driver papers', 'Store them with their end date and get a warning 30 days before.'),
  ] },
  { id: 'fleet', more: '/services/hired-vehicles', title: 'Hired vehicles and vendors', rows: [
    row('A hired bus is invisible', 'Instant trips', 'A private link turns any driver’s phone into a tracker for one trip, in the browser.'),
    row('The company that rents you buses keeps asking for lists', 'Vendor login', 'It manages its own drivers and sees nothing else.'),
    row('Nobody knows whether the vendor keeps to the time', 'On-time target and penalty', 'Agree on a target. A missed one, and what it costs, is worked out for you.'),
    row('The vendor’s bill does not match your list', 'Billing figures', 'Finished trips and prices per trip, ready to export.'),
  ] },
  { id: 'goods', more: '/services/parcels-and-goods', title: 'Parcels and goods', rows: [
    row('Goods go missing between two locations', 'Goods list and count', 'The driver counts at loading and again with the receiver. A difference is reported.'),
    row('Goods reach the wrong hands', 'Handover code', 'The receiver gets a code, and only that code releases the goods.'),
    row('“We never received it”', 'Photo and signature', 'Proof of each delivery, kept for 90 days.'),
    row('Parcels wait while vehicles run half empty', 'Next trip of the route', 'A parcel gets on the next trip by itself, within the weight you allow.'),
  ] },
  { id: 'reports', more: '/services/reports-and-costs', title: 'Reports and costs', rows: [
    row('“The bus is always late.” Is it?', 'Trip history', 'When each bus left and arrived, how late it was, and the road it drove in the last 30 days.'),
    row('Which shift starts without its people?', 'Shift arrival', 'Which buses reach the office before the shift starts.'),
    row('Nobody knows what a trip costs', 'Fuel and trip costs', 'Fuel, tolls and repairs for each trip, when you switch costs on.'),
    row('Fuel use looks too high', 'Fuel check', 'Fuel compared with the distance and the mileage you expect.'),
    row('Overtime is a guess', 'Driver duty', 'Check-in, check-out, driving hours and overtime for each driver.'),
    row('A route changed, and nobody did it', 'Who changed what', 'A list of the changes your office made, kept for 180 days.'),
  ] },
];

export default function Features() {
  return (
    <>
      <PageHead h1="Every feature, and the problem it solves" lead="All of them are in the one plan. Use the live map alone at first, and switch on the rest when you need it." trail={[{ name: 'Features', path: PATH }]}>
        <nav className="jump" aria-label="On this page">{GROUPS.map((g) => <a key={g.id} href={`#${g.id}`}>{g.title}</a>)}</nav>
      </PageHead>
      {GROUPS.map((g, i) => (
        <section className={`section ${i % 2 ? 'white' : ''}`} id={g.id} key={g.id}>
          <div className="wrap split feature">
            <div className="stay"><h2>{g.title}</h2><p><Link href={g.more}>See the service</Link></p></div>
            <Answers rows={g.rows} />
          </div>
        </section>
      ))}
      <Closing />
    </>
  );
}
