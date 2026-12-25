/** Sends a form from the browser to functions/api/form.ts. False when it did not arrive. */
export async function send(kind: 'lead' | 'delete', form: FormData): Promise<boolean> {
  form.set('kind', kind);
  try {
    return (await fetch('/api/form', { method: 'POST', body: form, signal: AbortSignal.timeout(15000) })).ok;
  } catch {
    return false;
  }
}
