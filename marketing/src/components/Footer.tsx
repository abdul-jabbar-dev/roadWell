import Link from 'next/link';
import { SOLUTIONS } from '@/content/solutions';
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
        <nav aria-label="Product" lang="en">
          <h2>Product</h2>
          <Link href="/how-it-works">How it works</Link>
          <Link href="/features">Features</Link>
          <Link href="/features#security">Security</Link>
          <Link href="/pricing">Pricing</Link>
          <Link href="/blog">Blog</Link>
          <a href={LOGIN_URL}>Log in to your dashboard</a>
        </nav>
        <nav aria-label="Who it’s for" lang="en">
          <h2>Who it’s for</h2>
          {SOLUTIONS.map((s) => <Link key={s.id} href={`/solutions#${s.id}`}>{s.name}</Link>)}
        </nav>
        <nav aria-label="Help and policies" lang="en">
          <h2>Help and policies</h2>
          <Link href="/contact">Contact and support</Link>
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
