import Link from 'next/link';
import { JsonLd } from '@/components/JsonLd';
import { Answers, Closing, DemoButtons, Faq, OFFER_LINE, PageHead, PRICE_FACTS, StartButton } from '@/components/parts';
import { PriceCalc } from '@/components/PriceCalc';
import { PRICING_FAQ } from '@/content/faq';
import { pageMeta } from '@/lib/meta';
import { BASE_BUSES, BASE_PRICE, BRANCHES, EXTRA_BUS, OFFER, REGULAR, taka, TRIAL_DAYS } from '@/lib/pricing';
import { faqPage, organization, software } from '@/lib/schema';

const PATH = '/pricing';
export const metadata = pageMeta({
  title: 'Bus Tracking Software Price in Bangladesh',
  description: `Free for ${TRIAL_DAYS} days with ${BASE_BUSES} buses and ${BRANCHES} branches. Then ${taka(BASE_PRICE)} a month${OFFER ? ' (launch offer)' : ''}, and ${taka(EXTRA_BUS)} for each extra bus. No GPS device and no setup fee.`,
  path: PATH,
});

export default function Pricing() {
  return (
    <>
      <PageHead h1="One plan, with every feature in it" lead="Try it free for a month. After that you pay one fixed price each month, and a little more only when you add buses." trail={[{ name: 'Pricing', path: PATH }]} />
      <section className="section wrap">
        <h2 className="sr-only">Free trial and monthly plan</h2>
        <div className="plans">
          <article>
            <h3>Free trial</h3>
            <p className="price"><strong>৳0</strong> for {TRIAL_DAYS} days</p>
            <ul className="plain">
              <li>{BASE_BUSES} buses</li>
              <li>{BRANCHES} branches</li>
              <li>All three apps and every feature</li>
              <li>No payment details</li>
            </ul>
            <StartButton />
          </article>
          <article className="paid">
            <h3>Monthly plan</h3>
            <p className="price"><strong>{taka(BASE_PRICE)}</strong> {OFFER && <><span className="sr-only">instead of </span><s>{taka(REGULAR.base)}</s> </>}a month</p>
            {OFFER_LINE && <p className="offer">{OFFER_LINE}</p>}
            <ul className="plain">
              <li>{BASE_BUSES} buses included</li>
              <li>{taka(EXTRA_BUS)} a month for each extra bus</li>
              <li>{BRANCHES} branches</li>
              <li>All three apps and every feature</li>
              <li>Unlimited riders, drivers and office staff</li>
            </ul>
            <div className="cta"><DemoButtons /></div>
          </article>
        </div>
      </section>
      <section className="section white">
        <div className="wrap split even">
          <div><h2>Work out your month</h2><p>Move the slider to the number of buses you run.</p><PriceCalc /></div>
          <Answers rows={PRICE_FACTS} />
        </div>
      </section>
      <section className="section wrap narrow">
        <h2>What you do not pay for</h2>
        <p>With wired GPS trackers you buy a device for each vehicle, pay for installation and keep a SIM card in it. With Routewell the driver’s phone does that work. The driver needs an Android phone and mobile data.</p>
        <p><Link href="/blog/gps-tracker-vs-phone-tracking">Compare a GPS tracker with phone tracking</Link></p>
      </section>
      <Faq items={PRICING_FAQ} title="Questions about paying" />
      <Closing />
      <JsonLd graph={[organization, software, faqPage(PRICING_FAQ)]} />
    </>
  );
}
