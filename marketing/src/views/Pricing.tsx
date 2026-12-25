import { JsonLd } from '@/components/JsonLd';
import { Answers, Closing, DemoButtons, Faq, OFFER_LINE, PageHead, PRICE_FACTS, StartButton } from '@/components/parts';
import { PriceCalc } from '@/components/PriceCalc';
import { PRICING_FAQ } from '@/content/faq';
import type { Lang } from '@/lib/country';
import { BASE_BUSES, BASE_PRICE, BRANCHES, EXTRA_BUS, OFFER, REGULAR, taka, takaBn, TRIAL_DAYS } from '@/lib/pricing';
import { faqPage, organization, software } from '@/lib/schema';

const n = (value: number) => value.toLocaleString('bn-BD');
const T = {
  en: {
    name: 'Pricing', h1: 'One plan, all modules included', lead: 'A fixed monthly price for your fleet, with a full trial before you commit.', plans: 'Free trial and monthly plan',
    trial: 'Free trial', zero: '৳0', days: `for ${TRIAL_DAYS} days`, trialList: [`${BASE_BUSES} vehicles, ${BRANCHES} branches`, 'All apps and every module', 'No payment details'],
    plan: 'Monthly plan', instead: 'instead of ', month: 'a month', planList: [`${BASE_BUSES} vehicles and ${BRANCHES} branches included`, `${taka(EXTRA_BUS)} a month for each extra vehicle`, 'All apps and every module', 'Unlimited passengers, drivers and office staff'],
    calc: 'Calculate your monthly cost', terms: 'Terms',
  },
  bn: {
    name: 'মূল্য', h1: 'এক প্ল্যান, সব মডিউলসহ', lead: 'আপনার গাড়ির সংখ্যা অনুযায়ী নির্দিষ্ট মাসিক মূল্য, সিদ্ধান্তের আগে পূর্ণ ট্রায়াল।', plans: 'ফ্রি ট্রায়াল ও মাসিক প্ল্যান',
    trial: 'ফ্রি ট্রায়াল', zero: '৳০', days: `${n(TRIAL_DAYS)} দিনের জন্য`, trialList: [`${n(BASE_BUSES)}টি গাড়ি, ${n(BRANCHES)}টি ব্রাঞ্চ`, 'সব অ্যাপ ও সব মডিউল', 'টাকা দেওয়ার কোনো তথ্য লাগে না'],
    plan: 'মাসিক প্ল্যান', instead: 'নিয়মিত মূল্য ', month: 'প্রতি মাসে', planList: [`${n(BASE_BUSES)}টি গাড়ি ও ${n(BRANCHES)}টি ব্রাঞ্চ`, `বাড়তি প্রতি গাড়ি মাসে ${takaBn(EXTRA_BUS)}`, 'সব অ্যাপ ও সব মডিউল', 'যাত্রী, ড্রাইভার ও অফিসের কর্মী যত দরকার'],
    calc: 'আপনার মাসিক খরচ হিসাব করুন', terms: 'শর্ত',
  },
};

export function Pricing({ lang }: { lang: Lang }) {
  const t = T[lang], money = lang === 'bn' ? takaBn : taka, offer = OFFER_LINE[lang];
  return (
    <>
      <PageHead h1={t.h1} lead={t.lead} trail={[{ name: t.name, path: '/pricing' }]} />
      <section className="section wrap">
        <h2 className="sr-only">{t.plans}</h2>
        <div className="plans">
          <article>
            <h3>{t.trial}</h3>
            <p className="price"><strong>{t.zero}</strong> {t.days}</p>
            <ul className="plain">{t.trialList.map((x) => <li key={x}>{x}</li>)}</ul>
            <StartButton lang={lang} />
          </article>
          <article className="paid">
            <h3>{t.plan}</h3>
            <p className="price"><strong>{money(BASE_PRICE)}</strong> {OFFER && <><span className="sr-only">{t.instead}</span><s>{money(REGULAR.base)}</s> </>}{t.month}</p>
            {offer && <p className="offer">{offer}</p>}
            <ul className="plain">{t.planList.map((x) => <li key={x}>{x}</li>)}</ul>
            <div className="cta"><DemoButtons lang={lang} /></div>
          </article>
        </div>
      </section>
      <section className="section white"><div className="wrap split even">
        <div><h2>{t.calc}</h2><PriceCalc bn={lang === 'bn'} /></div>
        <div><h2 className="sr-only">{t.terms}</h2><Answers rows={PRICE_FACTS[lang]} /></div>
      </div></section>
      <Faq items={PRICING_FAQ[lang]} lang={lang} />
      <Closing lang={lang} />
      <JsonLd graph={[organization, software, faqPage(PRICING_FAQ[lang])]} />
    </>
  );
}
