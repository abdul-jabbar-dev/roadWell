import { notFound } from 'next/navigation';
import { JsonLd } from '@/components/JsonLd';
import { Answers, Closing, DemoButtons, Figures, PageHead, StartButton } from '@/components/parts';
import { Screen } from '@/components/Screen';
import { Sectors } from '@/components/Sectors';
import { INDUSTRIES } from '@/content/industries';
import { SCREENS } from '@/content/screens';
import type { Lang } from '@/lib/country';
import { pageMeta } from '@/lib/meta';
import { OFFER } from '@/lib/pricing';
import { organization, service } from '@/lib/schema';

const T = {
  en: { name: 'Industries', h1: 'Transport management by industry', lead: 'The platform is the same. The priorities, rules and reports follow your sector.', figures: 'Key figures', offer: 'Price in the launch offer.', needs: 'What the sector needs, and how we meet it', use: 'In daily use', full: 'See the full platform' },
  bn: { name: 'ইন্ডাস্ট্রি', h1: 'ইন্ডাস্ট্রি অনুযায়ী পরিবহন ব্যবস্থাপনা', lead: 'প্ল্যাটফর্ম একটাই। অগ্রাধিকার, নিয়ম ও রিপোর্ট আপনার খাত অনুযায়ী।', figures: 'মূল সংখ্যা', offer: 'লঞ্চিং অফারের মূল্য।', needs: 'এই খাতের প্রয়োজন ও আমাদের সমাধান', use: 'প্রতিদিনের ব্যবহারে', full: 'পুরো প্ল্যাটফর্ম দেখুন' },
};

export function Industries({ lang }: { lang: Lang }) {
  const t = T[lang];
  return (
    <>
      <PageHead h1={t.h1} lead={t.lead} trail={[{ name: t.name, path: '/industries' }]} />
      <section className="section wrap"><h2 className="sr-only">{t.name}</h2><Sectors lang={lang} /></section>
      <Closing lang={lang} />
    </>
  );
}

export type SlugProps = { params: Promise<{ slug: string }> };
export const slugs = () => INDUSTRIES.en.map(({ slug }) => ({ slug }));
const find = async (lang: Lang, { params }: SlugProps) => { const { slug } = await params; return INDUSTRIES[lang].find((i) => i.slug === slug); };

export async function industryMeta(lang: Lang, props: SlugProps) {
  const i = await find(lang, props);
  return i ? pageMeta({ title: i.seo, description: i.description, path: `/industries/${i.slug}`, lang, both: true }) : {};
}

export async function Industry({ lang, ...props }: SlugProps & { lang: Lang }) {
  const i = await find(lang, props), t = T[lang];
  if (!i) notFound();
  const path = `/industries/${i.slug}`, screens = i.screens.map((s) => ({ ...s, screen: SCREENS[lang][s.id] }));
  const tall = screens.filter(({ screen }) => screen.src.height > screen.src.width).length;
  return (
    <>
      <PageHead h1={i.h1} lead={i.lead} trail={[{ name: t.name, path: '/industries' }, { name: i.name, path }]}>
        <div className="cta"><StartButton lang={lang} /><DemoButtons lang={lang} /></div>
      </PageHead>
      <section className="band green"><div className="wrap"><h2 className="sr-only">{t.figures}</h2><Figures items={i.figures} note={OFFER && t.offer} /></div></section>
      <section className="section wrap split">
        <div className="stay"><h2>{t.needs}</h2></div>
        <Answers rows={i.needs} />
      </section>
      <section className="section white"><div className="wrap">
        <h2>{t.use}</h2>
        <div className={`pair ${tall === 1 ? '' : tall ? 'phones' : 'wide'}`}>{screens.map((s) => <Screen key={s.id} screen={s.screen} text={s.text} />)}</div>
        <p className="more"><a href="/platform">{t.full}</a></p>
      </div></section>
      <Closing lang={lang} />
      <JsonLd graph={[organization, service({ name: i.name, description: i.description, path })]} />
    </>
  );
}
