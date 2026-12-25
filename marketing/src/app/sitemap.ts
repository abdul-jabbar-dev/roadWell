import type { MetadataRoute } from 'next';
import { INDUSTRIES } from '@/content/industries';
import { POSTS } from '@/content/posts';
import { banglaPath } from '@/lib/meta';
import { absolute, POLICY_DATE } from '@/lib/site';

const BOTH = ['/', '/platform', '/industries', ...INDUSTRIES.en.map((i) => `/industries/${i.slug}`), '/pricing', '/about', '/contact'];
const POLICIES = ['/policies/privacy', '/policies/terms', '/policies/delete-account'];

export const dynamic = 'force-static'; // a file, made while building

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...BOTH.flatMap((path) => {
      const alternates = { languages: { en: absolute(path), bn: absolute(banglaPath(path)) } };
      return [{ url: absolute(path), alternates }, { url: absolute(banglaPath(path)), alternates }];
    }),
    ...['/blog', ...(POLICY_DATE ? POLICIES : [])].map((path) => ({ url: absolute(path) })),
    ...POSTS.map((p) => ({ url: absolute(`/blog/${p.slug}`), lastModified: p.date })),
  ];
}
