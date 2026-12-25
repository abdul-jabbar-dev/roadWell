import { Hero } from '@/components/Hero';
import { JsonLd } from '@/components/JsonLd';
import { Closing, DemoButtons, Figures, PLAN_LINE, Screen, StartButton } from '@/components/parts';
import { Sectors } from '@/components/Sectors';
import { TESTED, TESTED_NOTE } from '@/content/figures';
import { SCREENS } from '@/content/screens';
import type { Lang } from '@/lib/country';
import { organization, software, website } from '@/lib/schema';

const T = {
  en: {
    h1: 'Transport management for organizations', lead: 'Plan, track and account for every vehicle, driver and delivery on one platform.', tested: 'Tested performance',
    whole: 'One platform for the whole operation', explore: 'Explore the platform', built: 'Built around your industry',
    roles: [
      { title: 'Transport office', text: 'Live operations, schedules, vendors and cost on a computer or phone.' },
      { title: 'Drivers', text: 'Trips, stops, passengers and goods, in Bangla or English.' },
      { title: 'Passengers', text: 'Arrival time, seat and notices for the routes you approve.' },
    ],
    cost: 'Know what each trip costs', costText: 'Fuel, tolls, repairs and vendor rent are brought together by route, kilometre and passenger, and set against the price you bill.', costLink: 'Fuel and cost control', costNote: 'Trip cost report with demo data',
  },
  bn: {
    h1: 'প্রতিষ্ঠানের জন্য পরিবহন ব্যবস্থাপনা', lead: 'প্রতিটি গাড়ি, ড্রাইভার ও ডেলিভারির পরিকল্পনা, অবস্থান ও হিসাব, এক প্ল্যাটফর্মে।', tested: 'পরীক্ষিত সক্ষমতা',
    whole: 'পুরো কার্যক্রম এক প্ল্যাটফর্মে', explore: 'প্ল্যাটফর্ম দেখুন', built: 'আপনার ইন্ডাস্ট্রির জন্য',
    roles: [
      { title: 'পরিবহন অফিস', text: 'লাইভ কার্যক্রম, সময়সূচি, ভেন্ডর ও খরচ, কম্পিউটারে বা ফোনে।' },
      { title: 'ড্রাইভার', text: 'ট্রিপ, স্টপ, যাত্রী ও পণ্য, পুরোপুরি বাংলায়।' },
      { title: 'যাত্রী', text: 'আপনার অনুমোদিত রুটে পৌঁছানোর সময়, সিট ও নোটিশ।' },
    ],
    cost: 'প্রতিটি ট্রিপের খরচ জানুন', costText: 'তেল, টোল, মেরামত ও ভাড়া মিলিয়ে রুট, কিলোমিটার ও যাত্রীপ্রতি হিসাব, আপনার বিলের পাশাপাশি।', costLink: 'তেল ও খরচ নিয়ন্ত্রণ', costNote: 'ট্রিপের খরচের রিপোর্ট, নমুনা তথ্যসহ',
  },
};

export function Home({ lang }: { lang: Lang }) {
  const t = T[lang], screens = SCREENS[lang];
  return (
    <>
      <Hero bn={lang === 'bn'}>
        <h1>{t.h1}</h1>
        <p className="lead">{t.lead}</p>
        <div className="cta"><StartButton lang={lang} /><DemoButtons lang={lang} /></div>
        <p className="fine">{PLAN_LINE[lang]}</p>
      </Hero>
      <section className="band green"><div className="wrap"><h2 className="sr-only">{t.tested}</h2><Figures items={TESTED[lang]} note={TESTED_NOTE[lang]} /></div></section>
      <section className="section wrap">
        <h2>{t.whole}</h2>
        <div className="show">
          <Screen screen={screens.today} sizes="(min-width: 1360px) 1168px, 94vw" />
          <Screen screen={screens.driver} sizes="280px" />
        </div>
        <ul className="roles">{t.roles.map((r) => <li key={r.title}><h3>{r.title}</h3><p>{r.text}</p></li>)}</ul>
        <p className="more"><a href="/platform">{t.explore}</a></p>
      </section>
      <section className="section white"><div className="wrap"><h2>{t.built}</h2><Sectors lang={lang} /></div></section>
      <section className="section wrap split">
        <div><h2>{t.cost}</h2><p className="intro">{t.costText}</p><p className="more"><a href="/platform#cost">{t.costLink}</a></p></div>
        <Screen screen={screens.cost} text={t.costNote} />
      </section>
      <Closing lang={lang} />
      <JsonLd graph={[organization, website, software]} />
    </>
  );
}
