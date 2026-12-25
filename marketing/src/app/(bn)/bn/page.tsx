import { FleetDemo } from '@/components/FleetDemo';
import { HeroDemo } from '@/components/HeroDemo';
import { JsonLd } from '@/components/JsonLd';
import { Answers, Faq, Road } from '@/components/parts';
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

const APPS = [
  { name: 'যাত্রীর অ্যাপ', who: 'কর্মী, শিক্ষার্থী ও অভিভাবকের জন্য', text: 'বাস এখন কোথায়, স্টপে আসতে কত মিনিট, আর কখন ঘর থেকে বের হতে হবে।' },
  { name: 'ড্রাইভারের অ্যাপ', who: 'বাস, মাইক্রোবাস ও শাটলের ড্রাইভারের জন্য', text: '“শুরু” চেপে গাড়ি চালান। বড় বোতাম, সব লেখা বাংলায়।' },
  { name: 'অ্যাডমিন অ্যাপ', who: 'পরিবহন অফিসের জন্য', text: 'সব বাস, ট্রিপ আর সমস্যা এক পর্দায়। ফোনে বা কম্পিউটারে।' },
];
const FLOW = [
  { title: 'প্রতিষ্ঠান খুলুন', text: 'ম্যাপে আপনার অফিস, কারখানা, স্কুল বা ক্যাম্পাস দেখিয়ে দিন।' },
  { title: 'রুট, বাস ও ড্রাইভার যোগ করুন', text: 'ম্যাপে স্টপ বসান। প্রত্যেক ড্রাইভারকে একটি লগইন দিন।' },
  { title: 'যাত্রীদের একটি কোড দিন', text: 'তারা অ্যাপে কোড লিখবেন। আপনি অনুমতি দিলে তবেই বাস দেখতে পাবেন।' },
  { title: 'সময়সূচি একবার বানান', text: 'কোন দিন, কয়টায়, কোন বাস। এরপর প্রতিদিনের ট্রিপ নিজেই তৈরি হয়।' },
  { title: 'ড্রাইভার “শুরু” চাপেন', text: 'ট্রিপ শেষ হওয়া পর্যন্ত ফোনই ট্র্যাকারের কাজ করে।' },
  { title: 'সবাই একই বাস দেখেন', text: 'যাত্রী দেখেন কত মিনিট বাকি। অফিস দেখে কোন বাস দেরি করছে।' },
];
const PROBLEMS = [
  { need: '“বাস কোথায়?” জানতে সারা সকাল ফোন আসে', answer: 'যাত্রী ম্যাপে বাস দেখেন, আর নিজের স্টপে আসতে কত মিনিট বাকি তা দেখেন।' },
  { need: 'বাস দেরি করছে, সেটা জানা যায় দেরি হওয়ার পর', answer: 'বাস রাস্তায় থাকতেই অফিসের পর্দায় দেরির ট্রিপটি আলাদা রঙে দেখা যায়।' },
  { need: 'ইন্টারনেট চলে গেলে', answer: 'ফোন প্রতিটি অবস্থান জমা রাখে, ইন্টারনেট ফিরলে পাঠিয়ে দেয়। অফিস দেখে যে সংযোগ নেই।' },
  { need: 'জ্যামে আটকে গেলে', answer: 'ড্রাইভার এক চাপে জানিয়ে দেন। বাসের গতি অনুযায়ী পৌঁছানোর সময় বদলায়।' },
  { need: 'বাস নষ্ট হলে', answer: 'চলতি ট্রিপেই অন্য বাস বা ড্রাইভার দিন। যাত্রীদের সিট ঠিক থাকে।' },
  { need: 'ড্রাইভারের বিপদ হলে', answer: 'SOS দুইবার চাপলে অফিসের পর্দায় খবর আসে। কেউ না দেখা পর্যন্ত সেটা থাকে।' },
  { need: 'এক দিনের জন্য গাড়ি ভাড়া করলে', answer: 'ড্রাইভারকে WhatsApp-এ একটি লিংক পাঠান। অ্যাপ বা অ্যাকাউন্ট লাগে না।' },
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
      <HeroDemo bn>
        <h1>জিপিএস যন্ত্র ছাড়াই লাইভ বাস ট্র্যাকিং</h1>
        <p className="lead">ড্রাইভারের ফোনই ট্র্যাকার। যাত্রী জানেন বাস কখন আসবে, আর অফিস সব ট্রিপ চালায় এক পর্দা থেকে।</p>
        <div className="cta"><Start /><Demo /></div>
        <p className="fine">{n(BASE_BUSES)}টি বাস নিয়ে {n(TRIAL_DAYS)} দিন ফ্রি, তারপর {OFFER && 'লঞ্চিং অফারে '}মাসে {takaBn(BASE_PRICE)}</p>
      </HeroDemo>

      <section className="section wrap" id="demo">
        <h2>এবার অফিসের জায়গা থেকে একটি সকাল চালান</h2>
        <p className="intro">চারটি বাস, শিফট শুরু ৮:০০টায়। আপনি পরিবহন অফিসে আছেন। লগইন লাগে না: এটি একটি সিমুলেশন, ট্রিপ ও নাম বানানো।</p>
        <FleetDemo bn />
      </section>

      <section className="section wrap" id="apps">
        <h2>এক বাস, তিন অ্যাপ</h2>
        <p className="intro">অফিসের স্টাফ বাস, স্কুল বাস, বিশ্ববিদ্যালয়ের বাস বা শাটল, সবার জন্য একই ব্যবস্থা। যার যেটুকু দরকার, তার অ্যাপে শুধু সেটুকু।</p>
        <div className="trio">{APPS.map((a) => <article key={a.name}><h3>{a.name}</h3><p className="who">{a.who}</p><p>{a.text}</p></article>)}</div>
      </section>

      <section className="section tint" id="how">
        <div className="wrap split">
          <div className="stay"><h2>শুরু থেকে প্রথম লাইভ ট্রিপ</h2><p>একটি বাস আর একটি রুট দিয়ে শুরু করুন। ঠিকমতো চললে বাকিগুলো যোগ করুন।</p></div>
          <Road stops={FLOW} />
        </div>
      </section>

      <section className="section wrap">
        <h2>যে সমস্যা, আর Routewell তার কী করে</h2>
        <Answers rows={PROBLEMS} />
      </section>

      <section className="section tint" id="security">
        <div className="wrap">
          <h2>তথ্যের নিরাপত্তা</h2>
          <Answers rows={SECURITY} />
          <p className="more"><a href="/policies/privacy" hrefLang="en">প্রাইভেসি পলিসি পড়ুন (ইংরেজিতে)</a></p>
        </div>
      </section>

      <section className="section green" id="price">
        <div className="wrap split even">
          <div>
            <h2>{n(BASE_BUSES)}টি বাস, মাসে {takaBn(BASE_PRICE)}</h2>
            <p>{n(BRANCHES)}টি ব্রাঞ্চ, সব অ্যাপ আর সব সুবিধা এর মধ্যেই। এর বেশি প্রতিটি বাসের জন্য মাসে {takaBn(EXTRA_BUS)}। যাত্রীর জন্য টাকা লাগে না, যন্ত্রও কিনতে হয় না।</p>
            {OFFER && <p>এটি শুরুর দিকের গ্রাহকদের জন্য লঞ্চিং অফার{OFFER.until && `, ${OFFER.until.bn}`}। নিয়মিত দাম মাসে {takaBn(REGULAR.base)}, আর বাড়তি প্রতিটি বাস {takaBn(REGULAR.extraBus)}।</p>}
            <p>প্রথম {n(TRIAL_DAYS)} দিন ফ্রি: {n(BASE_BUSES)}টি বাস আর {n(BRANCHES)}টি ব্রাঞ্চ নিয়ে।</p>
          </div>
          <PriceCalc bn />
        </div>
      </section>

      <Faq items={FAQ} title="যা সবাই আগে জানতে চান" />

      <section className="closing">
        <div className="wrap">
          <h2>আপনার প্রথম বাসটি ম্যাপে আনুন</h2>
          <p>{n(BASE_BUSES)}টি বাস নিয়ে {n(TRIAL_DAYS)} দিন ফ্রি। শুরুতে টাকা দেওয়ার কোনো তথ্য লাগে না।</p>
          <div className="cta"><Start /><Demo /></div>
        </div>
      </section>
      <JsonLd graph={[organization, website, software, faqPage(FAQ)]} />
    </>
  );
}
