import { Points } from '@/components/Detail';
import { Hero } from '@/components/Hero';
import { type Incident, Incidents } from '@/components/Incidents';
import { JsonLd } from '@/components/JsonLd';
import { CloseBand, Faq, PriceBand, Stage } from '@/components/parts';
import { PriceCalc } from '@/components/PriceCalc';
import type { Qa } from '@/content/faq';
import { pageMeta } from '@/lib/meta';
import { BASE_BUSES, BASE_PRICE, BRANCHES, EXTRA_BUS, GRACE_DAYS, OFFER, REGULAR, takaBn, TRIAL_DAYS } from '@/lib/pricing';
import { faqPage, organization, software, website } from '@/lib/schema';
import { DEMO_URL, START_LABEL_BN, START_URL, whatsappUrl } from '@/lib/site';

const n = (value: number) => value.toLocaleString('bn-BD');

export const metadata = pageMeta({
  title: 'প্রতিষ্ঠানের পরিবহন ব্যবস্থাপনা ও বাস ট্র্যাকিং | Routewell',
  description: `স্টাফ বাস, স্কুল বাস, বিশ্ববিদ্যালয়ের বাস ও শাটলের লাইভ ট্র্যাকিং। ড্রাইভারের ফোনই জিপিএস। যাত্রী, ড্রাইভার ও অ্যাডমিন অ্যাপ। ${n(BASE_BUSES)}টি বাস নিয়ে ${n(TRIAL_DAYS)} দিন ফ্রি।`,
  path: '/bn',
  bangla: true,
  home: true,
});

