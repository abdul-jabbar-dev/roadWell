import Link from 'next/link';
import { Directory, Results } from '@/components/Detail';
import { Answers, Closing, PageHead } from '@/components/parts';
import { linksOf } from '@/content/details';
import { pageMeta } from '@/lib/meta';
import { BASE_BUSES, BASE_PRICE, taka, TRIAL_DAYS } from '@/lib/pricing';

const PATH = '/why-routewell';
export const metadata = pageMeta({ title: 'Why Companies Choose Routewell: Business Benefits', description: 'What a company gains from managed transport: less lost time, controlled cost, fewer calls, safer trips and satisfied passengers. Before and after, by team.', path: PATH });

const CHANGE = [
  ['A delay', 'You hear about it at the gate', 'You see it while the bus is on the road'],
  ['Daily plan', 'Lists and chat messages each evening', 'Prepared from one plan'],
  ['Passengers', 'Call and wait', 'See the minutes to their stop'],
  ['Hired vehicles', 'Out of sight until they arrive', 'On the same map as your own'],
  ['Goods', 'A paper slip, signed or lost', 'Counted at both ends, with proof'],
  ['Monthly bill', 'Two lists that do not match', 'Finished trips, ready to check'],
  ['Management report', 'Put together by hand', 'There when you open it'],
];
const TEAMS = [
  { title: 'Owners and directors', text: 'A clear view of what transport costs, and what the company gets for it.' },
  { title: 'Transport managers', text: 'One place to plan, watch and correct the day.' },
  { title: 'HR and admin', text: 'Staff transport that employees value, with fewer complaints.' },
  { title: 'Finance', text: 'Vendor bills, fuel and overtime that can be checked.' },
  { title: 'Passengers', text: 'Less waiting, a seat, and news when something changes.' },
  { title: 'Drivers', text: 'Fewer calls, recorded hours, and help when they need it.' },
];
const PRIVACY = [
  { need: 'Your vehicles', answer: 'Only people your office has approved can see them. Another company sees nothing of yours.' },
  { need: 'Your team', answer: 'Each colleague sees and changes only what their role and branch allow.' },
  { need: 'Your drivers', answer: 'They are seen from Start until the trip ends. Never before or after a trip.' },
  { need: 'Your passengers', answer: 'Others see that a seat is taken, never by whom.' },
  { need: 'Your data', answer: 'We do not sell it, and there are no ads in the apps.' },
];

export default function Why() {
  return (
    <>
      <PageHead h1="Better transport is better business" lead="People who arrive on time, vehicles that are used well and bills that are right. That is what your company gains." trail={[{ name: 'Why Routewell', path: PATH }]} />
      <section className="section wrap">
        <h2>Before and after</h2>
        <div className="table-box"><table className="compare">
          <thead><tr><td /><th scope="col">Without a system</th><th scope="col">With Routewell</th></tr></thead>
          <tbody>{CHANGE.map(([what, was, is]) => <tr key={what}><th scope="row">{what}</th><td data-for="Without a system">{was}</td><td data-for="With Routewell">{is}</td></tr>)}</tbody>
        </table></div>
      </section>
      <Results title="Everyone in the company gains" items={TEAMS} />
      <section className="section wrap split">
        <div className="stay"><h2>An easy decision to make</h2><p>You can see it work before you spend anything. <Link href="/pricing">See pricing</Link></p></div>
        <Answers rows={[
          { need: 'No investment', answer: 'No device to buy, no installation and no setup fee.' },
          { need: 'A price you can plan', answer: `${taka(BASE_PRICE)} a month for up to ${BASE_BUSES} vehicles, with every service included.` },
          { need: 'No long contract', answer: 'You pay month by month.' },
          { need: 'Free to try', answer: `${TRIAL_DAYS} days with your own vehicles and people.` },
          { need: 'Local', answer: 'Bangla screens, and payment by bKash, Nagad or bank transfer.' },
        ]} />
      </section>
      <section className="section white" id="privacy"><div className="wrap split">
        <div className="stay"><h2>Your information stays yours</h2><p>Where your people travel is private. <Link href="/policies/privacy">Read the privacy policy</Link></p></div>
        <Answers rows={PRIVACY} />
      </div></section>
      <section className="section wrap"><h2>Begin with your biggest problem</h2><Directory links={linksOf('solutions').slice(0, 6)} /></section>
      <Closing />
    </>
  );
}
