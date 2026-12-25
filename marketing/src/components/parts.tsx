/** Small pieces that several pages share. All of them are plain HTML from the server. */
import Image from 'next/image';
import type { ReactNode } from 'react';
import type { Qa } from '@/content/faq';
import type { Figure } from '@/content/figures';
import type { Screen as Picture } from '@/content/screens';
import { BASE_BUSES, BASE_PRICE, BRANCHES, EXTRA_BUS, GRACE_DAYS, OFFER, REGULAR, taka, takaBn, TRIAL_DAYS } from '@/lib/pricing';
import type { Lang } from '@/lib/country';
import { breadcrumb } from '@/lib/schema';
import { DEMO_URL, START_LABEL, START_LABEL_BN, START_URL, whatsappUrl } from '@/lib/site';
import { City } from './City';
import { JsonLd } from './JsonLd';

export function Faq({ items, lang = 'en' }: { items: Qa[]; lang?: Lang }) {
  return (
    <section className="section wrap faq" id="faq">
      <h2>{lang === 'bn' ? 'সাধারণ প্রশ্নোত্তর' : 'Frequently asked questions'}</h2>
      <div>
        {items.map(({ q, a }) => (
          <details key={q}><summary>{q}</summary><p>{a}</p></details>
        ))}
      </div>
    </section>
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
        {parents.length > 0 && <nav className="crumbs" aria-label="Breadcrumb">{parents.map((t) => <a key={t.path} href={t.path}>{t.name}</a>)}</nav>}
        <h1>{h1}</h1>
        <p className="lead">{lead}</p>
        {children}
      </div></div>
      <JsonLd graph={[breadcrumb(trail)]} />
    </div>
  );
}

export function StartButton({ lang = 'en' }: { lang?: Lang }) {
  return <a className="button" href={START_URL}>{lang === 'bn' ? START_LABEL_BN : START_LABEL}</a>;
}

/** The ways to talk to us. WhatsApp is there only when a number is set. */
export function DemoButtons({ lang = 'en' }: { lang?: Lang }) {
  const bn = lang === 'bn', chat = whatsappUrl(bn ? 'Routewell-এর একটি ডেমো চাই।' : 'Hello, I would like a demo of Routewell.');
  return <><a className="button line" href={DEMO_URL}>{bn ? 'ডেমোর অনুরোধ' : 'Request a demo'}</a>{chat && <a className="button line" href={chat}>WhatsApp</a>}</>;
}

export function Closing({ lang = 'en' }: { lang?: Lang }) {
  const bn = lang === 'bn';
  return (
    <CloseBand
      title={bn ? 'নিজের গাড়ি দিয়ে যাচাই করুন' : 'See it with your own fleet'}
      text={bn ? `${num(BASE_BUSES)}টি গাড়ি ও ${num(BRANCHES)}টি ব্রাঞ্চ নিয়ে ${num(TRIAL_DAYS)} দিন ফ্রি। টাকা দেওয়ার কোনো তথ্য লাগে না।` : `${TRIAL_DAYS} days free with ${BASE_BUSES} vehicles and ${BRANCHES} branches. No payment details needed.`}
    ><StartButton lang={lang} /><DemoButtons lang={lang} /></CloseBand>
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

/** A picture of the app: a wide one in a window, a tall one in a phone. */
export function Screen({ screen, text, sizes }: { screen: Picture; text?: string; sizes?: string }) {
  const tall = screen.src.height > screen.src.width;
  return (
    <figure className={tall ? 'phone' : 'window'}>
      <Image src={screen.src} alt={screen.alt} sizes={sizes ?? (tall ? '300px' : '(min-width: 1100px) 740px, 94vw')} />
      {text && <figcaption>{text}</figcaption>}
    </figure>
  );
}

export function Figures({ items, note }: { items: Figure[]; note?: string }) {
  return (
    <div className="figures">
      <dl>{items.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>
      {note && <p>{note}</p>}
    </div>
  );
}

/** What a part of the system does, beside its picture. */
export function ModuleRow({ m, screen }: { m: { id: string; name: string; title: string; text: string; items: { title: string; text: string }[] }; screen: Picture }) {
  const tall = screen.src.height > screen.src.width;
  return (
    <section className={`module ${tall ? 'tall' : ''}`} id={m.id}>
      <div className="wrap">
        <div><p className="name">{m.name}</p><h2>{m.title}</h2><p className="intro">{m.text}</p></div>
        <Screen screen={screen} />
        <ul>{m.items.map((i) => <li key={i.title}><h3>{i.title}</h3><p>{i.text}</p></li>)}</ul>
      </div>
    </section>
  );
}

const num = (value: number) => value.toLocaleString('bn-BD');

/** One sentence about the launch offer, or nothing when there is none. */
export const OFFER_LINE = {
  en: OFFER && `Launch offer for early customers${OFFER.until ? `, ${OFFER.until.en}` : ''}. The regular price is ${taka(REGULAR.base)} a month and ${taka(REGULAR.extraBus)} for each extra vehicle.`,
  bn: OFFER && `শুরুর গ্রাহকদের লঞ্চিং অফার${OFFER.until ? `, ${OFFER.until.bn}` : ''}। নিয়মিত মূল্য মাসে ${takaBn(REGULAR.base)}, আর বাড়তি প্রতি গাড়ি ${takaBn(REGULAR.extraBus)}।`,
};

export const PRICE_FACTS = {
  en: [
    { need: 'More branches', answer: `The plan covers ${BRANCHES}. For more, we agree on a price with you first.` },
    { need: 'Payment', answer: 'bKash, Nagad or bank transfer, month by month. There is no setup fee.' },
    { need: 'Late payment', answer: `Everything works for ${GRACE_DAYS} more days. Then the service pauses, and your data is kept.` },
    ...(OFFER ? [{ need: 'End of the offer', answer: 'We tell you 30 days before the offer ends for you.' }] : []),
  ],
  bn: [
    { need: 'বেশি ব্রাঞ্চ', answer: `প্ল্যানে ${num(BRANCHES)}টি ব্রাঞ্চ আছে। বেশি লাগলে আগে আপনার সাথে মূল্য ঠিক করা হয়।` },
    { need: 'পেমেন্ট', answer: 'বিকাশ, নগদ বা ব্যাংকে, মাসে মাসে। কোনো সেটআপ ফি নেই।' },
    { need: 'দেরিতে পেমেন্ট', answer: `আরও ${num(GRACE_DAYS)} দিন সব চলে। তারপর সেবা থামে, আপনার তথ্য থাকে।` },
    ...(OFFER ? [{ need: 'অফারের শেষ', answer: 'আপনার অফার শেষ হওয়ার ৩০ দিন আগে জানানো হয়।' }] : []),
  ],
};

export const PLAN_LINE = {
  en: `${TRIAL_DAYS} days free with ${BASE_BUSES} vehicles, then ${taka(BASE_PRICE)} a month${OFFER ? ' in the launch offer' : ''}`,
  bn: `${num(BASE_BUSES)}টি গাড়ি নিয়ে ${num(TRIAL_DAYS)} দিন ফ্রি, তারপর ${OFFER ? 'লঞ্চিং অফারে ' : ''}মাসে ${takaBn(BASE_PRICE)}`,
};
