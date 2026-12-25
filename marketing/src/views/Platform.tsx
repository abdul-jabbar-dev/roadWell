import { JsonLd } from '@/components/JsonLd';
import { Closing, Faq, ModuleRow, PageHead } from '@/components/parts';
import { USING_FAQ } from '@/content/faq';
import { MODULES } from '@/content/platform';
import { SCREENS } from '@/content/screens';
import type { Lang } from '@/lib/country';
import { faqPage, software } from '@/lib/schema';

const T = {
  en: {
    name: 'Platform', h1: 'The Routewell platform', lead: 'Seven modules on one set of data. All of them are part of the plan, and you switch on what you need.', here: 'On this page', how: 'Implementation in three steps',
    steps: [
      { title: 'Set up', text: 'Enter your routes, vehicles and drivers, and approve your team.' },
      { title: 'Pilot', text: 'Run one route or one branch during the free trial, beside your present routine.' },
      { title: 'Roll out', text: 'Add branches, vendors and passengers when the pilot meets your standard.' },
    ],
  },
  bn: {
    name: 'প্ল্যাটফর্ম', h1: 'Routewell প্ল্যাটফর্ম', lead: 'একই তথ্যের ওপর সাতটি মডিউল। সবগুলোই প্ল্যানের মধ্যে, যেটি দরকার সেটি চালু করুন।', here: 'এই পাতায়', how: 'তিন ধাপে বাস্তবায়ন',
    steps: [
      { title: 'প্রস্তুতি', text: 'রুট, গাড়ি ও ড্রাইভারের তথ্য দিন, আর আপনার দলকে অনুমতি দিন।' },
      { title: 'পাইলট', text: 'ফ্রি ট্রায়ালে একটি রুট বা একটি ব্রাঞ্চ চালান, বর্তমান নিয়মের পাশাপাশি।' },
      { title: 'বিস্তার', text: 'পাইলট আপনার মান পূরণ করলে ব্রাঞ্চ, ভেন্ডর ও যাত্রী যোগ করুন।' },
    ],
  },
};

export function Platform({ lang }: { lang: Lang }) {
  const t = T[lang];
  return (
    <>
      <PageHead h1={t.h1} lead={t.lead} trail={[{ name: t.name, path: '/platform' }]}>
        <nav className="jump" aria-label={t.here}>{MODULES[lang].map((m) => <a key={m.id} href={`#${m.id}`}>{m.name}</a>)}</nav>
      </PageHead>
      {MODULES[lang].map((m) => <ModuleRow key={m.id} m={m} screen={SCREENS[lang][m.screen]} />)}
      <section className="section green"><div className="wrap">
        <h2>{t.how}</h2>
        <ol className="steps">{t.steps.map((x) => <li key={x.title}><h3>{x.title}</h3><p>{x.text}</p></li>)}</ol>
      </div></section>
      <Faq items={USING_FAQ[lang]} lang={lang} />
      <Closing lang={lang} />
      <JsonLd graph={[software, faqPage(USING_FAQ[lang])]} />
    </>
  );
}