const SERVICES = [
  { title: 'লাইভ ফ্লিট ট্র্যাকিং', text: 'সব গাড়ি এক ম্যাপে, সাথে ড্রাইভার, পরের স্টপ আর দেরির খবর।' },
  { title: 'স্টাফ ও যাত্রী পরিবহন', text: 'যাত্রী জানেন কখন বের হতে হবে, আর আগেই সিট নিতে পারেন।' },
  { title: 'ট্রিপের পরিকল্পনা', text: 'রুট, শিফট আর ছুটি একবার ঠিক করুন। প্রতিদিনের ট্রিপ তৈরি থাকে।' },
  { title: 'ড্রাইভার ও নিরাপত্তা', text: 'ডিউটির সময়, ওভারটাইম, লাইসেন্সের মেয়াদ, গতিসীমা আর SOS।' },
  { title: 'পার্সেল ও মালামাল', text: 'তোলার সময় আর বুঝিয়ে দেওয়ার সময় গোনা হয়। ছবি ও স্বাক্ষর থাকে।' },
  { title: 'ভাড়ার গাড়ি ও ভেন্ডর', text: 'ভাড়ার গাড়িও ম্যাপে দেখুন। যে ট্রিপ হয়েছে, শুধু তার বিল মেলান।' },
  { title: 'রিপোর্ট ও খরচ', text: 'কোন রুট দেরি করে, কোন গাড়িতে তেল বেশি যায়, ট্রিপপ্রতি খরচ কত।' },
];
const INDUSTRIES = [
  { title: 'কর্পোরেট অফিস', text: 'কয়েকটি শাখার স্টাফ পরিবহন এক জায়গা থেকে।' },
  { title: 'কারখানা ও গার্মেন্টস', text: 'শিফট শুরুর আগেই জানুন কোন বাস দেরি করবে।' },
  { title: 'স্কুল ও একাডেমি', text: 'অভিভাবক নিজেই বাস দেখেন। কে দেখবেন, তা ঠিক করে স্কুল।' },
  { title: 'বিশ্ববিদ্যালয়', text: 'অনেক রুট, অনেক শিক্ষার্থী, একটাই সময়সূচি।' },
  { title: 'পরিবহন ব্যবসা ও শাটল', text: 'ক্লায়েন্টকে এমন সেবা দিন, যা তাঁরা নিজেরা দেখতে পান।' },
  { title: 'লজিস্টিকস ও ডিস্ট্রিবিউশন', text: 'গুদাম থেকে গ্রাহক পর্যন্ত গাড়ি আর মালের খবর।' },
];
const GAINS = [
  { title: 'সময় বাঁচে', text: 'কর্মীরা সময়মতো পৌঁছান, অফিসে ফোনও কম আসে।' },
  { title: 'খরচ হাতে থাকে', text: 'তেল, টোল, মেরামত আর ভাড়ার বিল ট্রিপের সাথে মেলানো যায়।' },
  { title: 'আগে কোনো বিনিয়োগ নেই', text: 'যন্ত্র কিনতে হয় না। মাসে মাসে টাকা দিন, বিকাশ, নগদ বা ব্যাংকে।' },
];
const INCIDENTS: Incident[] = [
  { title: 'বাস দেরি করছে', text: 'বাসের গতি অনুযায়ী পৌঁছানোর সময় বদলায়। বাস রাস্তায় থাকতেই অফিসের পর্দায় দেরির ট্রিপের রং বদলে যায়।', tag: '৯ মিনিট দেরি', tone: 'bad', what: '৩ নম্বর বাস, মিরপুর থেকে সাভার', note: 'পৌঁছাবে ৮:০৬-এ। শিফট শুরু ৮:০০টায়।', at: 0.44 },
  { title: '“বাস কোথায়?” জানতে ফোন আসে', text: 'যাত্রী ম্যাপে বাস দেখেন, আর নিজের স্টপে আসতে কত মিনিট বাকি তা জানেন।', tag: '৫ মিনিট বাকি', tone: 'ok', what: 'গাবতলীর যাত্রী যা দেখেন', note: 'ড্রাইভারকে ফোন করতে হয় না।', at: 0.4 },
  { title: 'রাস্তায় ইন্টারনেট চলে যায়', text: 'ট্রিপের হিসাব হারায় না। নেটওয়ার্ক ফিরলে পুরো পথটাই অফিসে চলে আসে।', tag: 'সংযোগ নেই', tone: 'wait', what: '৩ নম্বর বাস, শেষ দেখা ৭:২১-এ', note: 'ট্রিপের হিসাব চলছে।', at: 0.33 },
  { title: 'যাত্রীসহ বাস নষ্ট হয়', text: 'চলতি ট্রিপেই অন্য বাস বা ড্রাইভার দিন। যাত্রীদের সিট ঠিক থাকে।', tag: 'বাস বদলাচ্ছে', tone: 'wait', what: 'ট্রিপটি নিচ্ছে ৯ নম্বর বাস', note: 'যাত্রীরা নতুন বাসটি দেখেন।', at: 0.6 },
  { title: 'ড্রাইভারের বিপদ হয়', text: 'SOS দুইবার চাপলে অফিসের পর্দায় খবর আসে। কেউ না দেখা পর্যন্ত সেটা থাকে।', tag: 'SOS', tone: 'bad', what: '৩ নম্বর বাস, গাবতলীর কাছে', note: 'কোন বাস আর কোথায়, দুটোই দেখা যায়।', at: 0.52 },
  { title: 'এক দিনের জন্য গাড়ি ভাড়া করেন', text: 'ড্রাইভারকে WhatsApp-এ একটি লিংক পাঠান। অ্যাপ বা অ্যাকাউন্ট লাগে না।', tag: 'ম্যাপে আছে', tone: 'ok', what: 'ভাড়ার বাস, একটি ট্রিপ', note: 'লিংকটি শুধু এই ট্রিপের জন্য।', at: 0.74 },
];
const FAQ: Qa[] = [
  { q: 'প্রতিটি বাসে কি জিপিএস ট্র্যাকার কিনতে হবে?', a: 'না। ট্রিপের সময় ড্রাইভারের অ্যান্ড্রয়েড ফোন থেকেই অবস্থান যায়। ড্রাইভারের একটি স্মার্টফোন আর মোবাইল ডেটা থাকলেই চলে।' },
  { q: 'ইন্টারনেট না থাকলে কী হয়?', a: 'ট্রিপের হিসাব চলতে থাকে। নেটওয়ার্ক ফিরলে অফিস পুরো পথটাই দেখতে পায়।' },
  { q: 'বাইরের কেউ কি আমাদের বাস দেখতে পাবে?', a: 'না। শুধু কোড জানলেই হয় না, অফিসকে প্রত্যেককে অনুমতি দিতে হয়। এক প্রতিষ্ঠান অন্য প্রতিষ্ঠানের কিছুই দেখে না।' },
  { q: 'আইফোনে চলে?', a: 'তিনটি অ্যাপ অ্যান্ড্রয়েডের জন্য। আইফোন বা কম্পিউটারে ব্রাউজার থেকে একই জিনিস দেখা যায়।' },
  { q: 'যাত্রীর জন্য কি আলাদা টাকা লাগে?', a: 'না। দাম শুধু বাসের সংখ্যার ওপর। যাত্রী, ড্রাইভার আর অফিসের লোক যত খুশি যোগ করুন।' },
  { q: 'ফ্রি ট্রায়ালের পর কী হবে?', a: `মাসে ${takaBn(BASE_PRICE)} দিয়ে চালিয়ে যান, বিকাশ, নগদ বা ব্যাংকে। সময় পার হলেও আরও ${n(GRACE_DAYS)} দিন সব চলে। তারপর সেবা থেমে যায়, কিন্তু আপনার তথ্য মোছা হয় না।` },
];

const CHAT = whatsappUrl('আমাদের বাস Routewell দিয়ে ট্র্যাক করতে চাই।');
const Demo = () => <><a className="button line" href={DEMO_URL}>ডেমো দেখতে চাই</a>{CHAT && <a className="button line" href={CHAT}>WhatsApp</a>}</>;
const Start = () => <a className="button" href={START_URL}>{START_LABEL_BN}</a>;

