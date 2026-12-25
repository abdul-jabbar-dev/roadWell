import type { Metadata } from 'next';
import type { Lang } from './country';
import { MOTTO, NAME, SITE_URL } from './site';

type Page = { title: string; description: string; path: string; lang?: Lang; both?: boolean; hidden?: boolean };

/** Where search engines find the Bangla text of a page. Visitors get it at the same address as the English one: see lib/country.ts. */
export const banglaPath = (path: string) => (path === '/' ? '/bn' : `/bn${path}`);

/** Everything a search engine or a shared link needs to know about one page. */
export function pageMeta({ title, description, path, lang = 'en', both, hidden }: Page): Metadata {
  const here = lang === 'bn' ? banglaPath(path) : path;
  const full = title.includes(NAME) ? title : `${title} | ${NAME}`;
  return {
    metadataBase: new URL(SITE_URL),
    title: full,
    description,
    alternates: { canonical: here, ...(both && { languages: { en: path, bn: banglaPath(path), 'x-default': path } }) },
    ...(hidden && { robots: { index: false } }),
    openGraph: {
      type: 'website',
      siteName: NAME,
      url: here,
      title: full,
      description,
      locale: lang === 'bn' ? 'bn_BD' : 'en_US',
      images: [{ url: '/og.png', width: 1200, height: 630, alt: `${NAME}. ${MOTTO}` }],
    },
    twitter: { card: 'summary_large_image' },
    verification: { google: process.env.GOOGLE_SITE_VERIFICATION || undefined },
  };
}
