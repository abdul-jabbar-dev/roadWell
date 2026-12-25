import { JsonLd } from '@/components/JsonLd';
import { Answers, Closing, Faq, PageHead } from '@/components/parts';
import { SOLUTIONS } from '@/content/solutions';
import { QA } from '@/content/faq';
import { pageMeta } from '@/lib/meta';
import { faqPage } from '@/lib/schema';

const PATH = '/solutions';
export const metadata = pageMeta({
  title: 'Bus Tracking for Staff, Schools, Universities, Shuttles',
  description: 'Employee, school and university bus tracking, and shuttle tracking for hired vehicles. See what each of them needs in the morning and what Routewell does.',
  path: PATH,
});
const FAQ = [...SOLUTIONS.map((s) => s.question), QA.hired];

export default function Solutions() {
  return (
    <>
      <PageHead h1="Bus tracking for the way you run transport" lead="The apps are the same. What matters in the morning is not. Go to the part that looks like yours." trail={[{ name: 'Who it’s for', path: PATH }]}>
        <nav className="jump" aria-label="On this page">{SOLUTIONS.map((s) => <a key={s.id} href={`#${s.id}`}>{s.name}</a>)}</nav>
      </PageHead>
      {SOLUTIONS.map((s, i) => (
        <section className={`section ${i % 2 ? 'white' : ''}`} id={s.id} key={s.id}>
          <div className="wrap split">
            <div className="stay"><h2>{s.heading}</h2><p>{s.lead}</p></div>
            <Answers rows={s.needs} />
          </div>
        </section>
      ))}
      <Faq items={FAQ} />
      <Closing />
      <JsonLd graph={[faqPage(FAQ)]} />
    </>
  );
}
