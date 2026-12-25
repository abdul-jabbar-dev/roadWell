import type { MetadataRoute } from 'next';
import { POSTS } from '@/content/posts';
import { absolute, POLICY_DATE } from '@/lib/site';

const PAGES = ['/how-it-works', '/features', '/solutions', '/pricing', '/blog', '/contact'];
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
