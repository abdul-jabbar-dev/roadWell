import { LOGIN_URL, NAME, START_LABEL, START_LABEL_BN, START_URL } from '@/lib/site';
import { Mark } from './Mark';
import { Menu } from './Menu';

const EN = [
  { href: '/platform', text: 'Platform' },
  { href: '/industries', text: 'Industries' },
  { href: '/pricing', text: 'Pricing' },
  { href: '/about', text: 'Company' },
  { href: '/blog', text: 'Insights' },
  { href: '/contact', text: 'Contact' },
];
const BN = [
  { href: '/platform', text: 'প্ল্যাটফর্ম' },
  { href: '/industries', text: 'ইন্ডাস্ট্রি' },
  { href: '/pricing', text: 'মূল্য' },
  { href: '/about', text: 'প্রতিষ্ঠান' },
  { href: '/contact', text: 'যোগাযোগ' },
];

export function Header({ bn = false }: { bn?: boolean }) {
  const links = bn ? BN : EN;
  const login = { href: LOGIN_URL, text: bn ? 'লগ ইন' : 'Log in' };
  const other = bn ? { text: 'English', lang: 'en' } : { text: 'বাংলা', lang: 'bn' };
  return (
    <header className="top">
      <div className="bar panel">
        <a href="/" className="brand"><Mark />{NAME}</a>
        <nav className="links" aria-label={bn ? 'প্রধান মেনু' : 'Main'}>
          {links.map((l) => <a key={l.href} href={l.href}>{l.text}</a>)}
        </nav>
        {/* The same address in the other language: lib/country.ts remembers the choice. */}
        <a className="lang" href={`?lang=${other.lang}`} rel="nofollow" lang={other.lang} hrefLang={other.lang}>{other.text}</a>
        <a className="login" href={login.href}>{login.text}</a>
        <a className="button small" href={START_URL}>{bn ? START_LABEL_BN : START_LABEL}</a>
        <Menu label={bn ? 'মেনু' : 'Menu'} links={[...links, login]} />
      </div>
    </header>
  );
}
