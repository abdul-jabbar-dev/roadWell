import type { Metadata } from 'next';
import { MOTTO, NAME, SITE_URL } from './site';

type Page = { title: string; description: string; path: string; bangla?: boolean; home?: boolean; hidden?: boolean };

/** Pages that exist in both languages, so that search engines show each reader the right one. */
const LANGUAGES = { en: '/', bn: '/bn', 'x-default': '/' };

/** Everything a search engine or a shared link needs to know about one page. */
export function pageMeta({ title, description, path, bangla, home, hidden }: Page): Metadata {
  const full = title.includes(NAME) ? title : `${title} | ${NAME}`;
  return {
    metadataBase: new URL(SITE_URL),
    title: full,
    description,
    alternates: { canonical: path, ...(home && { languages: LANGUAGES }) },
    ...(hidden && { robots: { index: false } }),
    openGraph: {
      type: 'website',
      siteName: NAME,
      url: path,
      title: full,
      description,
      locale: bangla ? 'bn_BD' : 'en_US',
      images: [{ url: '/og.png', width: 1200, height: 630, alt: `${NAME}. ${MOTTO}` }],
    },
    twitter: { card: 'summary_large_image' },
    verification: { google: process.env.GOOGLE_SITE_VERIFICATION || undefined },
  };
}
