'use client';
import { useSearchParams } from 'next/navigation';
import { useActionState } from 'react';
import { Field, Trap } from '@/components/Field';
import type { Lang } from '@/lib/country';
import { type Errors, type Lead, readLead, type Topic, topicOf, TOPICS } from '@/lib/lead';
import { send } from '@/lib/send';

type LeadState = { status: 'idle' | 'sent' | 'invalid' | 'failed'; errors: Errors<Lead>; lead?: Lead };
const T = {
  en: {
    sent: 'Request sent', thanks: 'We have your number and will contact you.', what: 'How can we help?', topics: TOPICS, name: 'Your name', organization: 'Organization', phone: 'Mobile number', call: 'We call or message this number.', buses: 'Number of vehicles (optional)', message: 'Message (optional)', when: 'For a demo, add the day and time that suit you.',
    failed: 'Your request was not sent. What you wrote is still here. Try again in a minute.', invalid: 'Correct the marked fields and send again.', busy: 'Sending…', send: 'Send request', use: 'We use these details only to answer you.', policy: 'Privacy policy', errors: undefined,
  },
  bn: {
    sent: 'অনুরোধ পাঠানো হয়েছে', thanks: 'আপনার নম্বর পেয়েছি, আমরা যোগাযোগ করব।', what: 'কীভাবে সাহায্য করতে পারি?', topics: { demo: 'ডেমোর অনুরোধ', trial: 'ফ্রি ট্রায়াল শুরু', question: 'প্রশ্ন করুন' }, name: 'আপনার নাম', organization: 'প্রতিষ্ঠান', phone: 'মোবাইল নম্বর', call: 'এই নম্বরে কল বা মেসেজ করব।', buses: 'গাড়ির সংখ্যা (ঐচ্ছিক)', message: 'বার্তা (ঐচ্ছিক)', when: 'ডেমোর জন্য সুবিধাজনক দিন ও সময় লিখুন।',
    failed: 'অনুরোধ পাঠানো যায়নি। আপনার লেখা এখানেই আছে। এক মিনিট পরে আবার চেষ্টা করুন।', invalid: 'চিহ্নিত ঘরগুলো ঠিক করে আবার পাঠান।', busy: 'পাঠানো হচ্ছে…', send: 'অনুরোধ পাঠান', use: 'তথ্যগুলো শুধু আপনাকে উত্তর দিতে ব্যবহার হয়।', policy: 'গোপনীয়তা নীতি', errors: { name: 'আপনার নাম লিখুন।', organization: 'প্রতিষ্ঠানের নাম লিখুন।', phone: '01712345678-এর মতো মোবাইল নম্বর লিখুন, অথবা + ও দেশের কোড দিয়ে শুরু করুন।' } as Errors<Lead>,
  },
};
const IDLE: LeadState = { status: 'idle', errors: {} };

async function sendLead(_: LeadState, form: FormData): Promise<LeadState> {
  const { lead, errors } = readLead(form);
  if (Object.keys(errors).length) return { status: 'invalid', errors, lead };
  return (await send('lead', form)) ? { status: 'sent', errors: {} } : { status: 'failed', errors: {}, lead };
}

/** `?for=trial` in the address chooses what the form asks for first. */
export const LeadFormFromUrl = ({ lang }: { lang: Lang }) => <LeadForm lang={lang} topic={topicOf(useSearchParams().get('for'))} />;

export function LeadForm({ topic, lang }: { topic: Topic; lang: Lang }) {
  const t = T[lang];
  const [{ status, errors, lead }, action, busy] = useActionState(sendLead, IDLE);
  const wrong = (key: keyof Lead) => errors[key] && (t.errors?.[key] ?? errors[key]);
  if (status === 'sent') return <div className="done" role="status"><h2>{t.sent}</h2><p>{t.thanks}</p></div>;
  return (
    <form className="form" action={action} noValidate>
      <fieldset className="choice">
        <legend>{t.what}</legend>
        {Object.entries(t.topics).map(([value, label]) => (
          <label key={value}><input type="radio" name="topic" value={value} defaultChecked={value === (lead?.topic ?? topic)} />{label}</label>
        ))}
      </fieldset>
      <Field name="name" label={t.name} autoComplete="name" required defaultValue={lead?.name} error={wrong('name')} />
      <Field name="organization" label={t.organization} autoComplete="organization" required defaultValue={lead?.organization} error={wrong('organization')} />
      <Field name="phone" label={t.phone} type="tel" autoComplete="tel" required defaultValue={lead?.phone} error={wrong('phone')} hint={t.call} />
      <Field name="buses" label={t.buses} optional inputMode="numeric" autoComplete="off" defaultValue={lead?.buses} />
      <div className="field">
        <label htmlFor="message">{t.message}</label>
        <textarea id="message" name="message" rows={4} defaultValue={lead?.message} aria-describedby="message-more" />
        <p className="hint" id="message-more">{t.when}</p>
      </div>
      <Trap />
      {status === 'failed' && <p className="error" role="alert">{t.failed}</p>}
      {status === 'invalid' && <p className="error" role="alert">{t.invalid}</p>}
      <button className="button" disabled={busy}>{busy ? t.busy : t.send}</button>
      <p className="hint">{t.use} <a href="/policies/privacy">{t.policy}</a></p>
    </form>
  );
}
