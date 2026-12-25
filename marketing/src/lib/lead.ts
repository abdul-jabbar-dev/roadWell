/** What people send us through the forms of this site, checked. */
export const TOPICS = { demo: 'Request a demo', trial: 'Start the free trial', question: 'Ask a question' } as const;
export type Topic = keyof typeof TOPICS;
export const topicOf = (value: unknown): Topic => (typeof value === 'string' && Object.hasOwn(TOPICS, value) ? (value as Topic) : 'demo');

export type Lead = { topic: Topic; name: string; organization: string; phone: string; buses: string; message: string };
export type Deletion = { email: string; organization: string; scope: 'account' | 'data'; message: string };
export type Errors<T> = Partial<Record<keyof T, string>>;

const text = (form: FormData, key: string, max: number) => String(form.get(key) ?? '').trim().slice(0, max);

/** 01712345678, +880 1712-345678 and foreign numbers with a country code. */
export function normalPhone(input: string): string | null {
  const digits = input.replace(/[\s().-]/g, '');
  if (/^01[3-9]\d{8}$/.test(digits)) return `+88${digits}`;
  if (/^(\+?88)01[3-9]\d{8}$/.test(digits)) return `+${digits.replace('+', '')}`;
  if (/^\+(?!880)[1-9]\d{7,14}$/.test(digits)) return digits;
  return null;
}

export function readLead(form: FormData): { lead: Lead; errors: Errors<Lead> } {
  const lead: Lead = {
    topic: topicOf(form.get('topic')),
    name: text(form, 'name', 100),
    organization: text(form, 'organization', 120),
    phone: text(form, 'phone', 30),
    buses: text(form, 'buses', 20),
    message: text(form, 'message', 2000),
  };
  const errors: Errors<Lead> = {};
  if (lead.name.length < 2) errors.name = 'Write your name, so we know who to ask for.';
  if (lead.organization.length < 2) errors.organization = 'Write the name of your company, school or campus.';
  const phone = normalPhone(lead.phone);
  if (!phone) errors.phone = 'Write a mobile number like 01712345678, or start with + and your country code.';
  else lead.phone = phone;
  return { lead, errors };
}

export function readDeletion(form: FormData): { ask: Deletion; errors: Errors<Deletion> } {
  const ask: Deletion = {
    email: text(form, 'email', 200),
    organization: text(form, 'organization', 120),
    scope: form.get('scope') === 'data' ? 'data' : 'account',
    message: text(form, 'message', 2000),
  };
  const errors: Errors<Deletion> = {};
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ask.email)) errors.email = 'Write the email address you log in with.';
  if (ask.scope === 'data' && ask.message.length < 3) errors.message = 'Write which data we should delete.';
  return { ask, errors };
}
