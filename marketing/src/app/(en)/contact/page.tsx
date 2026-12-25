import Link from 'next/link';
import { PageHead } from '@/components/parts';
import { topicOf } from '@/lib/lead';
import { pageMeta } from '@/lib/meta';
import { BASE_BUSES, TRIAL_DAYS } from '@/lib/pricing';
import { APP_URL, EMAIL, WHATSAPP, whatsappUrl } from '@/lib/site';
import { LeadForm } from './LeadForm';

const PATH = '/contact';
export const metadata = pageMeta({
  title: 'Book a Demo or Get Support',
  description: `Book a demo of Routewell, start ${TRIAL_DAYS} free days with ${BASE_BUSES} buses, or get help with the Rider, Driver and Admin apps.`,
  path: PATH,
});

/** `?for=trial` chooses what the form asks for first, so this page is made for each visit. */
export default async function Contact({ searchParams }: PageProps<'/contact'>) {
  const topic = topicOf((await searchParams).for);
  const form = Boolean(process.env.LEAD_WEBHOOK_URL);
  const chat = whatsappUrl('Hello, I want to track our buses with Routewell.');
  return (
    <>
      <PageHead h1="Talk to us about your buses" lead={`See a demo, start your ${TRIAL_DAYS} free days with our help, or ask for support.`} trail={[{ name: 'Contact', path: PATH }]} />
      <section className="section wrap split even">
        {form && <LeadForm topic={topic} />}
        <div className="narrow">
          {chat && <><h2>WhatsApp</h2><p><a className="button" href={chat}>Message us on WhatsApp</a></p></>}
          {EMAIL && <p>Write to <a href={`mailto:${EMAIL}`}>{EMAIL}</a></p>}
          {APP_URL && <p>Ready already? <a href={APP_URL}>Start the free trial yourself</a></p>}
          {!form && !WHATSAPP && !EMAIL && <p className="error">No contact details are set up yet. If this is your site, fill in .env (see README.md) and build it again.</p>}
          <h2>For a demo, tell us</h2>
          <ul className="plain">
            <li>how many buses you run, and whether they are your own or rented</li>
            <li>where they start and where they go</li>
            <li>whether your drivers have Android phones</li>
          </ul>
          <h2>If you already use the apps</h2>
          <p>Riders and drivers: your own transport office approves you, changes your details and knows your timetable, so ask there first. Write to us when the app itself does not work, and say which phone you have.</p>
          <p>To close your account, use <Link href="/policies/delete-account">Delete your account</Link>.</p>
        </div>
      </section>
    </>
  );
}
