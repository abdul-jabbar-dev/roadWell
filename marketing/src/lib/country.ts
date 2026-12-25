/** Which language a visitor gets at the same address: Bangla from Bangladesh, English from elsewhere, unless they chose one. */
export type Lang = 'en' | 'bn';
const COOKIE = 'lang';
/** The pages that exist in both languages. The Bangla files lie under /bn. */
const BOTH = /^\/(?:platform|industries(?:\/[a-z-]+)?|pricing|about|contact)?$/;
const keep = (lang: Lang) => `${COOKIE}=${lang}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;

export function answerFor(url: URL, country: string | null | undefined, cookies: string | null): { go?: string; file?: string; cookie?: string } {
  const asked = url.searchParams.get(COOKIE), path = url.pathname, bangla = path === '/bn' || path.startsWith('/bn/');
  if (asked === 'en' || asked === 'bn') {
    const rest = new URLSearchParams(url.searchParams);
    rest.delete(COOKIE);
    const same = (bangla ? path.slice(3) || '/' : path).replace(/^\/{2,}/, '/');
    const plain = asked === 'en' || BOTH.test(same) ? same : '/'; // the blog and the policies are in English only
    return { go: `${plain}${rest.size ? `?${rest}` : ''}`, cookie: keep(asked) };
  }
  if (bangla) return { cookie: keep('bn') }; // came from a search in Bangla: the links stay in Bangla
  if (!BOTH.test(path)) return {};
  const chosen = cookies?.match(/(?:^|;\s*)lang=(en|bn)(?:;|$)/)?.[1];
  return { file: (chosen ?? (country === 'BD' ? 'bn' : 'en')) === 'bn' ? `/bn${path === '/' ? '' : path}` : path };
}

/** The answer for one request. `read` gets a file of the site. */
export async function byCountry(request: Request, country: string | null | undefined, read: (path: string) => Response | Promise<Response>): Promise<Response> {
  const url = new URL(request.url), a = answerFor(url, country, request.headers.get('cookie'));
  if (a.go) return new Response(null, { status: 302, headers: { Location: a.go, 'Set-Cookie': a.cookie!, 'Cache-Control': 'no-store' } });
  const found = await read(a.file ?? url.pathname);
  if (!a.file && !a.cookie) return found;
  const headers = new Headers(found.headers);
  headers.set('Cache-Control', 'private, no-cache'); // the next visitor may be from another country
  headers.append('Vary', 'Cookie');
  if (a.cookie) headers.append('Set-Cookie', a.cookie);
  return new Response(found.body, { status: found.status, headers });
}
