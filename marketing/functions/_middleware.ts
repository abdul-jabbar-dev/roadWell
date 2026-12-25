/** Cloudflare Pages runs this before it sends a page: the same address answers in the language of the visitor's country. */
import { byCountry } from '../src/lib/country.ts';

type Context = { request: Request; env: { ASSETS: { fetch(r: Request): Promise<Response> } }; next(): Promise<Response> };
export const onRequest = ({ request, env, next }: Context) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') return next();
  const url = new URL(request.url);
  return byCountry(request, request.headers.get('cf-ipcountry'), (path) => (path === url.pathname ? next() : env.ASSETS.fetch(new Request(new URL(path, url), request))));
};
