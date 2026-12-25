import Link from 'next/link';
import type { ReactNode } from 'react';
import { EMAIL, LEGAL_NAME, POLICY_DATE } from '@/lib/site';
import { PageHead } from './parts';

/** The frame of a policy. Until NEXT_PUBLIC_POLICY_DATE is set it says that it is a draft. */
export function Policy({ title, lead, path, children }: { title: string; lead: string; path: string; children: ReactNode }) {
  return (
    <>
      <PageHead h1={title} lead={lead} trail={[{ name: title, path }]} />
      <div className="section wrap prose policy">
        {POLICY_DATE
          ? <p className="who">In force since {POLICY_DATE}. Published by {LEGAL_NAME}.</p>
          : <p className="draft"><strong>Draft.</strong> The owner of Routewell has not approved this text yet, so it does not count.</p>}
        {children}
      </div>
    </>
  );
}

/** How to reach us about a policy. */
export const Reach = () => (EMAIL ? <>Write to <a href={`mailto:${EMAIL}`}>{EMAIL}</a> or use the <Link href="/contact?for=question">contact page</Link>.</> : <>Use the <Link href="/contact?for=question">contact page</Link>.</>);

export const Rows = ({ head, rows }: { head: string[]; rows: string[][] }) => (
  <div className="table-box">
    <table className="rows">
      <thead><tr>{head.map((h) => <th scope="col" key={h}>{h}</th>)}</tr></thead>
      <tbody>{rows.map(([first, ...rest]) => <tr key={first}><th scope="row">{first}</th>{rest.map((c, i) => <td key={head[i + 1]} data-for={head[i + 1]}>{c}</td>)}</tr>)}</tbody>
    </table>
  </div>
);
