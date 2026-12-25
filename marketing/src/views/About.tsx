import type { ReactNode } from 'react';
import { JsonLd } from '@/components/JsonLd';
import { Answers, Closing, PageHead } from '@/components/parts';
import type { Lang } from '@/lib/country';
import { organization } from '@/lib/schema';

type Rows = { need: string; answer: ReactNode }[];
const T: Record<Lang, { name: string; h1: string; lead: string; approach: string; text: string; data: string; policy: string; dataRows: Rows; scope: string; scopeRows: Rows }> = {
  en: {
    name: 'Company', h1: 'About Routewell', lead: 'We provide transport management for organizations in Bangladesh that move people and goods every day.',
    approach: 'Our approach', text: 'Professional fleet control has long required a device in every vehicle. Routewell works with the phones that drivers already carry, so an organization can begin with one route and extend to its whole fleet without buying equipment.',
    data: 'Data and confidentiality', policy: 'Read the privacy policy',
    dataRows: [
      { need: 'Separation', answer: 'Each organization sees only its own vehicles, routes and people.' },
      { need: 'Roles', answer: 'Staff see and change what their role and branch allow.' },
      { need: 'Drivers', answer: 'Location is shared from the start of a trip until its end.' },
      { need: 'Passengers', answer: 'Other passengers see that a seat is taken, not by whom.' },
      { need: 'Use of data', answer: 'We do not sell data, and the apps carry no advertising.' },
    ],
    scope: 'Scope of the service',
    scopeRows: [
      { need: 'Published pricing', answer: <>One plan with all modules, billed monthly. <a href="/pricing">See pricing</a></> },
      { need: 'Vehicles and drivers', answer: 'They remain yours or your vendor’s. We do not rent out vehicles.' },
      { need: 'Parked vehicles', answer: <>Theft protection and engine lock need a wired device. <a href="/blog/gps-tracker-vs-phone-tracking">Compare the two</a></> },
    ],
  },
  bn: {
    name: 'প্রতিষ্ঠান', h1: 'Routewell সম্পর্কে', lead: 'বাংলাদেশের যেসব প্রতিষ্ঠান প্রতিদিন মানুষ ও পণ্য পরিবহন করে, আমরা তাদের জন্য পরিবহন ব্যবস্থাপনা দিই।',
    approach: 'আমাদের পদ্ধতি', text: 'পেশাদার ফ্লিট নিয়ন্ত্রণে এত দিন প্রতিটি গাড়িতে যন্ত্র লাগত। Routewell চলে ড্রাইভারের হাতের ফোনেই। তাই যন্ত্র না কিনে একটি রুট দিয়ে শুরু করে পুরো ফ্লিটে যাওয়া যায়।',
    data: 'তথ্য ও গোপনীয়তা', policy: 'গোপনীয়তা নীতি পড়ুন (ইংরেজিতে)',
    dataRows: [
      { need: 'আলাদা তথ্য', answer: 'প্রতিটি প্রতিষ্ঠান শুধু নিজের গাড়ি, রুট ও মানুষ দেখে।' },
      { need: 'দায়িত্ব অনুযায়ী প্রবেশ', answer: 'কর্মী তাঁর দায়িত্ব ও ব্রাঞ্চ অনুযায়ী দেখেন ও বদলান।' },
      { need: 'ড্রাইভার', answer: 'অবস্থান শেয়ার হয় শুধু ট্রিপ শুরু থেকে শেষ পর্যন্ত।' },
      { need: 'যাত্রী', answer: 'অন্য যাত্রী দেখেন সিটটি নেওয়া, কে নিয়েছেন তা নয়।' },
      { need: 'তথ্যের ব্যবহার', answer: 'আমরা তথ্য বিক্রি করি না, অ্যাপে কোনো বিজ্ঞাপনও নেই।' },
    ],
    scope: 'সেবার পরিধি',
    scopeRows: [
      { need: 'প্রকাশিত মূল্য', answer: <>সব মডিউলসহ এক প্ল্যান, মাসিক বিল। <a href="/pricing">মূল্য দেখুন</a></> },
      { need: 'গাড়ি ও ড্রাইভার', answer: 'আপনার বা আপনার ভেন্ডরের। আমরা গাড়ি ভাড়া দিই না।' },
      { need: 'পার্ক করা গাড়ি', answer: <>চুরি প্রতিরোধ ও ইঞ্জিন লকের জন্য তারযুক্ত যন্ত্র লাগে। <a href="/blog/gps-tracker-vs-phone-tracking" hrefLang="en">তুলনা দেখুন (ইংরেজিতে)</a></> },
    ],
  },
};

export function About({ lang }: { lang: Lang }) {
  const t = T[lang];
  return (
    <>
      <PageHead h1={t.h1} lead={t.lead} trail={[{ name: t.name, path: '/about' }]} />
      <section className="section wrap split"><h2>{t.approach}</h2><p className="intro">{t.text}</p></section>
      <section className="section white" id="privacy"><div className="wrap split">
        <div className="stay"><h2>{t.data}</h2><p><a href="/policies/privacy" hrefLang="en">{t.policy}</a></p></div>
        <Answers rows={t.dataRows} />
      </div></section>
      <section className="section wrap split"><div className="stay"><h2>{t.scope}</h2></div><Answers rows={t.scopeRows} /></section>
      <Closing lang={lang} />
      <JsonLd graph={[organization]} />
    </>
  );
}
