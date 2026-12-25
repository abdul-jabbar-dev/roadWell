import { useEffect, useState } from 'react';
import { api } from './api.js';
import { PRODUCT } from './brand.js';
import { BILLING as W } from './billingWords.js';

const STEPS = [
  ['Add your main location', 'Your office, factory or campus. Every route starts or ends there.'],
  ['Draw routes and add buses', 'Put stops on the map and give each driver a login.'],
  ['Share one code', 'Riders enter the code, you let them in, and they see their bus.'],
  ['Drivers press Start', 'The phone keeps sending, and saves positions when the internet drops.'],
];

/** What a visitor sees first. onStart: they want to try it. */
export default function Landing({ onLogin, onStart, onRide }) {
  const [plan, setPlan] = useState(null); // the price list of the server; without it the page says no price
  useEffect(() => { api('/config').then((c) => c.plans && setPlan(c)).catch(() => {}); }, []);
  return (
    <div className="landing">
      <header className="wrap"><img src="/icon.svg" alt="" width="36" height="36" /><strong>{PRODUCT}</strong><span className="grow" /><button className="ghost" onClick={onLogin}>Log in</button><button className="wide-only" onClick={onStart}>Start free trial</button></header>
      <section className="hero"><div className="wrap">
        <div>
          <h1>Everyone sees where the office bus is</h1>
          <p>The driver's phone sends the location. No tracker to buy and no wiring. Works for companies, academies and schools.</p>
          <div className="cta"><button className="go" onClick={onStart}>{plan ? `Try free for ${plan.trialDays} days` : 'Try it free'}</button>{plan && <span>{W.then(plan.plans)}</span>}<button className="link" onClick={onRide}>I have a ride code</button></div>
        </div>
        <figure aria-label="Example of what a rider sees">
          <strong>Your bus, Uttara route</strong><b>6 min</b><span>until Khilkhet stop. Leave your house now.</span>
          <div className="mini-line" aria-hidden="true"><i className="past" /><i className="past" /><i className="bus" /><i /><i /><i /></div>
          <div className="mini-ends"><small>Uttara</small><small>Factory</small></div>
        </figure>
      </div></section>
      <section className="wrap how"><h2>From sign up to first live trip</h2><ol>{STEPS.map(([t, d]) => <li key={t}><strong>{t}</strong><span>{d}</span></li>)}</ol></section>
      <section className="price"><div className="wrap">{plan && <div><h2>{W.landing(plan.plans)}</h2><p>{W.landingMore(plan.plans)}</p></div>}<button onClick={onStart}>Start free trial</button></div></section>
    </div>
  );
}