export default function BanglaHome() {
  return (
    <>
      <Hero bn>
        <h1>প্রতিষ্ঠানের পরিবহন চলুক সময়মতো</h1>
        <p className="lead">বাস, ড্রাইভার, ভাড়ার গাড়ি আর মালামাল, সব এক জায়গা থেকে চালান। অফিস, কারখানা, স্কুল ও পরিবহন ব্যবসার জন্য।</p>
        <div className="cta"><Start /><Demo /></div>
        <p className="fine">{n(BASE_BUSES)}টি বাস নিয়ে {n(TRIAL_DAYS)} দিন ফ্রি, তারপর {OFFER && 'লঞ্চিং অফারে '}মাসে {takaBn(BASE_PRICE)}</p>
      </Hero>

      <section className="section wrap" id="apps">
        <h2>এক বাস। তিনজন দেখেন যার যা দরকার।</h2>
        <Stage
          office={{ name: 'অফিস', text: 'সব বাস আর সব ট্রিপ এক পর্দায়।', alt: 'অফিসের জন্য Routewell: লাইভ ম্যাপে তিনটি বাস, নিচে ট্রিপের তালিকায় ড্রাইভার, পরের স্টপ, পৌঁছানোর সময় ও অবস্থা' }}
          driver={{ name: 'ড্রাইভার', text: 'বড় বোতাম, বাংলায়। “শুরু” চেপে গাড়ি চালান।', alt: 'ট্রিপ চলার সময় ড্রাইভারের অ্যাপ: ৭ মিনিট পর পরের স্টপ, জ্যাম, নষ্ট ও দুর্ঘটনার বোতাম, আর SOS' }}
          manager={{ name: 'ম্যানেজার', text: 'কোনটা দেরি, কোথায় আপনাকে দরকার, ফোনেই।', alt: 'ফোনে অ্যাডমিন অ্যাপ: কয়টি বাস রাস্তায়, কয়টি সময়মতো, আর চলতি ট্রিপের তালিকা' }}
        />
        <p className="more">যাত্রীর আলাদা অ্যাপ আছে: ম্যাপে বাস, আর নিজের স্টপে আসতে কত মিনিট বাকি। অফিসের স্টাফ বাস, স্কুল বাস, বিশ্ববিদ্যালয়ের বাস বা শাটল, সবার জন্য একই ব্যবস্থা।</p>
      </section>

      <section className="section wrap" id="problems">
        <h2>সকালে ঝামেলা হয়। তখন যা ঘটে।</h2>
        <Incidents items={INCIDENTS} />
      </section>

      <section className="section white" id="services">
        <div className="wrap"><h2>আমাদের সার্ভিস</h2><Points items={SERVICES} /><p className="more"><a href="/services" hrefLang="en">প্রতিটি সার্ভিসের বিস্তারিত (ইংরেজিতে)</a></p></div>
      </section>

      <section className="section wrap" id="industries">
        <h2>যাদের জন্য</h2><Points items={INDUSTRIES} /><p className="more"><a href="/industries" hrefLang="en">আপনার ইন্ডাস্ট্রির পাতা দেখুন (ইংরেজিতে)</a></p>
      </section>

      <section className="section green"><div className="wrap"><h2>আপনার প্রতিষ্ঠানের লাভ</h2><Points items={GAINS} /></div></section>

      <PriceBand>
        {OFFER && <span className="pill sun">শুরুর গ্রাহকদের লঞ্চিং অফার{OFFER.until && `, ${OFFER.until.bn}`}</span>}
        <h2>{n(BASE_BUSES)}টি বাস, {n(BRANCHES)}টি ব্রাঞ্চ, সব সুবিধা</h2>
        <PriceCalc bn />
        <p>প্রথম {n(TRIAL_DAYS)} দিন ফ্রি। যাত্রী গোনা হয় না, আর আগে কোনো যন্ত্র কিনতে হয় না।</p>
        {OFFER && <p>নিয়মিত দাম মাসে {takaBn(REGULAR.base)}, আর বাড়তি প্রতি বাস {takaBn(REGULAR.extraBus)}।</p>}
      </PriceBand>

      <Faq items={FAQ} title="যা সবাই আগে জানতে চান" />

      <CloseBand title="আপনার প্রথম বাসটি ম্যাপে আনুন" text={`${n(BASE_BUSES)}টি বাস নিয়ে ${n(TRIAL_DAYS)} দিন ফ্রি। শুরুতে টাকা দেওয়ার কোনো তথ্য লাগে না।`}><Start /><Demo /></CloseBand>
      <JsonLd graph={[organization, website, software, faqPage(FAQ)]} />
    </>
  );
}
