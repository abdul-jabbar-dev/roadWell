import { Explorer } from '@/components/Explorer';
import { FleetDemo } from '@/components/FleetDemo';
import { Hero } from '@/components/Hero';
import { JsonLd } from '@/components/JsonLd';
import { Closing, DemoButtons, Figures, PLAN_LINE, StartButton } from '@/components/parts';
import { Sectors } from '@/components/Sectors';
import { TESTED, TESTED_NOTE } from '@/content/figures';
import type { Lang } from '@/lib/country';
import { organization, software, website } from '@/lib/schema';

const T = {
  en: {
    h1: 'Transport management for organizations', lead: 'Plan, track and account for every vehicle, driver and delivery on one platform.', tested: 'Tested performance',
    whole: 'One platform for the whole operation', modules: 'Modules', more: 'Details', built: 'Built around your industry',
    run: 'Manage a morning shift', runText: 'You are the dispatcher. Four buses must reach the office before the 8:00 shift, and two of them will need your decision. No account is needed.',
  },
  bn: {
    h1: 'প্রতিষ্ঠানের জন্য পরিবহন ব্যবস্থাপনা', lead: 'প্রতিটি গাড়ি, ড্রাইভার ও ডেলিভারির পরিকল্পনা, অবস্থান ও হিসাব, এক প্ল্যাটফর্মে।', tested: 'পরীক্ষিত সক্ষমতা',
    whole: 'পুরো কার্যক্রম এক প্ল্যাটফর্মে', modules: 'মডিউল', more: 'বিস্তারিত', built: 'আপনার ইন্ডাস্ট্রির জন্য',
    run: 'একটি সকালের শিফট পরিচালনা করুন', runText: 'এখানে আপনিই পরিবহন অফিস। সকাল ৮টার শিফটের আগে চারটি বাস পৌঁছাতে হবে, এর মধ্যে দুটিতে আপনার সিদ্ধান্ত লাগবে। কোনো অ্যাকাউন্ট লাগে না।',
  },
};

export function Home({ lang }: { lang: Lang }) {
  const t = T[lang];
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
        <Explorer lang={lang} label={t.modules} more={t.more} />
      </section>
      <section className="section white" id="try"><div className="wrap">
        <h2>{t.run}</h2><p className="intro">{t.runText}</p>
        <FleetDemo bn={lang === 'bn'} />
      </div></section>
      <section className="section"><div className="wrap"><h2>{t.built}</h2><Sectors lang={lang} /></div></section>
      <Closing lang={lang} />
      <JsonLd graph={[organization, website, software]} />
    </>
  );
}
