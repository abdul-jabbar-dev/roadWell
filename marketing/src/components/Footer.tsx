import { INDUSTRIES } from '@/content/industries';
import { MODULES } from '@/content/platform';
import { LOGIN_URL, NAME, whatsappUrl } from '@/lib/site';
import { Mark } from './Mark';

const T = {
  en: { line: 'Transport management for organizations.', hello: 'Hello, I have a question about Routewell.', platform: 'Platform', industries: 'Industries', company: 'Company', about: 'About Routewell', pricing: 'Pricing', blog: 'Insights', contact: 'Contact and support', login: 'Log in', policies: 'Policies', privacy: 'Privacy policy', terms: 'Terms and conditions', del: 'Delete your account' },
  bn: { line: 'প্রতিষ্ঠানের জন্য পরিবহন ব্যবস্থাপনা।', hello: 'Routewell নিয়ে একটি প্রশ্ন আছে।', platform: 'প্ল্যাটফর্ম', industries: 'ইন্ডাস্ট্রি', company: 'প্রতিষ্ঠান', about: 'Routewell সম্পর্কে', pricing: 'মূল্য', blog: 'ব্লগ (ইংরেজি)', contact: 'যোগাযোগ ও সহায়তা', login: 'লগ ইন', policies: 'নীতিমালা (ইংরেজি)', privacy: 'গোপনীয়তা নীতি', terms: 'শর্তাবলি', del: 'অ্যাকাউন্ট মুছুন' },
};

export function Footer({ bn = false }: { bn?: boolean }) {
  const lang = bn ? 'bn' : 'en', t = T[lang], chat = whatsappUrl(t.hello);
  return (
    <footer className="foot">
      <div className="wrap">
        <div className="foot-brand"><span className="brand"><Mark />{NAME}</span><p>{t.line}</p></div>
        <nav aria-label={t.platform}>
          <h2>{t.platform}</h2>
          {MODULES[lang].map((m) => <a key={m.id} href={`/platform#${m.id}`}>{m.name}</a>)}
        </nav>
        <nav aria-label={t.industries}>
          <h2>{t.industries}</h2>
          {INDUSTRIES[lang].map((i) => <a key={i.slug} href={`/industries/${i.slug}`}>{i.name}</a>)}
        </nav>
        <nav aria-label={t.company}>
          <h2>{t.company}</h2>
          <a href="/about">{t.about}</a>
          <a href="/pricing">{t.pricing}</a>
          <a href="/blog">{t.blog}</a>
          <a href="/contact">{t.contact}</a>
          {chat && <a href={chat}>WhatsApp</a>}
          <a href={LOGIN_URL}>{t.login}</a>
        </nav>
        <nav aria-label={t.policies}>
          <h2>{t.policies}</h2>
          <a href="/policies/privacy">{t.privacy}</a>
          <a href="/policies/terms">{t.terms}</a>
          <a href="/policies/delete-account">{t.del}</a>
        </nav>
      </div>
    </footer>
  );
}
