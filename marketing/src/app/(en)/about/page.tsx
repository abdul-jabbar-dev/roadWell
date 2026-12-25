import Link from 'next/link';
import { Results } from '@/components/Detail';
import { JsonLd } from '@/components/JsonLd';
import { Answers, Closing, PageHead } from '@/components/parts';
import { pageMeta } from '@/lib/meta';
import { organization } from '@/lib/schema';

const PATH = '/about';
export const metadata = pageMeta({ title: 'About Routewell', description: 'Routewell helps organizations in Bangladesh run dependable transport for people and goods, without buying hardware. Our purpose, our promises and our limits.', path: PATH });

export default function About() {
  return (
    <>
      <PageHead h1="We help companies move people and goods well" lead="Routewell is a transport management service for organizations in Bangladesh." trail={[{ name: 'About us', path: PATH }]} />
      <section className="section wrap split">
        <h2>Why we do this</h2>
        <div>
          <p className="intro">Every working day begins with a journey. For many companies that journey is the least organized part of the day: a list on paper, a driver’s phone number and a lot of waiting.</p>
          <p>Large fleets can buy expensive equipment to fix this. Most companies, schools and operators cannot, or do not want to. We think they should have the same control with the phones their drivers already carry.</p>
        </div>
      </section>
      <Results title="What you can expect from us" items={[
        { title: 'Simple prices', text: 'One plan with everything in it. You see the price before you talk to us.' },
        { title: 'Simple tools', text: 'A driver should need two buttons, not a training course.' },
        { title: 'Straight answers', text: 'If another product suits you better, we say so.' },
      ]} />
      <section className="section wrap split">
        <div className="stay"><h2>What we do not do</h2><p>It is better to know this before you choose.</p></div>
        <Answers rows={[
          { need: 'We do not rent vehicles', answer: 'The vehicles and drivers are yours, or your vendor’s.' },
          { need: 'We do not guard parked vehicles', answer: <>Theft protection and engine lock need a wired device. <Link href="/blog/gps-tracker-vs-phone-tracking">Read our comparison</Link></> },
          { need: 'We do not sell your data', answer: 'You pay us for the service. That is the whole business.' },
        ]} />
      </section>
      <Closing title="Let us look at your transport together" />
      <JsonLd graph={[organization]} />
    </>
  );
}
