import type { MetadataRoute } from 'next';
import { DETAILS, KINDS } from '@/content/details';
import { POSTS } from '@/content/posts';
import { absolute, POLICY_DATE } from '@/lib/site';

const PAGES = ['/services', '/solutions', '/industries', '/features', '/apps', '/live-demo', '/how-it-works', '/why-routewell', '/about', '/pricing', '/faq', '/blog', '/contact', ...KINDS.flatMap((k) => DETAILS[k].map((d) => `/${k}/${d.slug}`))];
const POLICIES = ['/policies/privacy', '/policies/terms', '/policies/delete-account'];

export const dynamic = 'force-static'; // a file, made while building

export default function sitemap(): MetadataRoute.Sitemap {
  const languages = { en: absolute('/'), bn: absolute('/bn') };
  return [
    { url: absolute('/'), alternates: { languages } },
    { url: absolute('/bn'), alternates: { languages } },
    ...[...PAGES, ...(POLICY_DATE ? POLICIES : [])].map((path) => ({ url: absolute(path) })),
    ...POSTS.map((p) => ({ url: absolute(`/blog/${p.slug}`), lastModified: p.date })),
  ];
}
