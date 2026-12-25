'use client';
import Link from 'next/link';

/** Opens under its menu word by CSS (hover or keyboard focus). A click gives up the focus, so that it does not stay open. */
export function DropLinks({ links }: { links: { href: string; name: string }[] }) {
  return <div className="drop">{links.map((l) => <Link key={l.href} href={l.href} onClick={(e) => e.currentTarget.blur()}>{l.name}</Link>)}</div>;
}
