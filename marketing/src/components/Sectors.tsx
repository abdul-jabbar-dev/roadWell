import { INDUSTRIES } from '@/content/industries';
import type { Lang } from '@/lib/country';

export const Sectors = ({ lang }: { lang: Lang }) => (
  <ul className="sectors">{INDUSTRIES[lang].map((i) => <li key={i.slug}><h3><a href={`/industries/${i.slug}`}>{i.name}</a></h3><p>{i.teaser}</p></li>)}</ul>
);
