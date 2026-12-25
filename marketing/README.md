# Routewell website

The marketing site of Routewell. Next.js (App Router), TypeScript, plain CSS. No other runtime packages. The build makes plain files in `out/`. Two small functions run on the server: `functions/api/form.ts` takes the forms, and `functions/_middleware.ts` chooses the language.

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

Pictures, fonts and scripts are free without a limit. Each opened page and each form uses one of the 100,000 requests a day of the free Workers plan, because the language is chosen for each visitor.

## Languages

A page has one address in both languages. Visitors from Bangladesh get Bangla, all others English. The link in the header changes it, and the choice is kept for a year (`src/lib/country.ts`). The Bangla files lie under `/bn/…`; that address exists so that search engines, which come from abroad, find them too. The blog and the policies are in English only. `npm run dev` has no middleware: open `/bn/…` there, or use `npm start`.

## Requests in a Google Sheet

Open the Sheet, then Extensions > Apps Script, paste `google-sheet.gs` and deploy it as its first lines say. Set the address as `LEAD_WEBHOOK_URL` and `NEXT_PUBLIC_FORMS=on`, then build again. Columns: Received, Type, Topic, Name, Organization, Phone, Vehicles, Email, Delete what, Message, Status.

An industry page comes from `src/content/industries.ts`, a module from `src/content/platform.ts`, each in both languages. Keep the words on business, and say each thing in one place.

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
| `/` | transport management system in Bangladesh |
| `/platform` | fleet management software, trip scheduling, vendor management, fuel and trip cost |
| `/industries/…` | employee transport, garment worker bus, school bus management, fleet software for operators, delivery tracking |
| `/pricing` | fleet and bus tracking software price in Bangladesh |
| `/bn/…` | the same in Bangla, such as পরিবহন ব্যবস্থাপনা, বাস ট্র্যাকিং সফটওয়্যার |
| `/blog/gps-tracker-vs-phone-tracking` | bus GPS tracker, GPS tracker or phone |
| `/blog/staff-bus-timetable-before-the-shift` | staff bus timetable, employee transport planning |
| `/blog/questions-before-school-bus-tracking` | school bus tracking app, how to choose |

Chosen from the pages that rank today. Search volumes were not measured.

## Where to change things

- Text: `src/content/` (platform, industries, numbers, questions, blog posts) and `src/views/` (the pages, in both languages)
- Pictures of the app: `src/images/app/`, named in `src/content/screens.ts`. They show the released app with demo data
- Price, trial, included buses and branches: `src/lib/pricing.ts`
- The city behind everything: `src/lib/city.ts` (streets, route, arrival time). `npm run city` draws `src/images/city.svg` and `city-night.svg` from it; both are in git. It is a picture, not a map service
- Which part of the city a page shows: the `.at-…` classes in `src/app/globals.css`
- The first screen: `src/components/Hero.tsx`. How the map moves: `useSway.ts`. With a mouse it leans and can be dragged; on Android it follows the tilt; on an iPhone it stands still, because that would need a permission. It never listens to touch
- What a visitor can try: `components/Explorer.tsx` (the modules), `components/FleetDemo.tsx` with `lib/fleet.ts` (a shift to manage), `components/PriceCalc.tsx`
- Colours and layout: `src/app/globals.css`

Claims come from the product's code and `docs/ARCHITECTURE.md`. Do not add numbers, customers or features that are not true yet.
Fonts: Onest and Anek Bangla, both under the SIL Open Font License (`src/fonts/`).
