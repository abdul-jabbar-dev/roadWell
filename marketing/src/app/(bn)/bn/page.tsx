import { FleetDemo } from '@/components/FleetDemo';
import { Hero } from '@/components/Hero';
import { type Incident, Incidents } from '@/components/Incidents';
import { JsonLd } from '@/components/JsonLd';
import { Answers, CloseBand, Faq, PriceBand, Road, Stage } from '@/components/parts';
import { PriceCalc } from '@/components/PriceCalc';
import type { Qa } from '@/content/faq';
import { pageMeta } from '@/lib/meta';
import { BASE_BUSES, BASE_PRICE, BRANCHES, EXTRA_BUS, GRACE_DAYS, OFFER, REGULAR, takaBn, TRIAL_DAYS } from '@/lib/pricing';
import { faqPage, organization, software, website } from '@/lib/schema';
import { DEMO_URL, START_LABEL_BN, START_URL, whatsappUrl } from '@/lib/site';

const n = (value: number) => value.toLocaleString('bn-BD');

export const metadata = pageMeta({
  title: 'জিপিএস যন্ত্র ছাড়াই বাস ট্র্যাকিং সফটওয়্যার | Routewell',
  description: `স্টাফ বাস, স্কুল বাস, বিশ্ববিদ্যালয়ের বাস ও শাটলের লাইভ ট্র্যাকিং। ড্রাইভারের ফোনই জিপিএস। যাত্রী, ড্রাইভার ও অ্যাডমিন অ্যাপ। ${n(BASE_BUSES)}টি বাস নিয়ে ${n(TRIAL_DAYS)} দিন ফ্রি।`,
  path: '/bn',
  bangla: true,
  home: true,
});

