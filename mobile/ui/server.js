// A pretend server for the tests of the screens. `routes`: [method, path or RegExp, body or (req) => body, status].
// What a test adds with `on()` is answered first. Every request is written down in `asked`.
const routes = [], asked = [];
export const on = (method, path, body, status = 200) => routes.unshift([method, path, body, status]);
export const clear = () => { routes.length = 0; asked.length = 0; };
export { asked };
const json = (status, body) => ({ status, headers: { get: (k) => (k === 'etag' ? null : null) }, text: async () => (body === undefined ? '' : JSON.stringify(body)) });
export async function answer(url, { method = 'GET', body } = {}) {
  const path = String(url).replace(/^https?:\/\/[^/]+/, '').replace(/^\/api/, '');
  const req = { method, path, body: body ? JSON.parse(body) : undefined };
  asked.push(req);
  for (const [m, p, b, s] of routes) {
    if (m !== method) continue;
    const bare = path.split('?')[0];
    if (typeof p === 'string' ? p === bare || p === path : p.test(path)) return json(s, typeof b === 'function' ? b(req) : b);
  }
  return json(404, { error: `No pretend answer for ${method} ${path}` });
}
