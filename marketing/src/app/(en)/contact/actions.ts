'use server';
import { deliver } from '@/lib/deliver';
import { type Errors, type Lead, readLead, TOPICS } from '@/lib/lead';

export type LeadState = { status: 'idle' | 'sent' | 'invalid' | 'failed'; errors: Errors<Lead>; lead?: Lead };

export async function sendLead(_: LeadState, form: FormData): Promise<LeadState> {
  if (form.get('website')) return { status: 'sent', errors: {} }; // a program: it is told that all went well
  const { lead, errors } = readLead(form);
  if (Object.keys(errors).length) return { status: 'invalid', errors, lead };
  const ok = await deliver({ kind: 'lead', ...lead }, `Routewell, ${TOPICS[lead.topic].toLowerCase()}: ${lead.name}, ${lead.organization}, ${lead.phone}, buses: ${lead.buses || 'not said'}. ${lead.message}`);
  return ok ? { status: 'sent', errors: {} } : { status: 'failed', errors: {}, lead };
}
