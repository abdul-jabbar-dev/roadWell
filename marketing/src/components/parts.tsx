/** Small pieces that several pages share. All of them are plain HTML from the server. */
import Image, { type StaticImageData } from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Qa } from '@/content/faq';
import { BASE_BUSES, BASE_PRICE, BRANCHES, EXTRA_BUS, GRACE_DAYS, OFFER, REGULAR, taka, TRIAL_DAYS } from '@/lib/pricing';
import { breadcrumb } from '@/lib/schema';
import { DEMO_URL, START_LABEL, START_URL, whatsappUrl } from '@/lib/site';
import adminWide from '@/images/admin-rail-desktop.webp';
import adminToday from '@/images/admin-today-phone.webp';
import driverLive from '@/images/driverphone-live-phone.webp';
import { City } from './City';
import { JsonLd } from './JsonLd';

export function Faq({ items, title = 'Questions people ask first', id = 'faq' }: { items: Qa[]; title?: string; id?: string }) {
  return (
    <section className="section wrap faq" id={id}>
      <h2>{title}</h2>
      <div>
        {items.map(({ q, a }) => (
          <details key={q}><summary>{q}</summary><p>{a}</p></details>
        ))}
      </div>
    </section>
  );
}

/** Stops on a road. Only for things that happen one after the other. */
export function Road({ stops }: { stops: { title: string; when?: string; text?: ReactNode }[] }) {
  return (
    <ol className="road">
      {stops.map((s) => (
        <li key={s.title}>
          {s.when && <span className="when">{s.when}</span>}
          <strong>{s.title}</strong>
          {s.text && <p>{s.text}</p>}
        </li>
      ))}
    </ol>
  );
}

/** Two columns: what you need, and what Routewell does about it. */
export function Answers({ rows }: { rows: { need: string; answer: ReactNode }[] }) {
  return (
    <dl className="answers">
      {rows.map((r) => <div key={r.need}><dt>{r.need}</dt><dd>{r.answer}</dd></div>)}
    </dl>
  );
}

export function PageHead({ h1, lead, trail, children }: { h1: string; lead: string; trail: { name: string; path: string }[]; children?: ReactNode }) {
  const parents = trail.slice(0, -1);
  return (
    <div className="page-head">
      <City view={`at-head at-${trail[0]!.path.split('/')[1]}`} first />
      <div className="wrap"><div className="panel">
        {parents.length > 0 && <nav className="crumbs" aria-label="Breadcrumb">{parents.map((t) => <Link key={t.path} href={t.path}>{t.name}</Link>)}</nav>}
        <h1>{h1}</h1>
        <p className="lead">{lead}</p>
        {children}
      </div></div>
      <JsonLd graph={[breadcrumb(trail)]} />
    </div>
  );
}

export function StartButton() {
  return <a className="button" href={START_URL}>{START_LABEL}</a>;
}

/** The ways to talk to us. WhatsApp is there only when a number is set. */
export function DemoButtons() {
  const chat = whatsappUrl('Hello, I want to track our buses with Routewell.');
  return <><a className="button line" href={DEMO_URL}>Book a demo</a>{chat && <a className="button line" href={chat}>WhatsApp</a>}</>;
}

export function Closing({ title = 'Put your first bus on the map' }: { title?: string }) {
  return (
    <CloseBand title={title} text={`${TRIAL_DAYS} days free with ${BASE_BUSES} buses and ${BRANCHES} branches. No payment details needed.`}><StartButton /><DemoButtons /></CloseBand>
  );
}

/** The end of a page: the same city at night. It runs into the footer. */
export function CloseBand({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <section className="closing">
      <City view="at-close" dark />
      <div className="wrap"><h2>{title}</h2><p>{text}</p><div className="cta">{children}</div></div>
    </section>
  );
}

type Shot = { name: string; text: string; alt: string; href?: string };
const Figure = ({ shot, src, className, sizes }: { shot: Shot; src: StaticImageData; className: string; sizes: string }) => (
  <figure className={className}>
    <div className="screen"><Image src={src} alt={shot.alt} sizes={sizes} /></div>
    <figcaption className="panel"><strong>{shot.href ? <Link href={shot.href}>{shot.name}</Link> : shot.name}</strong>{shot.text}</figcaption>
  </figure>
);

/** Real screens of the driver, the office and the manager, one over the other. */
export function Stage({ office, driver, manager }: Record<'office' | 'driver' | 'manager', Shot>) {
  return (
    <div className="stage">
      <Figure shot={office} src={adminWide} className="desk-shot" sizes="(min-width: 1360px) 1130px, 86vw" />
      <Figure shot={driver} src={driverLive} className="phone-shot one" sizes="270px" />
      <Figure shot={manager} src={adminToday} className="phone-shot two" sizes="250px" />
    </div>
  );
}

/** The price over the city at night. */
export const PriceBand = ({ children }: { children: ReactNode }) => (
  <section className="price-band" id="price">
    <City view="at-price" dark />
    <div className="wrap"><div className="panel">{children}</div></div>
  </section>
);

/** One sentence about the launch offer, or nothing when there is none. */
export const OFFER_LINE = OFFER && `Launch offer for early customers${OFFER.until ? `, ${OFFER.until.en}` : ''}. The regular price is ${taka(REGULAR.base)} a month and ${taka(REGULAR.extraBus)} for each extra bus.`;

export const PRICE_FACTS = [
  ...(OFFER_LINE ? [{ need: 'Launch offer', answer: `${OFFER_LINE} Before the offer ends for you, we tell you 30 days ahead.` }] : []),
  { need: 'In the plan', answer: `${BASE_BUSES} buses, ${BRANCHES} branches, the Rider, Driver and Admin apps, the web app, and every feature.` },
  { need: 'More buses', answer: `${taka(EXTRA_BUS)} a month for each bus above ${BASE_BUSES}.` },
  { need: 'More branches', answer: `The plan covers ${BRANCHES}. If you have more, tell us how many and we will agree on a price first.` },
  { need: 'Not counted', answer: 'Riders, drivers and office staff. Add as many as you need.' },
  { need: 'How to pay', answer: 'bKash, Nagad or bank transfer, month by month. There is no setup fee.' },
  { need: 'If you pay late', answer: `Everything works for ${GRACE_DAYS} more days, and the admin sees a reminder. Then the service pauses. Your data is not deleted, and it goes on from the day you pay.` },
];

export const PLAN_LINE = `${TRIAL_DAYS} days free with ${BASE_BUSES} buses, then ${taka(BASE_PRICE)} a month${OFFER ? ' in the launch offer' : ''}`;
