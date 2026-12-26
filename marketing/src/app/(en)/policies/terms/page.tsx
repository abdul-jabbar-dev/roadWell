import { Policy, Reach } from '@/components/Policy';
import { pageMeta } from '@/lib/meta';
import { DAILY_BUSES, DAY_RATE, GRACE_DAYS, LONG_RATE, MONTHLY_BUSES, ONE_BRANCH_UNDER, SHORT_RATE, TRIP_OVERRUN_HOURS, taka, TRIAL_BUSES, TRIAL_DAYS } from '@/lib/pricing';
import { LEGAL_NAME, POLICY_DATE } from '@/lib/site';

const PATH = '/policies/terms';
export const metadata = pageMeta({
  title: 'Terms and Conditions',
  description: 'The rules for using the Bahonix apps and web app: accounts, free trial, price for each vehicle, late payment, what we expect of drivers and offices, and ending.',
  path: PATH,
  hidden: !POLICY_DATE,
});

export default function Terms() {
  return (
    <Policy title="Terms and conditions" path={PATH} lead="The rules between Bahonix, the organizations that use it, and the people in them.">
      <h2>1. Who this is between</h2>
      <p>{LEGAL_NAME} (“we”) offers Bahonix: the Rider, Driver and Admin apps and the web app. “Customer” is the company, school or other organization that opens an account. Riders, drivers and office staff use Bahonix through a customer. By using it you accept these terms.</p>
      <h2>2. Accounts</h2>
      <ul className="plain">
        <li>Give correct details, and keep your password to yourself.</li>
        <li>The customer decides who may join, and removes people who have left.</li>
        <li>Someone under 18 needs the consent of a parent or guardian.</li>
      </ul>
      <h2>3. Free trial</h2>
      <p>The trial lasts {TRIAL_DAYS} days and covers up to {TRIAL_BUSES} buses. There is one trial for each mobile number. It ends by itself: you owe nothing if you do not go on.</p>
      <h2>4. Price and payment</h2>
      <ul className="plain">
        <li>Monthly plan: {taka(DAY_RATE)} for each bus for each day, 30 days at a time, up to {MONTHLY_BUSES} buses.</li>
        <li>Daily plan, up to {DAILY_BUSES} buses: {taka(SHORT_RATE)} a bus a day for 1 to 7 days, {taka(LONG_RATE)} for 8 to 29 days. Under {ONE_BRANCH_UNDER} days it covers one branch.</li>
        <li>Above {MONTHLY_BUSES} buses the price is agreed with you in writing.</li>
        <li>You pay in advance by bKash, or another way we agree on, and send the transaction number and a screenshot. A plan starts once we have confirmed the payment.</li>
        <li>After the trial or a monthly plan, everything works for {GRACE_DAYS} more days if you pay late. A daily plan has no extra days. Then the service pauses until you pay. Your data is not deleted because of a late payment.</li>
        <li>A daily plan gives 24 hours for each day, from the moment it is switched on; if a trial or a plan is still running, it starts when that ends. A trip started while a plan runs can be finished for up to {TRIP_OVERRUN_HOURS} hours after it ends. After that the trip ends by itself.</li>
        <li>A new price counts only after we have told you 30 days before.</li>
        <li>A period that has begun is not paid back, unless Bahonix did not work for a large part of it through our fault.</li>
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
        <li>storing or carrying anything that is against the law with the help of Bahonix</li>
      </ul>
      <h2>7. Your data</h2>
      <p>What a customer enters belongs to the customer. We use it to run the service, as the <a href="/policies/privacy">privacy policy</a> says.</p>
      <h2>8. What we can and cannot promise</h2>
      <p>We work to keep Bahonix running and correct. Arrival times are estimates. They depend on traffic, GPS, the phone and mobile internet, which we do not control. Do not use Bahonix as the only means where a delay could endanger somebody.</p>
      <h2>9. Liability</h2>
      <p>As far as the law allows, we are not liable for indirect loss, such as lost working time or profit. Our total liability to a customer is at most what that customer paid us in the three months before the event. Nothing here limits liability that the law does not let us limit.</p>
      <h2>10. Ending</h2>
      <p>A customer can stop at the end of any paid period. A person can <a href="/policies/delete-account">delete their account</a> at any time. We may close an account that breaks these terms, and tell its owner why, after a warning when that is possible.</p>
      <h2>11. Law and changes</h2>
      <p>The law of Bangladesh applies. If we change these terms, we tell the admins of each customer 30 days before, and the new date stands at the top.</p>
      <h2>12. Questions</h2>
      <p><Reach /></p>
    </Policy>
  );
}
