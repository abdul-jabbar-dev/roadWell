import { serverUrl } from './server.js';
import { isRider } from './which.js';

const SOURCE = isRider ? 'student-app' : 'driver-app';

/** Best-effort error report to the server's /developer-log. Never throws or loops. */
const sentAt = new Map(); // message -> when it was last sent
let count = 0;
const MAX = 30;            // per app run: a broken screen must not send hundreds of reports
const SAME_MS = 10 * 60_000; // the same message again only after 10 minutes

export function reportError(message, detail = '', route = '') {
  const base = serverUrl();
  if (!base || !message) return;
  const key = String(message).slice(0, 200), now = Date.now();
  if (count >= MAX || now - (sentAt.get(key) ?? 0) < SAME_MS) return;
  sentAt.set(key, now); count++;
  fetch(`${base}/api/logs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      source: SOURCE,
      level: 'error',
      message: String(message).slice(0, 500),
      detail: String(detail).slice(0, 2000),
      route: String(route).slice(0, 200),
    }),
  }).catch(() => {});
}

let installed = false;
export function installErrorReporting() {
  if (installed) return;
  installed = true;
  const g = globalThis.ErrorUtils;
  if (g?.getGlobalHandler && g?.setGlobalHandler) {
    const prev = g.getGlobalHandler();
    g.setGlobalHandler((err, isFatal) => {
      reportError(err?.message || String(err), err?.stack || (isFatal ? 'fatal' : ''), 'global');
      prev?.(err, isFatal);
    });
  }
}
