/** Sends what somebody wrote in a form to the address in LEAD_WEBHOOK_URL. `text` is the line a chat app shows. */
export async function deliver(data: object, text: string): Promise<boolean> {
  try {
    const url = process.env.LEAD_WEBHOOK_URL;
    if (!url) throw new Error('LEAD_WEBHOOK_URL is not set');
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...data, text, at: new Date().toISOString() }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`the webhook answered ${res.status}`);
    return true;
  } catch (e) {
    console.error('[form] not delivered:', e instanceof Error ? e.message : e); // without the person's details
    return false;
  }
}
