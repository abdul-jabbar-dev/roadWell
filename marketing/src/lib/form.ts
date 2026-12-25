/** The one part of the site that runs on a server: takes a form, checks it, and passes it on. */
import { type Deletion, type Lead, readDeletion, readLead, TOPICS } from './lead.ts';

const leadLine = (l: Lead) => `Routewell, ${TOPICS[l.topic].toLowerCase()}: ${l.name}, ${l.organization}, ${l.phone}, buses: ${l.buses || 'not said'}. ${l.message}`;
const deletionLine = (d: Deletion) => `Routewell, DELETE ${d.scope === 'data' ? 'some data' : 'the account'} of ${d.email}, organization: ${d.organization || 'not said'}. ${d.message}`;

function read(form: FormData) {
  if (form.get('kind') === 'delete') {
    const { ask, errors } = readDeletion(form);
    return { errors, data: { kind: 'delete', ...ask }, text: deletionLine(ask) };
  }
  const { lead, errors } = readLead(form);
  return { errors, data: { kind: 'lead', ...lead }, text: leadLine(lead) };
}

const answer = (status: number) => new Response(null, { status });

/** `webhook` gets the request as JSON; `text` in it is the line a chat app shows. 204 means that it arrived. */
export async function takeForm(request: Request, webhook: string | undefined): Promise<Response> {
  if (request.headers.get('origin') !== new URL(request.url).origin) return answer(403);
  const form = await request.formData().catch(() => null);
  if (!form) return answer(400);
  if (form.get('website')) return answer(204); // a program: it is told that all went well
  const { errors, data, text } = read(form);
  if (Object.keys(errors).length) return answer(422);
  try {
    if (!webhook) throw new Error('LEAD_WEBHOOK_URL is not set');
    const res = await fetch(webhook, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...data, text, at: new Date().toISOString() }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`the webhook answered ${res.status}`);
    return answer(204);
  } catch (e) {
    console.error('[form] not delivered:', e instanceof Error ? e.message : e); // without the person's details
    return answer(502);
  }
}
