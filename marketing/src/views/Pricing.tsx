import { JsonLd } from '@/components/JsonLd';
import { Answers, Closing, DemoButtons, Faq, PageHead, PRICE_FACTS, StartButton } from '@/components/parts';
import { PriceCalc } from '@/components/PriceCalc';
import { PRICING_FAQ } from '@/content/faq';
import type { Lang } from '@/lib/country';
import { DAY_RATE, MONTHLY_BUSES, PER_VEHICLE, taka, takaBn, TRIAL_BUSES, TRIAL_DAYS } from '@/lib/pricing';
import { faqPage, organization, software } from '@/lib/schema';

const n = (value: number) => value.toLocaleString('bn-BD');
const T = {
  en: {
    name: 'Pricing', h1: 'One price for each vehicle, all modules included', lead: 'You pay for the vehicles you run, with a full trial before you commit.', plans: 'Free trial and monthly plan',
    trial: 'Free trial', zero: '৳0', days: `for ${TRIAL_DAYS} days`, trialList: [`Up to ${TRIAL_BUSES} vehicles`, 'All apps and every module', 'No payment details'],
    plan: 'Monthly plan', month: 'a vehicle a day', planList: [`${taka(PER_VEHICLE)} a vehicle for a month`, `Up to ${MONTHLY_BUSES} vehicles, any number of branches`, 'All apps and every module', 'Unlimited passengers, drivers and office staff'],
    calc: 'Calculate your monthly cost', terms: 'Terms',
  },
  bn: {
    name: 'মূল্য', h1: 'গাড়িপ্রতি মূল্য, সব মডিউলসহ', lead: 'যে কয়টা গাড়ি চালান শুধু তার টাকা, সিদ্ধান্তের আগে পূর্ণ ট্রায়াল।', plans: 'ফ্রি ট্রায়াল ও মাসিক প্ল্যান',
    trial: 'ফ্রি ট্রায়াল', zero: '৳০', days: `${n(TRIAL_DAYS)} দিনের জন্য`, trialList: [`${n(TRIAL_BUSES)}টি পর্যন্ত গাড়ি`, 'সব অ্যাপ ও সব মডিউল', 'টাকা দেওয়ার কোনো তথ্য লাগে না'],
    plan: 'মাসিক প্ল্যান', month: 'গাড়িপ্রতি দিনে', planList: [`মাসে গাড়িপ্রতি ${takaBn(PER_VEHICLE)}`, `${n(MONTHLY_BUSES)}টি পর্যন্ত গাড়ি, যত খুশি ব্রাঞ্চ`, 'সব অ্যাপ ও সব মডিউল', 'যাত্রী, ড্রাইভার ও অফিসের কর্মী যত দরকার'],
    calc: 'আপনার মাসিক খরচ হিসাব করুন', terms: 'শর্ত',
  },
};

export function Pricing({ lang }: { lang: Lang }) {
  const t = T[lang], money = lang === 'bn' ? takaBn : taka;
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
            <p className="price"><strong>{money(DAY_RATE)}</strong> {t.month}</p>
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
