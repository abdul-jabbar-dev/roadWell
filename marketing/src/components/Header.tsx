import Link from 'next/link';
import { LOGIN_URL, NAME, START_LABEL, START_LABEL_BN, START_URL } from '@/lib/site';
import { Mark } from './Mark';
import { Menu } from './Menu';

const EN = [
  { href: '/how-it-works', text: 'How it works' },
  { href: '/features', text: 'Features' },
  { href: '/solutions', text: 'Who it’s for' },
  { href: '/pricing', text: 'Pricing' },
  { href: '/blog', text: 'Blog' },
];
const BN = [
  { href: '/bn#how', text: 'কীভাবে চলে' },
  { href: '/bn#apps', text: 'অ্যাপ' },
  { href: '/bn#price', text: 'দাম' },
  { href: '/bn#faq', text: 'প্রশ্ন' },
];

export function Header({ bn = false }: { bn?: boolean }) {
  const links = bn ? BN : EN;
  const login = { href: LOGIN_URL, text: bn ? 'লগ ইন' : 'Log in' };
  const other = bn ? { href: '/', text: 'English', lang: 'en' } : { href: '/bn', text: 'বাংলা', lang: 'bn' };
  return (
    <header className="top">
      <div className="bar panel">
        <Link href={bn ? '/bn' : '/'} className="brand"><Mark />{NAME}</Link>
        <nav className="links" aria-label={bn ? 'প্রধান মেনু' : 'Main'}>
          {links.map((l) => <Link key={l.href} href={l.href}>{l.text}</Link>)}
        </nav>
        {/* Another <html lang>, so a full page load: a plain link. */}
        <a className="lang" href={other.href} lang={other.lang} hrefLang={other.lang}>{other.text}</a>
        <a className="login" href={login.href}>{login.text}</a>
        <a className="button small" href={START_URL}>{bn ? START_LABEL_BN : START_LABEL}</a>
        <Menu label={bn ? 'মেনু' : 'Menu'} links={[...links, ...(bn ? [] : [{ href: '/contact', text: 'Contact' }]), login]} />
      </div>
    </header>
  );
}
