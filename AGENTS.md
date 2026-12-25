# Routewell: rules for every session and agent

Read this first, before any work. Do not guess: look in the code, `docs/ARCHITECTURE.md` and `mobile/README.md`, or ask the user.
Live bus tracking for many organizations: organization > branches > routes, drivers, riders, trips.
**One organization must never see or change another one's data.** Safety and this rule win over speed.

## Where things are
- `server/`: Node 22, Express, Socket.IO (JavaScript modules). Postgres (Supabase) when live, SQLite in tests: `src/db.js`
- `web/`: React + Vite, for riders, drivers and the office. The server serves `web/dist`
- `mobile/`: one Expo project, three Android apps: `src/rider`, `src/driver`, `src/admin`, shared parts in `src/common`
- `.github/workflows/apps.yml` builds the APKs; `render.yaml` describes the live server

## Run and test
Run `npm ci` once in each folder. **After every change, run the tests of each part you touched. Before a push, all of them.**

    cd server && npm test                       # API, access, trips
    cd web    && npm run build                  # there are no web tests: it must build, then look at the page
    cd mobile && npm test && npm run test:ui    # sums, then the screens of the admin app

- **Danger:** in `server/`, `npm start`, `npm run dev`, `db:setup`, `seed`, `restore` and `make-superadmin` read `server/.env`. That can be the LIVE database. Look first; for a try-out use an own local database.
- Never put test data in the live database without the user's yes. The Dev apps use the live server too.
- Say honestly what failed or was not tested. Never skip or weaken a test to make it pass.

## Git
- Only two branches: `development` and `main`. All work goes to `development`. Make no `dev`, `feat/*` or other branches; leave branches that exist alone.
- `main` is Production: Render deploys it by itself. Merge `development` into `main` only after all tests pass and the user has said yes to the release.
- Before work and before a push, fetch and merge the newest `origin/development`. Never force-push or rewrite shared history.
- App releases: `mobile/RELEASE.md`. `production` only with the user's yes.

## Security
- Take the organization from `req.user.orgId`, never from the client. Every query is limited to it; ids from a client go through `ownRow` or `ownPart`.
- What a role may do is decided in `server/src/scope.js`. The web and the apps only hide things; they protect nothing.
- A new endpoint gets a line in `server/test/tenants.test.js`, and in `branches.test.js` when branches or roles matter.
- Live messages go only through `server/src/realtime.js`.
- Check every input on the server (`zod`).
- The Supabase secret key and the database address are only on the server. Never in web, apps or git; only `.env.example` is committed, without real values. Never log passwords, tokens, phone numbers or where people were.
- This repo is public: no secrets, customer names, real trips or security weaknesses in it.

## Database
- A schema change goes into both `server/src/schema.pg.sql` and `schema.sqlite.sql`. It must be safe to run again (`IF NOT EXISTS`): it runs at every deploy.
- A new table has `org_id` (and `branch_id` if it belongs to a branch) and `ENABLE ROW LEVEL SECURITY`, without policies: only the server reads it.
- Only add. Do not rename or drop what the running version or an installed app still uses.
- Index what is filtered on; limit long lists. Times are epoch ms, shown in Asia/Dhaka.

## Code
- Write like the code around it: small files, short comments that say why. No new library, tool or upgrade without the user's yes.
- Old apps stay on phones: never rename or remove a field or path of the API that they use.
- Errors are `{ error: 'text for people', code: 'for_the_app' }`. Never swallow an error silently.
- Words for people go in the words files, never in the page: apps in Bangla, English and Hindi (`mobile/src/*/words*`), web in `web/src/*Words.js`.
- A number or rule stands in one place only; use the one that exists.
- Phone first, light and dark, simple words, no needless notifications.

## Location and load
- Follow a driver only during a trip, with the visible Android notification. A rider's place is sent only while they wait or ride.
- Keep data, battery and server load small. Without internet, positions wait on the phone and are sent later.
- Arrival times are worked out along the route's own line; no routing service for each position.

## Done means
- A test for the change; for a bug, one that failed before the fix.
- It works for the right role and is refused for others, all tests pass, and the docs are right.
- Ask the user before: deleting data, changing access or login, changing keys, touching Production, or anything that costs money.
