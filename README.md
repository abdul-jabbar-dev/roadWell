# Routewell

Live bus tracking for many organizations. *No hardware. No hassle. Low cost.*

- `server/`: Node.js API and live positions
- `web/`: web app for riders, drivers, admins and us
- `mobile/`: the driver app and the rider app for Android (see `mobile/README.md`)
- `marketing/`: the public website that sells Routewell, in Next.js (see `marketing/README.md`)
- `docs/ARCHITECTURE.md`: how it works and why

## Try it

```sh
cd server && npm ci && npm run seed && npm start   # http://localhost:3000
cd web && npm ci && npm run build                  # the server serves the result
```

Demo logins, password `password123`: `owner@demo.test` (us), `admin@demo.test`, `driver@demo.test`, `rider@demo.test`. Join code of the demo company: `DEMO2345`. Never seed a real server.

## Test

```sh
cd server && npm test
```

For a real server copy `server/.env.example` to `server/.env`, fill it in, create the tables with `npm run db:setup`, register your own account, and run `npm run make-superadmin -- you@example.com`.
# roadWell
