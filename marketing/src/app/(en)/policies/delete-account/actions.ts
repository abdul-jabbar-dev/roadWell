'use server';
import { deliver } from '@/lib/deliver';
import { type Deletion, type Errors, readDeletion } from '@/lib/lead';

export type DeleteState = { status: 'idle' | 'sent' | 'invalid' | 'failed'; errors: Errors<Deletion>; ask?: Deletion };

export async function askDeletion(_: DeleteState, form: FormData): Promise<DeleteState> {
  if (form.get('website')) return { status: 'sent', errors: {} };
  const { ask, errors } = readDeletion(form);
  if (Object.keys(errors).length) return { status: 'invalid', errors, ask };
  const ok = await deliver({ kind: 'delete', ...ask }, `Routewell, DELETE ${ask.scope === 'data' ? 'some data' : 'the account'} of ${ask.email}, organization: ${ask.organization || 'not said'}. ${ask.message}`);
  return ok ? { status: 'sent', errors: {} } : { status: 'failed', errors: {}, ask };
}
