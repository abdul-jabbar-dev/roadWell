// A customer sent a payment receipt: tell the owner by email, with the picture. The email is sent by the owner's own
// Google script (docs/payment-mail.gs) at PAYMENT_WEBHOOK_URL. Without it, or when it fails, the receipt still waits
// in the list of customers, so the customer is never stopped by it.
export function mailReceipt({ organization, transactionId, type, bytes }) {
  const url = process.env.PAYMENT_WEBHOOK_URL;
  if (!url) return;
  fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ organization, transactionId, type, file: bytes.toString('base64') }), signal: AbortSignal.timeout(20_000) })
    .then((r) => { if (!r.ok) console.error('[paymail]', r.status); })
    .catch((e) => console.error('[paymail]', e.message));
}
