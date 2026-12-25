import Link from 'next/link';
import { DETAILS, KINDS } from '@/content/details';
import { LOGIN_URL, MOTTO, NAME, whatsappUrl } from '@/lib/site';
import { Mark } from './Mark';

export function Footer({ bn = false }: { bn?: boolean }) {
  const chat = whatsappUrl('Hello, I have a question about Routewell.');
  return (
    <footer className="foot">
      <div className="wrap">
        <div className="foot-brand">
          <span className="brand"><Mark />{NAME}</span>
          <p>{bn ? 'যন্ত্র নেই। ঝামেলা নেই। খরচ কম।' : MOTTO}</p>
        </div>
        {KINDS.map((k) => (
          <nav key={k} aria-label={k} lang="en">
            <h2><Link href={`/${k}`}>{k[0]!.toUpperCase() + k.slice(1)}</Link></h2>
            {DETAILS[k].map((d) => <Link key={d.slug} href={`/${k}/${d.slug}`}>{d.name}</Link>)}
          </nav>
        ))}
        <nav aria-label="Company" lang="en">
          <h2>Company</h2>
          <Link href="/about">About us</Link>
          <Link href="/why-routewell">Why Routewell</Link>
          <Link href="/how-it-works">How it works</Link>
          <Link href="/features">Features</Link>
          <Link href="/apps">Apps</Link>
          <Link href="/live-demo">Try it</Link>
          <Link href="/pricing">Pricing</Link>
          <Link href="/blog">Blog</Link>
          <a href={LOGIN_URL}>Log in</a>
        </nav>
        <nav aria-label="Help and policies" lang="en">
          <h2>Help and policies</h2>
          <Link href="/contact">Contact and support</Link>
          <Link href="/faq">Questions and answers</Link>
          {chat && <a href={chat}>WhatsApp</a>}
          <Link href="/policies/privacy">Privacy policy</Link>
          <Link href="/policies/terms">Terms and conditions</Link>
          <Link href="/policies/delete-account">Delete your account</Link>
          {bn ? <a href="/" lang="en" hrefLang="en">English</a> : <a href="/bn" lang="bn" hrefLang="bn">বাংলায় দেখুন</a>}
        </nav>
      </div>
    </footer>
  );
}
