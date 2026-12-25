/** The pages of content/details.ts: a list of each kind, and one page for each entry. */
import Image, { type StaticImageData } from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DETAILS, type Item, type Kind, linksOf, linkTo, type ShotId } from '@/content/details';
import office from '@/images/admin-rail-desktop.webp';
import today from '@/images/admin-today-phone.webp';
import trips from '@/images/admin-trips-phone.webp';
import driver from '@/images/driverphone-live-phone.webp';
import driverReady from '@/images/driverphone-ready-phone.webp';
import rider from '@/images/rider-map-desktop.webp';
import { pageMeta } from '@/lib/meta';
import { faqPage, organization, service } from '@/lib/schema';
import { JsonLd } from './JsonLd';
import { Closing, DemoButtons, Faq, PageHead, StartButton } from './parts';

const SHOTS: Record<ShotId, { src: StaticImageData; wide?: boolean; alt: string }> = {
  office: { src: office, wide: true, alt: 'Office screen: a live map with three buses above a list of trips with driver, next stop, arrival time and status' },
  rider: { src: rider, wide: true, alt: 'Passenger screen: routes nearby with the minutes until the bus, and the bus on a map' },
  today: { src: today, alt: 'Manager’s phone: buses on the road, trips on time, and what needs attention' },
  trips: { src: trips, alt: 'Manager’s phone: a map with buses and today’s trips with their status' },
  driver: { src: driver, alt: 'Driver’s phone in Bangla: next stop, buttons for jam, breakdown and accident, and SOS' },
  driverReady: { src: driverReady, alt: 'Driver’s phone in Bangla: the next trip is ready, with a large start button' },
};
export const HUBS: Record<Kind, { name: string; more: string }> = {
  services: { name: 'Services', more: 'All services' },
  solutions: { name: 'Solutions', more: 'All problems we solve' },
  industries: { name: 'Industries', more: 'All industries' },
};

/** Links to pages, each with a line on what is there. */
export function Directory({ links }: { links: { href: string; name: string; teaser: string }[] }) {
  return <ul className="dir">{links.map((l) => <li key={l.href}><h3><Link href={l.href}>{l.name}</Link></h3><p>{l.teaser}</p></li>)}</ul>;
}
export const Points = ({ items }: { items: Item[] }) => (
  <ul className="points">{items.map((p) => <li key={p.title}><h3>{p.title}</h3><p>{p.text}</p></li>)}</ul>
);
export const Results = ({ title, items }: { title: string; items: Item[] }) => (
  <section className="section green"><div className="wrap"><h2>{title}</h2><Points items={items} /></div></section>
);
const RESULTS: Record<Kind, string> = { services: 'What your business gains', solutions: 'What changes for your business', industries: 'What each team gains' };

type Props = { params: Promise<{ slug: string }> };
/** What a route file of one kind exports. */
export const detailRoute = (kind: Kind) => {
  const find = async ({ params }: Props) => { const { slug } = await params; return DETAILS[kind].find((d) => d.slug === slug); };
  return {
    staticParams: () => DETAILS[kind].map(({ slug }) => ({ slug })),
    metadata: async (props: Props) => { const d = await find(props); return d ? pageMeta({ title: d.seo, description: d.description, path: `/${kind}/${d.slug}` }) : {}; },
    Page: async (props: Props) => {
      const d = await find(props);
      if (!d) notFound();
      const path = `/${kind}/${d.slug}`, shot = SHOTS[d.shot], hub = HUBS[kind];
      return (
        <>
          <PageHead h1={d.h1} lead={d.lead} trail={[{ name: hub.name, path: `/${kind}` }, { name: d.name, path }]}>
            <div className="cta"><StartButton /><DemoButtons /></div>
          </PageHead>
          <section className="section wrap split">
            <div><h2>{d.problem.title}</h2><p className="intro">{d.problem.text}</p></div>
            <ul className="signs">{d.problem.signs.map((s) => <li key={s}>{s}</li>)}</ul>
          </section>
          <section className="section white">
            <div className={`wrap offer-part ${shot.wide ? 'wide' : ''}`}>
              <h2>{d.points.title}</h2>
              <Image src={shot.src} alt={shot.alt} sizes={shot.wide ? '(min-width: 1360px) 1312px, 94vw' : '300px'} />
              <Points items={d.points.items} />
            </div>
          </section>
          <Results title={RESULTS[kind]} items={d.results} />
          <Faq items={d.faq} title="Good to know" />
          <section className="section white"><div className="wrap">
            <h2>Goes well with this</h2>
            <Directory links={d.related.map(linkTo)} />
            <p className="more"><Link href={`/${kind}`}>{hub.more}</Link></p>
          </div></section>
          <Closing />
          <JsonLd graph={[organization, ...(kind === 'services' ? [service({ name: d.name, description: d.description, path })] : []), faqPage(d.faq)]} />
        </>
      );
    },
  };
};

export function Hub({ kind, h1, lead, title, children }: { kind: Kind; h1: string; lead: string; title: string; children?: React.ReactNode }) {
  return (
    <>
      <PageHead h1={h1} lead={lead} trail={[{ name: HUBS[kind].name, path: `/${kind}` }]} />
      <section className="section wrap"><h2>{title}</h2><Directory links={linksOf(kind)} /></section>
      {children}
      <Closing />
    </>
  );
}
