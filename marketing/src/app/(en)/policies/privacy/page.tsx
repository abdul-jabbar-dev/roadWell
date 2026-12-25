import { Policy, Reach, Rows } from '@/components/Policy';
import { pageMeta } from '@/lib/meta';
import { LEGAL_NAME, POLICY_DATE } from '@/lib/site';

const PATH = '/policies/privacy';
export const metadata = pageMeta({
  title: 'Privacy Policy of the Rider, Driver and Admin Apps',
  description: 'What the Bahonix Rider, Driver and Admin apps collect, why, who receives it and how long it is kept. Includes background location in the Driver app.',
  path: PATH,
  hidden: !POLICY_DATE,
});

/* Every line here was read from the code of the product. When the product changes, change it here and in the Data safety form of Google Play. */
const DATA = [
  ['Name, email address, password', 'All', 'To log in and to show your office who asks to join. We never see your password as text.', 'Until the account is deleted'],
  ['Phone number, member or staff number, branch, picture', 'All, when you or your office add them', 'So that the office, and on a trip the driver, can reach the right person', 'Until the account is deleted'],
  ['Precise location of the driver, also in the background', 'Driver', 'To show the bus on the map, work out arrival times and write the trip history', 'The driven road: 30 days. The last place of a bus stays until its next trip.'],
  ['Precise location of the rider, only with the app open', 'Rider', 'To find stops near you, show where somebody waits, and notice that you got on or off a bus', 'In the memory of the server while you wait or ride. Not saved as a history.'],
  ['Trips, stops, delays, seats, working time of drivers', 'Rider, Driver', 'For the office: planning, reports and attendance of the shift', 'As long as your organization uses Bahonix'],
  ['Photos and documents', 'Driver, Admin', 'Profile pictures, papers of vehicles and drivers, receipts, pictures of goods', 'Until they are deleted. Proof of delivery: 90 days.'],
  ['Name and phone number of senders and receivers of parcels', 'Driver, Admin', 'To hand over the parcel to the right person', 'As long as your organization uses Bahonix'],
  ['SOS, messages and changes made by the office', 'Driver, Admin', 'To help the driver, and to show who changed what', '180 days'],
  ['Address of your browser for notifications', 'Web', 'To send the alerts that you switched on', 'Until you switch them off or the account is deleted'],
  ['Trip requests: the places, time and note a rider writes', 'Rider, Admin, web', 'So that the office can answer and make the trip', 'As long as your organization uses Bahonix'],
  ['Error reports', 'All', 'To find and repair faults', 'In memory only: the latest 500, until the server restarts'],
  ['Payment method, transaction number and a screenshot of the payment', 'Admin', 'To know what is paid. The screenshot is also emailed to the owner of Bahonix. We do not take card numbers.', 'As long as the law asks for business records'],
];
const PERMISSIONS = [
  ['Location, precise', 'Driver: during a trip. Rider: with the app open, if you allow it. Both work out where the bus or you are.'],
  ['Foreground service for location', 'Driver only: keeps sending the place with the screen off. Android shows a notification all the time it runs.'],
  ['Notifications', 'Trip reminders, messages from the office, “leave now” alerts'],
  ['Alarms at an exact time', 'Rider: the “leave now” alert comes at the right minute'],
  ['Camera or photo picker', 'Opens only when you add a picture. The app sees only the picture you choose.'],
];
const PARTNERS = [
  ['Supabase', 'Database, login and private files. The database is in London, United Kingdom.'],
  ['Render', 'Runs our server, in Frankfurt, Germany.'],
  ['OpenFreeMap and OpenStreetMap', 'Send the map pictures, find places you search for and draw the road between stops. They receive your internet address and the part of the map you look at, not your name.'],
  ['The notification service of your browser', 'Delivers web notifications. Their content is encrypted.'],
];

export default function Privacy() {
  return (
    <Policy title="Privacy policy" path={PATH} lead="For the Bahonix Rider, Driver and Admin apps on Android, the web app and this website.">
      <h2>The short version</h2>
      <ul className="plain">
        <li>A driver is located from the moment they press Start until the trip ends, also with the screen off. Not at other times.</li>
        <li>A rider is located only with the app open, and only if they allow it.</li>
        <li>Your organization sees its own buses and people. No other customer does.</li>
        <li>A ride code, given out by the office or the driver, shows that one bus and its stops until the trip ends, to whoever has the code.</li>
        <li>We do not sell data, and there are no ads and no advertising trackers.</li>
      </ul>

      <h2>Who is responsible</h2>
      <p>{LEGAL_NAME} runs Bahonix. Your company, school or campus uses it to run its transport. It decides who joins, which trips there are and what is written about them. We store and process that for your organization. <Reach /></p>

      <h2 id="background-location">Background location in the Driver app</h2>
      <p>The Bahonix Driver app collects location data to show the bus to the riders and the office of your organization, <strong>even when the app is closed or not in use</strong>, while a trip is running.</p>
      <ul className="plain">
        <li>It begins only when the driver presses Start on a trip.</li>
        <li>Android shows a notification for the whole time.</li>
        <li>It stops when the driver presses End, or when the trip ends on arrival.</li>
        <li>Without internet the places are saved on the phone, and deleted there after the server has them.</li>
        <li>A driver can refuse or withdraw the permission in the settings of Android. The phone then cannot track a trip.</li>
      </ul>
      <p>Drivers who open a trip by a link share their place from the browser in the same way, for that one trip.</p>

      <h2 id="data-safety">What we collect, why, and for how long</h2>
      <Rows head={['Data', 'App', 'Why', 'Kept']} rows={DATA} />

      <h2>Permissions on your phone</h2>
      <Rows head={['Permission', 'What it is for']} rows={PERMISSIONS} />

      <h2>Who receives data</h2>
      <p>Inside your organization, each role sees only its part. <a href="/about#privacy">See who sees what</a>. Outside it, these companies work for us and receive only what they need:</p>
      <Rows head={['Company', 'What for']} rows={PARTNERS} />
      <p>When somebody opens a phone call, WhatsApp or Google Maps from the app, that service receives the number or the place that was pressed. We give data to an authority only when the law requires it.</p>

      <h2>How it is protected</h2>
      <p>Data travels encrypted (HTTPS). The server checks the role and the organization on each request. Photos and papers are in private storage. The login on the phone is kept in the protected storage of Android.</p>

      <h2>Children</h2>
      <p>Schools use Bahonix. An account for a pupil under 18 needs the consent of a parent or guardian, and the school asks for it. In most cases a parent’s own account is enough to see the bus. If you think that a child has an account without consent, tell us and we will delete it.</p>

      <h2>Your choices</h2>
      <p>You can ask to see, correct or delete your data. Your transport office can correct most of it at once. To delete, use <a href="/policies/delete-account">Delete your account</a>.</p>

      <h2>This website</h2>
      <p>The contact form sends us what you write in it, and we use it only to answer. This website sets no cookies and has no analytics. Cloudflare hosts it and, like every web host, sees the network address of visitors.</p>

      <h2>Changes</h2>
      <p>If we change this policy, the new date stands at the top. If a change affects how your location is used, we tell you in the app first.</p>
    </Policy>
  );
}
