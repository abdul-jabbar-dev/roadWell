'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** On a phone. The key closes it when another page opens; without JavaScript it still opens and closes. */
export function Menu({ label, links }: { label: string; links: { href: string; text: string }[] }) {
  const path = usePathname();
  return (
    <details className="menu" key={path}>
      <summary>{label}</summary>
      <nav aria-label={label}>
        {links.map((l) => (
          <Link key={l.href} href={l.href} aria-current={l.href === path ? 'page' : undefined} onClick={(e) => { e.currentTarget.closest('details')!.open = false; }}>{l.text}</Link>
        ))}
      </nav>
    </details>
  );
}
