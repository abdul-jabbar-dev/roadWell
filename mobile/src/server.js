// One or more addresses, separated by commas. The first one that answers is used.
const built = (process.env.EXPO_PUBLIC_SERVER_URL ?? '').split(',').map((u) => u.trim().replace(/\/+$/, '')).filter(Boolean);
let url = built[0] || '';

export const serverUrl = () => url;

async function answers(address) {
  const stop = new AbortController();
  // A hosted server that was asleep can take most of a minute to wake; a local one answers at once or never.
  const timer = setTimeout(() => stop.abort(), address.startsWith('https://') ? 60_000 : 4000);
  try { return (await fetch(`${address}/healthz`, { signal: stop.signal })).ok; } catch { return false; } finally { clearTimeout(timer); }
}

/** Find the server: the current address, the built-in ones, and the USB cable on a test build. True when one answered. */
export async function findServer() {
  const local = built.some((u) => u.startsWith('http://'));
  const all = [...new Set([url, ...built, ...(local ? ['http://localhost:3000'] : [])])].filter(Boolean);
  const ok = await Promise.all(all.map(answers));
  const first = all[ok.indexOf(true)];
  if (first) url = first;
  return !!first;
}
