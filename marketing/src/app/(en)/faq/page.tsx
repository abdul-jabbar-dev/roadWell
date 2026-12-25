import { JsonLd } from '@/components/JsonLd';
import { Closing, Faq, PageHead } from '@/components/parts';
import { HOME_FAQ, HOW_FAQ, PRICING_FAQ, type Qa } from '@/content/faq';
import { pageMeta } from '@/lib/meta';
import { faqPage } from '@/lib/schema';

const PATH = '/faq';
export const metadata = pageMeta({ title: 'Questions and Answers', description: 'Answers about Routewell: what you need to start, who can see your vehicles, phones and languages, hired vehicles, the free trial, price and payment.', path: PATH });

const PAYING = PRICING_FAQ.slice(0, 4);
const USING = [...new Set<Qa>([...HOME_FAQ, ...HOW_FAQ])].filter((q) => !PAYING.includes(q));

export default function Questions() {
  return (
    <>
      <PageHead h1="Questions companies ask us first" lead="Short answers, before you talk to us or start the free trial." trail={[{ name: 'Questions', path: PATH }]} />
      <Faq items={USING} title="Using Routewell" />
      <Faq items={PAYING} title="Trial and payment" id="paying" />
      <Closing />
      <JsonLd graph={[faqPage([...USING, ...PAYING])]} />
    </>
  );
}
