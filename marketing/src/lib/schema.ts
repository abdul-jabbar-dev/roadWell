/** Structured data (schema.org) for search engines. Only what the page itself also says. */
import type { Qa } from '@/content/faq';
import { BASE_BUSES, BASE_PRICE, BRANCHES, EXTRA_BUS, TRIAL_DAYS } from './pricing';
import { absolute, EMAIL, NAME, SITE_URL } from './site';

const ORG = `${SITE_URL}/#organization`;

export const organization = {
  '@type': 'Organization',
  '@id': ORG,
  name: NAME,
  url: SITE_URL,
  logo: absolute('/icon-512.png'),
  areaServed: 'BD',
  ...(EMAIL && { email: EMAIL }),
};

export const website = { '@type': 'WebSite', '@id': `${SITE_URL}/#website`, url: SITE_URL, name: NAME, publisher: { '@id': ORG }, inLanguage: ['en', 'bn'] };

export const software = {
  '@type': 'SoftwareApplication',
  '@id': `${SITE_URL}/#software`,
  name: NAME,
  applicationCategory: 'BusinessApplication',
  applicationSubCategory: 'Transport management software',
  operatingSystem: 'Android, Web',
  url: SITE_URL,
  description: 'Transport management software for live tracking, scheduling, drivers, goods and cost, with apps for passengers, drivers and the office.',
  publisher: { '@id': ORG },
  offers: {
    '@type': 'Offer',
    price: BASE_PRICE,
    priceCurrency: 'BDT',
    description: `Per month with ${BASE_BUSES} vehicles and ${BRANCHES} branches, after ${TRIAL_DAYS} free days. Each extra vehicle is ${EXTRA_BUS} BDT a month.`,
    priceSpecification: { '@type': 'UnitPriceSpecification', price: BASE_PRICE, priceCurrency: 'BDT', unitText: 'month', billingDuration: 'P1M' },
  },
};

export const faqPage = (items: Qa[]) => ({
  '@type': 'FAQPage',
  mainEntity: items.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
});

export const service = (d: { name: string; description: string; path: string }) => ({
  '@type': 'Service', name: d.name, description: d.description, url: absolute(d.path), serviceType: d.name, areaServed: 'BD', provider: { '@id': ORG },
});

export const article = (p: { title: string; description: string; path: string; date: string }) => ({
  '@type': 'BlogPosting', headline: p.title, description: p.description, datePublished: p.date, mainEntityOfPage: absolute(p.path), image: absolute('/og.png'),
  author: { '@id': ORG }, publisher: { '@id': ORG }, inLanguage: 'en',
});

export const breadcrumb = (trail: { name: string; path: string }[]) => ({
  '@type': 'BreadcrumbList',
  itemListElement: [{ name: 'Home', path: '/' }, ...trail].map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.name, item: absolute(t.path) })),
});
