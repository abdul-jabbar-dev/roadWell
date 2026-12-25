/** Cloudflare Pages runs this for POST /api/form. Everything else on the site is a file. */
import { takeForm } from '../../src/lib/form.ts';

export const onRequestPost = ({ request, env }: { request: Request; env: { LEAD_WEBHOOK_URL?: string } }) => takeForm(request, env.LEAD_WEBHOOK_URL);