const FLOW = [
  { title: 'প্রতিষ্ঠান খুলুন', text: 'ম্যাপে আপনার অফিস, কারখানা, স্কুল বা ক্যাম্পাস দেখিয়ে দিন।' },
  { title: 'রুট, বাস ও ড্রাইভার যোগ করুন', text: 'ম্যাপে স্টপ বসান। প্রত্যেক ড্রাইভারকে একটি লগইন দিন।' },
  { title: 'যাত্রীদের একটি কোড দিন', text: 'তারা অ্যাপে কোড লিখবেন। আপনি অনুমতি দিলে তবেই বাস দেখতে পাবেন।' },
  { title: 'সময়সূচি একবার বানান', text: 'কোন দিন, কয়টায়, কোন বাস। এরপর প্রতিদিনের ট্রিপ নিজেই তৈরি হয়।' },
  { title: 'ড্রাইভার “শুরু” চাপেন', text: 'ট্রিপ শেষ হওয়া পর্যন্ত ফোনই ট্র্যাকারের কাজ করে।' },
  { title: 'সবাই একই বাস দেখেন', text: 'যাত্রী দেখেন কত মিনিট বাকি। অফিস দেখে কোন বাস দেরি করছে।' },
];
const INCIDENTS: Incident[] = [
  { title: 'বাস দেরি করছে', text: 'বাসের গতি অনুযায়ী পৌঁছানোর সময় বদলায়। বাস রাস্তায় থাকতেই অফিসের পর্দায় দেরির ট্রিপের রং বদলে যায়।', tag: '৯ মিনিট দেরি', tone: 'bad', what: '৩ নম্বর বাস, মিরপুর থেকে সাভার', note: 'পৌঁছাবে ৮:০৬-এ। শিফট শুরু ৮:০০টায়।', at: 0.44 },
  { title: '“বাস কোথায়?” জানতে ফোন আসে', text: 'যাত্রী ম্যাপে বাস দেখেন, আর নিজের স্টপে আসতে কত মিনিট বাকি তা জানেন।', tag: '৫ মিনিট বাকি', tone: 'ok', what: 'গাবতলীর যাত্রী যা দেখেন', note: 'ড্রাইভারকে ফোন করতে হয় না।', at: 0.4 },
  { title: 'রাস্তায় ইন্টারনেট চলে যায়', text: 'ফোন প্রতিটি অবস্থান জমা রাখে, ইন্টারনেট ফিরলে পাঠিয়ে দেয়। অফিস দেখে “সংযোগ নেই”।', tag: 'সংযোগ নেই', tone: 'wait', what: '৩ নম্বর বাস, শেষ দেখা ৭:২১-এ', note: 'এখনকার রাস্তাটুকু ফোনে জমা হচ্ছে।', at: 0.33 },
  { title: 'যাত্রীসহ বাস নষ্ট হয়', text: 'চলতি ট্রিপেই অন্য বাস বা ড্রাইভার দিন। যাত্রীদের সিট ঠিক থাকে।', tag: 'বাস বদলাচ্ছে', tone: 'wait', what: 'ট্রিপটি নিচ্ছে ৯ নম্বর বাস', note: 'যাত্রীরা নতুন বাসটি দেখেন।', at: 0.6 },
  { title: 'ড্রাইভারের বিপদ হয়', text: 'SOS দুইবার চাপলে অফিসের পর্দায় খবর আসে। কেউ না দেখা পর্যন্ত সেটা থাকে।', tag: 'SOS', tone: 'bad', what: '৩ নম্বর বাস, গাবতলীর কাছে', note: 'কোন বাস আর কোথায়, দুটোই দেখা যায়।', at: 0.52 },
  { title: 'এক দিনের জন্য গাড়ি ভাড়া করেন', text: 'ড্রাইভারকে WhatsApp-এ একটি লিংক পাঠান। অ্যাপ বা অ্যাকাউন্ট লাগে না।', tag: 'ম্যাপে আছে', tone: 'ok', what: 'ভাড়ার বাস, একটি ট্রিপ', note: 'লিংকটি শুধু এই ট্রিপের জন্য।', at: 0.74 },
];
const SECURITY = [
  { need: 'ড্রাইভারের অবস্থান', answer: '“শুরু” চাপা থেকে ট্রিপ শেষ হওয়া পর্যন্ত, পর্দা বন্ধ থাকলেও। ট্রিপের বাইরে কখনো নয়।' },
  { need: 'যাত্রীর অবস্থান', answer: 'শুধু অ্যাপ খোলা থাকলে, আর যাত্রী অনুমতি দিলে।' },
  { need: 'কে কী দেখেন', answer: 'যাত্রী দেখেন কোন সিট নেওয়া, কে নিয়েছেন তা নয়। এক প্রতিষ্ঠান অন্য প্রতিষ্ঠানের কিছুই দেখে না।' },
  { need: 'কত দিন থাকে', answer: `বাস কোন রাস্তায় গেছে, সেই তথ্য ${n(30)} দিন পর মুছে যায়।` },
];
const FAQ: Qa[] = [
  { q: 'প্রতিটি বাসে কি জিপিএস ট্র্যাকার কিনতে হবে?', a: 'না। ট্রিপের সময় ড্রাইভারের অ্যান্ড্রয়েড ফোন থেকেই অবস্থান যায়। ড্রাইভারের একটি স্মার্টফোন আর মোবাইল ডেটা থাকলেই চলে।' },
  { q: 'ইন্টারনেট না থাকলে কী হয়?', a: 'ফোন অবস্থানগুলো জমা রাখে। ইন্টারনেট ফিরলে আগে সবচেয়ে নতুন অবস্থান যায়, তারপর বাকিগুলো।' },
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
        <h1>জিপিএস যন্ত্র ছাড়াই লাইভ বাস ট্র্যাকিং</h1>
        <p className="lead">ড্রাইভারের ফোনই ট্র্যাকার। যাত্রী জানেন বাস কখন আসবে, আর অফিস সব ট্রিপ চালায় এক পর্দা থেকে।</p>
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

      <section className="section wrap">
        <h2>সকালে ঝামেলা হয়। তখন যা ঘটে।</h2>
        <Incidents items={INCIDENTS} />
      </section>

      <section className="section white" id="demo">
        <div className="wrap">
          <h2>এবার অফিসের জায়গা থেকে একটি সকাল চালান</h2>
          <p className="intro">চারটি বাস, শিফট শুরু ৮:০০টায়। আপনি পরিবহন অফিসে আছেন। লগইন লাগে না: এটি একটি সিমুলেশন, ট্রিপ ও নাম বানানো।</p>
          <FleetDemo bn />
        </div>
      </section>

      <section className="section" id="how">
        <div className="wrap split">
          <div className="stay"><h2>শুরু থেকে প্রথম লাইভ ট্রিপ</h2><p>একটি বাস আর একটি রুট দিয়ে শুরু করুন। ঠিকমতো চললে বাকিগুলো যোগ করুন।</p></div>
          <Road stops={FLOW} />
        </div>
      </section>

      <section className="section white" id="security">
        <div className="wrap">
          <h2>তথ্যের নিরাপত্তা</h2>
          <Answers rows={SECURITY} />
          <p className="more"><a href="/policies/privacy" hrefLang="en">প্রাইভেসি পলিসি পড়ুন (ইংরেজিতে)</a></p>
        </div>
      </section>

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
