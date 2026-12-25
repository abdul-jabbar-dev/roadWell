/** Small pieces that several pages share. All of them are plain HTML from the server. */
import type { ReactNode } from 'react';
import type { Qa } from '@/content/faq';
import type { Figure } from '@/content/figures';
import type { Screen as Picture } from '@/content/screens';
import { DAILY_BUSES, DAY_RATE, GRACE_DAYS, LONG_RATE, MONTHLY_BUSES, SHORT_RATE, taka, takaBn, TRIAL_BUSES, TRIAL_DAYS } from '@/lib/pricing';
import type { Lang } from '@/lib/country';
import { breadcrumb } from '@/lib/schema';
import { DEMO_URL, START_LABEL, START_LABEL_BN, START_URL, whatsappUrl } from '@/lib/site';
import { City } from './City';
import { JsonLd } from './JsonLd';
import { Screen } from './Screen';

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

/** Two columns: what you need, and what Bahonix does about it. */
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
  const bn = lang === 'bn', chat = whatsappUrl(bn ? 'Bahonix-এর একটি ডেমো চাই।' : 'Hello, I would like a demo of Bahonix.');
  return <><a className="button line" href={DEMO_URL}>{bn ? 'ডেমোর অনুরোধ' : 'Request a demo'}</a>{chat && <a className="button line" href={chat}>WhatsApp</a>}</>;
}

export function Closing({ lang = 'en' }: { lang?: Lang }) {
  const bn = lang === 'bn';
  return (
    <CloseBand
      title={bn ? 'নিজের গাড়ি দিয়ে যাচাই করুন' : 'See it with your own fleet'}
      text={bn ? `${num(TRIAL_BUSES)}টি গাড়ি নিয়ে ${num(TRIAL_DAYS)} দিন ফ্রি। টাকা দেওয়ার কোনো তথ্য লাগে না।` : `${TRIAL_DAYS} days free with ${TRIAL_BUSES} vehicles. No payment details needed.`}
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

export const PRICE_FACTS = {
  en: [
    { need: 'A few days only', answer: `Up to ${DAILY_BUSES} vehicles: ${taka(SHORT_RATE)} a vehicle a day for up to a week, ${taka(LONG_RATE)} for 8 to 29 days.` },
    { need: `More than ${MONTHLY_BUSES} vehicles`, answer: 'We agree on a price with you. Contact us.' },
    { need: 'Payment', answer: 'bKash: send the money, then the transaction number and a screenshot from the Admin app. No setup fee.' },
    { need: 'Late payment', answer: `After the trial or a month, everything works for ${GRACE_DAYS} more days. Then the service pauses, and your data is kept.` },
  ],
  bn: [
    { need: 'শুধু কয়েক দিন', answer: `${num(DAILY_BUSES)}টি পর্যন্ত গাড়ি: এক সপ্তাহ পর্যন্ত গাড়িপ্রতি দিনে ${takaBn(SHORT_RATE)}, ৮ থেকে ২৯ দিনে ${takaBn(LONG_RATE)}।` },
    { need: `${num(MONTHLY_BUSES)}টির বেশি গাড়ি`, answer: 'আপনার সাথে মূল্য ঠিক করা হয়। যোগাযোগ করুন।' },
    { need: 'পেমেন্ট', answer: 'বিকাশে টাকা পাঠিয়ে অ্যাডমিন অ্যাপ থেকে ট্রানজেকশন নম্বর ও স্ক্রিনশট দিন। কোনো সেটআপ ফি নেই।' },
    { need: 'দেরিতে পেমেন্ট', answer: `ট্রায়াল বা মাস শেষ হলে আরও ${num(GRACE_DAYS)} দিন সব চলে। তারপর সেবা থামে, আপনার তথ্য থাকে।` },
  ],
};

export const PLAN_LINE = {
  en: `${TRIAL_DAYS} days free, then ${taka(DAY_RATE)} a vehicle a day in the monthly plan`,
  bn: `${num(TRIAL_DAYS)} দিন ফ্রি, তারপর মাসিক প্ল্যানে গাড়িপ্রতি দিনে ${takaBn(DAY_RATE)}`,
};
