import { Hub } from '@/components/Detail';
import { type Incident, Incidents } from '@/components/Incidents';
import { pageMeta } from '@/lib/meta';

export const metadata = pageMeta({ title: 'Transport and Logistics Problems, Solved', description: 'Solutions for common transport and logistics problems: late buses, rising fuel cost, missing goods, vendor bills, breakdowns, road safety and crowded buses.', path: '/solutions' });

const INCIDENTS: Incident[] = [
  { title: 'A bus will be late', text: 'The delay shows while the bus is on the road, so you can warn the shift or send another vehicle.', tag: '9 min late', tone: 'bad', what: 'Bus 3, Mirpur to Savar', note: 'Arrives 8:06. The shift starts at 8:00.', at: 0.44 },
  { title: 'Passengers want to know when', text: 'They see the bus and the minutes to their own stop. Nobody has to call.', tag: '5 min away', tone: 'ok', what: 'What a passenger at Gabtoli sees', note: 'An alert says when to leave home.', at: 0.4 },
  { title: 'A bus breaks down', text: 'Give the running trip another vehicle. Passengers keep their seats.', tag: 'Changing bus', tone: 'wait', what: 'Bus 9 takes over the trip', note: 'Passengers see the new bus.', at: 0.6 },
  { title: 'A driver needs help', text: 'Two presses, and the call stays on the office screens until somebody answers.', tag: 'SOS', tone: 'bad', what: 'Bus 3, near Gabtoli', note: 'You see which bus, and where.', at: 0.52 },
  { title: 'You hire a vehicle for one day', text: 'Send its driver a link, and it is on your map like your own.', tag: 'On the map', tone: 'ok', what: 'Hired bus, one trip', note: 'The link works for this trip only.', at: 0.74 },
];

export default function Solutions() {
  return (
    <Hub kind="solutions" h1="Transport and logistics problems we solve" lead="Choose the problem that costs you the most. Each page shows what is behind it, and what you can do about it." title="Which one do you know?">
      <section className="section white"><div className="wrap"><h2>Five moments on an ordinary morning</h2><Incidents items={INCIDENTS} /></div></section>
    </Hub>
  );
}
