import { useEffect, useState } from 'react';
import { api } from './api.js';
import { PRODUCT } from './brand.js';
import { taka } from './money.js';

const STEPS = [
  ['Add your main location', 'Your office, factory or campus. Every route starts or ends there.'],
  ['Draw routes and add buses', 'Put stops on the map and give each driver a login.'],
  ['Share one code', 'Riders enter the code, you let them in, and they see their bus.'],
  ['Drivers press Start', 'The phone keeps sending, and saves positions when the internet drops.'],
];

/** What a visitor sees first. onStart: they want to try it. */
export default function Landing({ onLogin, onStart }) {
  const [plan, setPlan] = useState({ pricePerBus: 400, trialDays: 30 });
  useEffect(() => { api('/config').then((c) => c.pricePerBus && setPlan(c)).catch(() => {}); }, []);
  const price = taka(plan.pricePerBus);
  return (
    <div className="landing">
      <header className="wrap"><img src="/icon.svg" alt="" width="36" height="36" /><strong>{PRODUCT}</strong><span className="grow" /><button className="ghost" onClick={onLogin}>Log in</button><button className="wide-only" onClick={onStart}>Start free trial</button></header>
      <section className="hero"><div className="wrap">
        <div>
          <h1>Everyone sees where the office bus is</h1>
          <p>The driver's phone sends the location. No tracker to buy and no wiring. Works for companies, academies and schools.</p>
          <div className="cta"><button className="go" onClick={onStart}>Try free for {plan.trialDays} days</button><span>Then {price} per bus each month</span></div>
        </div>
        <figure aria-label="Example of what a rider sees">
          <strong>Your bus, Uttara route</strong><b>6 min</b><span>until Khilkhet stop. Leave your house now.</span>
          <div className="mini-line" aria-hidden="true"><i className="past" /><i className="past" /><i className="bus" /><i /><i /><i /></div>
          <div className="mini-ends"><small>Uttara</small><small>Factory</small></div>
        </figure>
      </div></section>
      <section className="wrap how"><h2>From sign up to first live trip</h2><ol>{STEPS.map(([t, d]) => <li key={t}><strong>{t}</strong><span>{d}</span></li>)}</ol></section>
      <section className="price"><div className="wrap"><div><h2>{price} per bus, each month</h2><p>Riders are not counted. 5 buses cost {taka(plan.pricePerBus * 5)}. Pay by bKash, Nagad or bank. No setup fee.</p></div><button onClick={onStart}>Start free trial</button></div></section>
    </div>
  );
}
