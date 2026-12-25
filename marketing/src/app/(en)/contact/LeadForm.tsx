'use client';
import { useSearchParams } from 'next/navigation';
import { useActionState } from 'react';
import { Field, Trap } from '@/components/Field';
import { type Errors, type Lead, readLead, type Topic, topicOf, TOPICS } from '@/lib/lead';
import { send } from '@/lib/send';

type LeadState = { status: 'idle' | 'sent' | 'invalid' | 'failed'; errors: Errors<Lead>; lead?: Lead };
const IDLE: LeadState = { status: 'idle', errors: {} };

async function sendLead(_: LeadState, form: FormData): Promise<LeadState> {
  const { lead, errors } = readLead(form);
  if (Object.keys(errors).length) return { status: 'invalid', errors, lead };
  return (await send('lead', form)) ? { status: 'sent', errors: {} } : { status: 'failed', errors: {}, lead };
}

/** `?for=trial` in the address chooses what the form asks for first. */
export const LeadFormFromUrl = () => <LeadForm topic={topicOf(useSearchParams().get('for'))} />;

export function LeadForm({ topic }: { topic: Topic }) {
  const [{ status, errors, lead }, action, busy] = useActionState(sendLead, IDLE);
  if (status === 'sent') {
    return <div className="done" role="status"><h2>Request sent</h2><p>We have your number and will contact you about your buses.</p></div>;
  }
  return (
    <form className="form" action={action} noValidate>
      <fieldset className="choice">
        <legend>What would you like to do?</legend>
        {Object.entries(TOPICS).map(([value, label]) => (
          <label key={value}><input type="radio" name="topic" value={value} defaultChecked={value === (lead?.topic ?? topic)} />{label}</label>
        ))}
      </fieldset>
      <Field name="name" label="Your name" autoComplete="name" required defaultValue={lead?.name} error={errors.name} />
      <Field name="organization" label="Company, school or campus" autoComplete="organization" required defaultValue={lead?.organization} error={errors.organization} />
      <Field name="phone" label="Mobile number" type="tel" autoComplete="tel" required defaultValue={lead?.phone} error={errors.phone} hint="We call or message this number." />
      <Field name="buses" label="Number of buses" inputMode="numeric" autoComplete="off" defaultValue={lead?.buses} />
      <div className="field">
        <label htmlFor="message">Your message (optional)</label>
        <textarea id="message" name="message" rows={4} defaultValue={lead?.message} aria-describedby="message-more" />
        <p className="hint" id="message-more">For a demo, write which day and time suit you.</p>
      </div>
      <Trap />
      {status === 'failed' && <p className="error" role="alert">Your request was not sent. What you wrote is still here. Try again in a minute.</p>}
      {status === 'invalid' && <p className="error" role="alert">Correct the marked fields and send again.</p>}
      <button className="button" disabled={busy}>{busy ? 'Sending…' : 'Send request'}</button>
      <p className="hint">We use these details only to answer you. <a href="/policies/privacy">Privacy policy</a></p>
    </form>
  );
}
