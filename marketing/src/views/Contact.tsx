import { Suspense } from 'react';
import { PageHead } from '@/components/parts';
import type { Lang } from '@/lib/country';
import { TRIAL_DAYS } from '@/lib/pricing';
import { EMAIL, FORMS, LOGIN_URL, START_URL, WHATSAPP, whatsappUrl } from '@/lib/site';
import { LeadForm, LeadFormFromUrl } from './LeadForm';

const T = {
  en: {
    name: 'Contact', h1: 'Contact Routewell', lead: `Request a demo, start your ${TRIAL_DAYS} free days with our help, or ask for support.`, hello: 'Hello, I would like a demo of Routewell.', message: 'Message us on WhatsApp', write: 'Email:', start: 'Start the free trial yourself',
    soon: 'Our contact form opens soon. Until then you can start the free trial with your own vehicles.', tell: 'For a demo, tell us', list: ['the number of vehicles, owned and hired', 'your main routes and branches', 'whether your drivers have Android phones'],
    user: 'For present users', login: 'Log in to your dashboard', ask: 'Passengers and drivers: your transport office approves you and changes your details. Write to us when the app itself does not work, and name your phone model.', del: 'Delete your account',
  },
  bn: {
    name: 'যোগাযোগ', h1: 'Routewell-এর সাথে যোগাযোগ', lead: `ডেমোর অনুরোধ করুন, আমাদের সহায়তায় ${TRIAL_DAYS.toLocaleString('bn-BD')} দিনের ফ্রি ট্রায়াল শুরু করুন, অথবা সাহায্য নিন।`, hello: 'Routewell-এর একটি ডেমো চাই।', message: 'WhatsApp-এ লিখুন', write: 'ইমেইল:', start: 'নিজেই ফ্রি ট্রায়াল শুরু করুন',
    soon: 'আমাদের যোগাযোগ ফর্ম শিগগিরই চালু হবে। তার আগে নিজের গাড়ি দিয়ে ফ্রি ট্রায়াল শুরু করতে পারেন।', tell: 'ডেমোর জন্য জানান', list: ['নিজস্ব ও ভাড়ার গাড়ির সংখ্যা', 'প্রধান রুট ও ব্রাঞ্চ', 'ড্রাইভারদের অ্যান্ড্রয়েড ফোন আছে কি না'],
    user: 'বর্তমান ব্যবহারকারীর জন্য', login: 'ড্যাশবোর্ডে লগ ইন', ask: 'যাত্রী ও ড্রাইভার: আপনার পরিবহন অফিসই অনুমতি দেয় ও তথ্য বদলায়। অ্যাপ কাজ না করলে ফোনের মডেলসহ আমাদের লিখুন।', del: 'অ্যাকাউন্ট মুছুন (ইংরেজিতে)',
  },
};

export function Contact({ lang }: { lang: Lang }) {
  const t = T[lang], chat = whatsappUrl(t.hello);
  return (
    <>
      <PageHead h1={t.h1} lead={t.lead} trail={[{ name: t.name, path: '/contact' }]} />
      <section className="section wrap split even">
        {FORMS && <Suspense fallback={<LeadForm topic="demo" lang={lang} />}><LeadFormFromUrl lang={lang} /></Suspense>}
        <div className="narrow">
          {!FORMS && !WHATSAPP && !EMAIL && <p>{t.soon}</p>}
          {chat && <p><a className="button" href={chat}>{t.message}</a></p>}
          {EMAIL && <p>{t.write} <a href={`mailto:${EMAIL}`}>{EMAIL}</a></p>}
          <p><a href={START_URL}>{t.start}</a></p>
          <h2>{t.tell}</h2>
          <ul className="plain">{t.list.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
        <div className="narrow">
          <h2>{t.user}</h2>
          <p><a href={LOGIN_URL}>{t.login}</a></p>
          <p>{t.ask}</p>
          <p><a href="/policies/delete-account" hrefLang="en">{t.del}</a></p>
        </div>
      </section>
    </>
  );
}
