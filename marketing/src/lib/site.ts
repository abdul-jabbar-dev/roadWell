/** Facts about the business that more than one page uses. Change them here only. */
const origin = (value: string | undefined) => {
  if (!value) return undefined;
  return new URL(value.includes('://') ? value : `https://${value}`).origin;
};

export const SITE_URL =
  origin(process.env.NEXT_PUBLIC_SITE_URL) ??
  'http://localhost:3000';

export const NAME = 'Bahonix';
export const MOTTO = 'Transport management for organizations.';

/** The Bahonix web app. Every "Log in" and "Start free trial" leads there; web/src/App.jsx reads the part after #. */
const APP_URL = origin(process.env.NEXT_PUBLIC_APP_URL) ?? 'https://routewell-7h8z.onrender.com';
/** Whoever is logged in already lands on their dashboard. */
export const LOGIN_URL = `${APP_URL}/#login`;
export const START_URL = `${APP_URL}/#start`;
export const DEMO_URL = '/contact?for=demo';
export const START_LABEL = 'Start free trial';
export const START_LABEL_BN = 'ফ্রি ট্রায়াল শুরু করুন';

/** The number for WhatsApp, with the country code. It is public: every visitor sees it. */
export const WHATSAPP = (process.env.NEXT_PUBLIC_WHATSAPP || '8801733941913').replace(/\D/g, '') || undefined;
export const EMAIL = process.env.NEXT_PUBLIC_EMAIL || undefined;
/** The forms are shown only when they lead somewhere: see LEAD_WEBHOOK_URL in .env.example. */
export const FORMS = process.env.NEXT_PUBLIC_FORMS === 'on';
export const whatsappUrl = (text: string) => (WHATSAPP ? `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(text)}` : undefined);

/** Who is behind the service, for the policies. */
export const LEGAL_NAME = process.env.NEXT_PUBLIC_LEGAL_NAME || NAME;
/** The day the policies start to count, such as "1 February 2027". Without it they are a draft: marked, and hidden from search engines. */
export const POLICY_DATE = process.env.NEXT_PUBLIC_POLICY_DATE || undefined;

export const absolute = (path: string) => new URL(path, SITE_URL).toString();
