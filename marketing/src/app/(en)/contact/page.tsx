import Link from 'next/link';
import { Suspense } from 'react';
import { PageHead } from '@/components/parts';
import { pageMeta } from '@/lib/meta';
import { BASE_BUSES, TRIAL_DAYS } from '@/lib/pricing';
import { EMAIL, FORMS, LOGIN_URL, START_URL, WHATSAPP, whatsappUrl } from '@/lib/site';
import { LeadForm, LeadFormFromUrl } from './LeadForm';

const PATH = '/contact';
export const metadata = pageMeta({
  title: 'Contact Routewell: Book a Demo or Get Support',
  description: `Book a demo of Routewell, start ${TRIAL_DAYS} free days with ${BASE_BUSES} buses, or get help with the Rider, Driver and Admin apps.`,
  path: PATH,
});

export default function Contact() {
  const chat = whatsappUrl('Hello, I want to track our buses with Routewell.');
  return (
    <>
      <PageHead h1="Talk to us about your buses" lead={`See a demo, start your ${TRIAL_DAYS} free days with our help, or ask for support.`} trail={[{ name: 'Contact', path: PATH }]} />
      <section className="section wrap split even">
        {FORMS && <Suspense fallback={<LeadForm topic="demo" />}><LeadFormFromUrl /></Suspense>}
        <div className="narrow">
          {chat && <><h2>WhatsApp</h2><p><a className="button" href={chat}>Message us on WhatsApp</a></p></>}
          {EMAIL && <p>Write to <a href={`mailto:${EMAIL}`}>{EMAIL}</a></p>}
          <p>Ready already? <a href={START_URL}>Start the free trial yourself</a></p>
          {!FORMS && !WHATSAPP && !EMAIL && <p>Our contact form opens soon. Until then you can start the free trial, look around and try it with your own buses.</p>}
          <h2>For a demo, tell us</h2>
          <ul className="plain">
            <li>how many buses you run, and whether they are your own or rented</li>
            <li>where they start and where they go</li>
            <li>whether your drivers have Android phones</li>
          </ul>
          <h2>If you already use the apps</h2>
          <p><a href={LOGIN_URL}>Log in to your dashboard</a></p>
          <p>Riders and drivers: your own transport office approves you, changes your details and knows your timetable, so ask there first. Write to us when the app itself does not work, and say which phone you have.</p>
          <p>To close your account, use <Link href="/policies/delete-account">Delete your account</Link>.</p>
        </div>
      </section>
    </>
  );
}
