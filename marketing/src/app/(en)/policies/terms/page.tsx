import Link from 'next/link';
import { Policy, Reach } from '@/components/Policy';
import { pageMeta } from '@/lib/meta';
import { BASE_BUSES, BASE_PRICE, BRANCHES, EXTRA_BUS, GRACE_DAYS, OFFER, REGULAR, taka, TRIAL_DAYS } from '@/lib/pricing';
import { LEGAL_NAME, POLICY_DATE } from '@/lib/site';

const PATH = '/policies/terms';
export const metadata = pageMeta({
  title: 'Terms and Conditions',
  description: 'The rules for using the Routewell apps and web app: accounts, free trial, monthly price, late payment, what we expect of drivers and offices, and ending.',
  path: PATH,
  hidden: !POLICY_DATE,
});

export default function Terms() {
  return (
    <Policy title="Terms and conditions" path={PATH} lead="The rules between Routewell, the organizations that use it, and the people in them.">
      <h2>1. Who this is between</h2>
      <p>{LEGAL_NAME} (“we”) offers Routewell: the Rider, Driver and Admin apps and the web app. “Customer” is the company, school or other organization that opens an account. Riders, drivers and office staff use Routewell through a customer. By using it you accept these terms.</p>
      <h2>2. Accounts</h2>
      <ul className="plain">
        <li>Give correct details, and keep your password to yourself.</li>
        <li>The customer decides who may join, and removes people who have left.</li>
        <li>Someone under 18 needs the consent of a parent or guardian.</li>
      </ul>
      <h2>3. Free trial</h2>
      <p>The trial lasts {TRIAL_DAYS} days and covers {BASE_BUSES} buses and {BRANCHES} branches. There is one trial for each mobile number. It ends by itself: you owe nothing if you do not go on.</p>
      <h2>4. Price and payment</h2>
      <ul className="plain">
        <li>The monthly plan costs {taka(BASE_PRICE)} for up to {BASE_BUSES} buses and {BRANCHES} branches. Each extra bus costs {taka(EXTRA_BUS)} a month.</li>
        {OFFER && <li>This is a launch offer{OFFER.until && `, ${OFFER.until.en}`}. After it, the regular price counts: {taka(REGULAR.base)} for the plan and {taka(REGULAR.extraBus)} for each extra bus a month.</li>}
        <li>You pay in advance for each month, by bKash, Nagad or bank transfer.</li>
        <li>If you pay late, everything works for {GRACE_DAYS} more days. Then the service pauses until you pay. Your data is not deleted because of a late payment.</li>
        <li>A new price, also the regular price after an offer, counts only after we have told you 30 days before.</li>
        <li>A month that has begun is not paid back, unless Routewell did not work for a large part of it through our fault.</li>
      </ul>
      <h2>5. Use on the road</h2>
      <ul className="plain">
        <li>Safety and traffic law come first. A driver uses the phone only when it is safe and allowed.</li>
        <li>The customer tells its drivers that they are located during trips, and why.</li>
        <li>SOS tells the customer’s own office. <strong>It does not call the police, an ambulance or the fire service.</strong> In an emergency, call 999.</li>
      </ul>
      <h2>6. What is not allowed</h2>
      <ul className="plain">
        <li>following a person outside the work of transport</li>
        <li>passing a join code or a trip link to people it is not meant for</li>
        <li>trying to see the data of others, disturbing the service, or copying the apps to sell them</li>
        <li>storing or carrying anything that is against the law with the help of Routewell</li>
      </ul>
      <h2>7. Your data</h2>
      <p>What a customer enters belongs to the customer. We use it to run the service, as the <Link href="/policies/privacy">privacy policy</Link> says.</p>
      <h2>8. What we can and cannot promise</h2>
      <p>We work to keep Routewell running and correct. Arrival times are estimates. They depend on traffic, GPS, the phone and mobile internet, which we do not control. Do not use Routewell as the only means where a delay could endanger somebody.</p>
      <h2>9. Liability</h2>
      <p>As far as the law allows, we are not liable for indirect loss, such as lost working time or profit. Our total liability to a customer is at most what that customer paid us in the three months before the event. Nothing here limits liability that the law does not let us limit.</p>
      <h2>10. Ending</h2>
      <p>A customer can stop at the end of any paid month. A person can <Link href="/policies/delete-account">delete their account</Link> at any time. We may close an account that breaks these terms, and tell its owner why, after a warning when that is possible.</p>
      <h2>11. Law and changes</h2>
      <p>The law of Bangladesh applies. If we change these terms, we tell the admins of each customer 30 days before, and the new date stands at the top.</p>
      <h2>12. Questions</h2>
      <p><Reach /></p>
    </Policy>
  );
}
