import Link from 'next/link';
import { PageHead } from '@/components/parts';
import { longDate, POSTS } from '@/content/posts';
import { pageMeta } from '@/lib/meta';

const PATH = '/blog';
export const metadata = pageMeta({
  title: 'Blog: Running Staff, School and Shuttle Buses',
  description: 'Practical guides for people who run buses: planning a staff bus timetable, choosing school bus tracking, and GPS tracker or phone.',
  path: PATH,
});

export default function Blog() {
  return (
    <>
      <PageHead h1="For people who run buses" lead="Short guides that are useful with or without Routewell." trail={[{ name: 'Blog', path: PATH }]} />
      <section className="section wrap posts">
        {POSTS.map((p) => (
          <article key={p.slug}>
            <h2><Link href={`${PATH}/${p.slug}`}>{p.title}</Link></h2>
            <p>{p.description}</p>
            <time dateTime={p.date}>{longDate(p.date)}</time>
          </article>
        ))}
      </section>
    </>
  );
}
