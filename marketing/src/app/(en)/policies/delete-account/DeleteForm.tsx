'use client';
import { useActionState } from 'react';
import { Field, Trap } from '@/components/Field';
import { type Deletion, type Errors, readDeletion } from '@/lib/lead';
import { send } from '@/lib/send';

type DeleteState = { status: 'idle' | 'sent' | 'invalid' | 'failed'; errors: Errors<Deletion>; ask?: Deletion };
const IDLE: DeleteState = { status: 'idle', errors: {} };

async function askDeletion(_: DeleteState, form: FormData): Promise<DeleteState> {
  const { ask, errors } = readDeletion(form);
  if (Object.keys(errors).length) return { status: 'invalid', errors, ask };
  return (await send('delete', form)) ? { status: 'sent', errors: {} } : { status: 'failed', errors: {}, ask };
}

export function DeleteForm() {
  const [{ status, errors, ask }, action, busy] = useActionState(askDeletion, IDLE);
  if (status === 'sent') {
    return <div className="done" role="status"><h2>Request sent</h2><p>We will write to your email address to make sure that it is you. After you answer, we delete.</p></div>;
  }
  return (
    <form className="form" action={action} noValidate>
      <fieldset className="choice">
        <legend>What should we delete?</legend>
        <label><input type="radio" name="scope" value="account" defaultChecked={ask?.scope !== 'data'} />My account and its data</label>
        <label><input type="radio" name="scope" value="data" defaultChecked={ask?.scope === 'data'} />Only some data, and keep my account</label>
      </fieldset>
      <Field name="email" label="Email address you log in with" type="email" autoComplete="email" required defaultValue={ask?.email} error={errors.email} />
      <Field name="organization" label="Your company, school or campus" autoComplete="organization" defaultValue={ask?.organization} />
      <div className="field">
        <label htmlFor="message">Which data, or anything we should know (optional)</label>
        <textarea id="message" name="message" rows={3} defaultValue={ask?.message} aria-invalid={errors.message ? true : undefined} aria-describedby={errors.message ? 'message-more' : undefined} />
        {errors.message && <p className="error" id="message-more">{errors.message}</p>}
      </div>
      <Trap />
      {status === 'failed' && <p className="error" role="alert">Your request was not sent. What you wrote is still here. Try again in a minute.</p>}
      {status === 'invalid' && <p className="error" role="alert">Correct the marked fields and send again.</p>}
      <button className="button" disabled={busy}>{busy ? 'Sending…' : 'Ask to delete'}</button>
    </form>
  );
}
