// The private link of an instant trip: https://…/#go/<token>. What comes after # is never sent to a server or written in its log.
import { SERVER } from './api.js';

/** The token in the address, or null. A link that was cut off still opens the page, which then says that it does not work. */
export const linkToken = () => /^#\/?go\/(.+)$/.exec(window.location.hash)?.[1] ?? null;
export const linkOf = (token) => `${SERVER || window.location.origin}/#go/${token}`;

/** Talks to the server as the driver of this one trip, and never with somebody's login. */
export async function ask(token, path = '', body) {
  const res = await fetch(`${SERVER}/api/guest${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${encodeURIComponent(token)}` },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout?.(20_000),
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (res.ok && data) return data;
  throw Object.assign(new Error(data?.details?.length ? data.details.join(', ') : data?.error ?? 'The server did not answer. Try again.'), { status: res.status });
}
