import Link from 'next/link';
import { linksOf } from '@/content/details';
import { LOGIN_URL, NAME, START_LABEL, START_LABEL_BN, START_URL } from '@/lib/site';
import { DropLinks } from './DropLinks';
import { Mark } from './Mark';
import { Menu } from './Menu';

type NavLink = { href: string; text: string; sub?: { href: string; name: string }[] };
const EN: NavLink[] = [
  { href: '/services', text: 'Services', sub: linksOf('services') },
  { href: '/solutions', text: 'Solutions', sub: linksOf('solutions') },
  { href: '/industries', text: 'Industries', sub: linksOf('industries') },
  { href: '/features', text: 'Features' },
  { href: '/why-routewell', text: 'Why Routewell' },
  { href: '/pricing', text: 'Pricing' },
];
const ALSO = [{ href: '/how-it-works', text: 'How it works' }, { href: '/about', text: 'About us' }, { href: '/contact', text: 'Contact' }];
const BN: NavLink[] = [
  { href: '/bn#problems', text: 'সমাধান' },
  { href: '/bn#services', text: 'সার্ভিস' },
  { href: '/bn#industries', text: 'যাদের জন্য' },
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
          {links.map((l) => (
            <div key={l.href}>
              <Link href={l.href}>{l.text}</Link>
              {l.sub && <DropLinks links={l.sub} />}
            </div>
          ))}
        </nav>
        {/* Another <html lang>, so a full page load: a plain link. */}
        <a className="lang" href={other.href} lang={other.lang} hrefLang={other.lang}>{other.text}</a>
        <a className="login" href={login.href}>{login.text}</a>
        <a className="button small" href={START_URL}>{bn ? START_LABEL_BN : START_LABEL}</a>
        <Menu label={bn ? 'মেনু' : 'Menu'} links={[...links.map(({ href, text }) => ({ href, text })), ...(bn ? [] : ALSO), login]} />
      </div>
    </header>
  );
}
