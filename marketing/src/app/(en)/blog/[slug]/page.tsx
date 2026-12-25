import { notFound } from 'next/navigation';
import { JsonLd } from '@/components/JsonLd';
import { Closing, PageHead } from '@/components/parts';
import { longDate, postOf, POSTS } from '@/content/posts';
import { pageMeta } from '@/lib/meta';
import { article, organization } from '@/lib/schema';

export const dynamicParams = false;
export const generateStaticParams = () => POSTS.map(({ slug }) => ({ slug }));

export async function generateMetadata({ params }: PageProps<'/blog/[slug]'>) {
  const p = postOf((await params).slug);
  return p ? pageMeta({ title: p.seo, description: p.description, path: `/blog/${p.slug}` }) : {};
}

export default async function PostPage({ params }: PageProps<'/blog/[slug]'>) {
  const p = postOf((await params).slug);
  if (!p) notFound();
  const path = `/blog/${p.slug}`;
  return (
    <>
      <PageHead h1={p.title} lead={longDate(p.date)} trail={[{ name: 'Blog', path: '/blog' }, { name: p.title, path }]} />
      <article className="section wrap prose">{p.body}</article>
      <Closing />
      <JsonLd graph={[organization, article({ title: p.title, description: p.description, path, date: p.date })]} />
    </>
  );
}
