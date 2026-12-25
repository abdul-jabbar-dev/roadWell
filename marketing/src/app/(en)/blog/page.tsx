import { PageHead } from '@/components/parts';
import { longDate, POSTS } from '@/content/posts';
import { pageMeta } from '@/lib/meta';

const PATH = '/blog';
export const metadata = pageMeta({
  title: 'Insights: Managing Staff, School and Shuttle Transport',
  description: 'Practical guides for people who run buses: planning a staff bus timetable, choosing school bus tracking, and GPS tracker or phone.',
  path: PATH,
});

export default function Blog() {
  return (
    <>
      <PageHead h1="Insights on organizational transport" lead="Practical guides for transport and administration managers." trail={[{ name: 'Insights', path: PATH }]} />
      <section className="section wrap posts">
        {POSTS.map((p) => (
          <article key={p.slug}>
            <h2><a href={`${PATH}/${p.slug}`}>{p.title}</a></h2>
            <p>{p.description}</p>
            <time dateTime={p.date}>{longDate(p.date)}</time>
          </article>
        ))}
      </section>
    </>
  );
}
