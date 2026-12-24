// The link of a route that is not shown to everybody: https://…/#route/<code>. It waits here until somebody has logged in.
import { SERVER } from './api.js';

const KEY = 'routewell.routeLink';
export const routeLinkOf = (code) => `${SERVER || window.location.origin}/#route/${code}`;
export const linkedCode = () => localStorage.getItem(KEY);
export const forgetLinked = () => localStorage.removeItem(KEY);
/** Takes the code out of the address, so that a reload or a page of the admin does not meet it again. */
export function takeRouteLink() {
  const code = /^#\/?route\/([a-z0-9]{8})\/?$/i.exec(window.location.hash)?.[1].toUpperCase();
  if (!code) return false;
  localStorage.setItem(KEY, code);
  window.history.replaceState(null, '', window.location.pathname);
  return true;
}
