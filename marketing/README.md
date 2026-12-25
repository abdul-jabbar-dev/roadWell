# Routewell website

The marketing site of Routewell. Next.js (App Router), TypeScript, plain CSS. No other runtime packages. The build makes plain files in `out/`. Only the two forms need a server: one small function, `functions/api/form.ts`.

```sh
npm install
cp .env.example .env    # then fill it in
npm run dev             # http://localhost:3000
npm test && npm run typecheck && npm run build && npm start   # http://localhost:8788, with the function
```

## Hosting: Cloudflare Pages, free plan

Workers & Pages > Create > Pages > Connect to Git, then this repository.

| Setting | Value |
|---|---|
| Production branch | `marketing-site` (after the merge: the branch of the release) |
| Framework preset | None |
| Root directory | `marketing` |
| Build command | `npm run build` |
| Build output directory | `out` |

Under Settings > Variables and secrets add those of `.env.example` that you need. `LEAD_WEBHOOK_URL` is a secret. Under Builds > Build watch paths include `marketing/*`, so that work on the product does not build the site. `.node-version` chooses Node.

Pages and pictures are free without a limit. The function shares the 100,000 requests a day of the free Workers plan.


The pages under `/services`, `/solutions` and `/industries` come from `src/content/details.ts`. A new entry there makes its own page, menu link and sitemap line. Keep the words on business: technical details belong in the product's documents, and in the privacy policy where the law and Google Play ask for them.

## Before it goes live

1. Set `NEXT_PUBLIC_SITE_URL` to the real domain. Canonical links, the sitemap and share pictures use it.
2. Set `NEXT_PUBLIC_APP_URL` when the web app gets its own domain. "Log in" opens it at `/#login` and "Start free trial" at `/#start` (`web/src/App.jsx` reads both). Release the web app first: an older one shows its own first page instead.
3. Set at least one contact: `NEXT_PUBLIC_FORMS=on` together with `LEAD_WEBHOOK_URL` (the forms), `NEXT_PUBLIC_WHATSAPP` or `NEXT_PUBLIC_EMAIL`.
4. Build again after each change of these: the pages are made while building.
5. Add the site to Google Search Console and send it `/sitemap.xml`.
6. Read `/policies/privacy`, `/policies/terms` and `/policies/delete-account`, and let a lawyer read them. They are drafts. Check above all: the places and companies that keep data (Supabase London, Render Frankfurt), the 30 days for a deletion, refunds, liability. Then set `NEXT_PUBLIC_LEGAL_NAME` and `NEXT_PUBLIC_POLICY_DATE`. Until the date is set, each of them says "Draft" and search engines do not list it.
7. Set the end of the launch offer (`OFFER.until`) in `src/lib/pricing.ts`. The same file ends the offer. The product bills in another way today (`server/src/billing.js`: 400 BDT per bus, no limit on buses or branches in the trial).

For Google Play Console: privacy policy URL is `/policies/privacy`, account deletion URL is `/policies/delete-account`, support URL is `/contact`. The table "What we collect" in the privacy policy has the answers for the Data safety form.

The forms have a hidden field against simple bots and no rate limit. Add one at the host if spam comes.

## Which page is for which search

| Page | Searches |
|---|---|
| `/` | transport management for companies in Bangladesh |
| `/bn` | বাস ট্র্যাকিং সফটওয়্যার, জিপিএস ছাড়া বাস ট্র্যাকিং |
| `/services/…` | live fleet tracking, staff transport, trip scheduling, vendor management, parcel tracking |
| `/solutions/…` | late staff bus, fuel cost control, goods missing, transport vendor bill |
| `/industries/…` | employee transport, garment worker bus, school bus management, university bus, logistics tracking |
| `/features` | transport management system, bus driver app, bus SOS, seat booking |
| `/pricing` | bus tracking software price in Bangladesh |
| `/blog/gps-tracker-vs-phone-tracking` | bus GPS tracker, GPS tracker or phone |
| `/blog/staff-bus-timetable-before-the-shift` | staff bus timetable, employee transport planning |
| `/blog/questions-before-school-bus-tracking` | school bus tracking app, how to choose |

Chosen from the pages that rank today. Search volumes were not measured.

## Where to change things

- Text: `src/content/` (audiences, apps, questions, blog posts) and the pages in `src/app/`
- Price, trial, included buses and branches: `src/lib/pricing.ts`
- The city behind everything: `src/lib/city.ts` (streets, route, arrival time). `npm run city` draws `src/images/city.svg` and `city-night.svg` from it; both are in git. It is a picture, not a map service
- Which part of the city a page shows: the `.at-…` classes in `src/app/globals.css`
- The first screen: `src/components/Hero.tsx`. How the map moves: `useSway.ts`. With a mouse it leans and can be dragged; on Android it follows the tilt; on an iPhone it stands still, because that would need a permission. It never listens to touch
- What happens when a morning goes wrong: `INCIDENTS` in the two home pages, `src/components/Incidents.tsx`
- The morning in the office: `src/lib/fleet.ts` (sums), `src/components/FleetDemo.tsx`, `fleetWords.ts`
- Colours and layout: `src/app/globals.css`

Claims come from the product's code and `docs/ARCHITECTURE.md`. Do not add numbers, customers or features that are not true yet.
Fonts: Onest and Anek Bangla, both under the SIL Open Font License (`src/fonts/`).
