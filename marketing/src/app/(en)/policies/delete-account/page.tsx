import Link from 'next/link';
import { Road } from '@/components/parts';
import { Policy, Rows } from '@/components/Policy';
import { pageMeta } from '@/lib/meta';
import { EMAIL, POLICY_DATE } from '@/lib/site';
import { DeleteForm } from './DeleteForm';

const PATH = '/policies/delete-account';
export const metadata = pageMeta({
  title: 'Delete Your Account and Data',
  description: 'How to delete your account in the Routewell Rider, Driver or Admin app, or only some of your data. What is deleted, what stays, and for how long.',
  path: PATH,
  hidden: !POLICY_DATE,
});
export const dynamic = 'force-dynamic'; // whether the form is shown depends on the running server, not on the build

const WHAT = [
  ['Deleted', 'Your login, name, email address, phone number, member number, picture and papers, your seat bookings that are still to come, saved stops and alerts'],
  ['Deleted within 30 days at the latest', 'The driven road of trips, for drivers'],
  ['Stays with your organization', 'Records of finished trips, with the name of the driver, and parcels that were handed over. Your organization needs them for its own books. Ask it if you want them removed.'],
  ['Stays for up to 180 days', 'Lines in the list of changes in which your name appears'],
];

export default function DeleteAccount() {
  const form = Boolean(process.env.LEAD_WEBHOOK_URL);
  return (
    <Policy title="Delete your account" path={PATH} lead="For the Routewell Rider, Driver and Admin apps. You do not need to have the app installed.">
      <h2>How it works</h2>
      <Road stops={[
        { title: 'Send the request', text: 'With the form below. Or ask your transport office, which can remove you at once.' },
        { title: 'Answer our email', text: 'We write to the address of the account, so that nobody else can delete it.' },
        { title: 'We delete within 30 days', text: 'And tell you when it is done. This cannot be undone.' },
      ]} />
      <h2>Your request</h2>
      {form && <DeleteForm />}
      {EMAIL && <p>{form ? 'Or write' : 'Write'} to <a href={`mailto:${EMAIL}?subject=${encodeURIComponent('Delete my Routewell account')}`}>{EMAIL}</a> from the email address of your account.</p>}
      {!form && !EMAIL && <p className="error">Requests cannot be sent yet. If this is your site, set LEAD_WEBHOOK_URL or NEXT_PUBLIC_EMAIL (see README.md).</p>}
      <h2>What is deleted, and what stays</h2>
      <Rows head={['What happens', 'Data']} rows={WHAT} />
      <h2>If you are the only admin</h2>
      <p>Your account holds the organization together. Tell us in the message whether we should delete the whole organization, with its buses, trips and people, or give it to somebody else first.</p>
      <p>More about your data is in the <Link href="/policies/privacy">privacy policy</Link>.</p>
    </Policy>
  );
}
