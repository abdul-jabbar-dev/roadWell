/** Facts about the business that more than one page uses. Change them here only. */
const origin = (value: string | undefined) => {
  if (!value) return undefined;
  return new URL(value.includes('://') ? value : `https://${value}`).origin;
};

export const SITE_URL =
  origin(process.env.NEXT_PUBLIC_SITE_URL) ??
  'http://localhost:3000';

export const NAME = 'Routewell';
export const MOTTO = 'No hardware. No hassle. Low cost.';

const app = origin(process.env.NEXT_PUBLIC_APP_URL);
/** Until the app has a public address, people who want to start talk to us instead of meeting a dead link. */
export const APP_URL = app;
export const START_URL = app ?? '/contact?for=trial';
export const DEMO_URL = '/contact?for=demo';
export const START_LABEL = app ? 'Start free trial' : 'Ask for a free trial';
export const START_LABEL_BN = app ? 'ফ্রি ট্রায়াল শুরু করুন' : 'ফ্রি ট্রায়াল নিন';

export const WHATSAPP = process.env.NEXT_PUBLIC_WHATSAPP?.replace(/\D/g, '') || undefined;
export const EMAIL = process.env.NEXT_PUBLIC_EMAIL || undefined;
/** The forms are shown only when they lead somewhere: see LEAD_WEBHOOK_URL in .env.example. */
export const FORMS = process.env.NEXT_PUBLIC_FORMS === 'on';
export const whatsappUrl = (text: string) => (WHATSAPP ? `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(text)}` : undefined);

/** Who is behind the service, for the policies. */
export const LEGAL_NAME = process.env.NEXT_PUBLIC_LEGAL_NAME || NAME;
/** The day the policies start to count, such as "1 February 2027". Without it they are a draft: marked, and hidden from search engines. */
export const POLICY_DATE = process.env.NEXT_PUBLIC_POLICY_DATE || undefined;

export const absolute = (path: string) => new URL(path, SITE_URL).toString();
