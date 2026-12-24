// The address where people open Routewell: where links in emails (confirm the account, choose a new password) lead.
// Each server says its own. It is never taken from a request's Host header: anyone can send a false one, and a
// password reset link would then lead to their site.

/**
 * PUBLIC_URL when set, else the address Render gives the service (RENDER_EXTERNAL_URL), else null.
 * Only http(s); a path or a slash at the end is dropped, so links are `${site}/`.
 */
export function siteOf(env = process.env) {
  const given = String(env.PUBLIC_URL || env.RENDER_EXTERNAL_URL || '').trim();
  if (!given) return null;
  let url;
  try { url = new URL(given); } catch { throw new Error(`PUBLIC_URL is not an address: ${given}`); }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error(`PUBLIC_URL must start with https:// (now ${given})`);
  return url.origin;
}

export const SITE = siteOf();
if (!SITE && process.env.NODE_ENV === 'production') {
  console.warn('[site] PUBLIC_URL is not set: links in emails go to the address of the page that asked for them. Set PUBLIC_URL to this server\'s https address.');
}
