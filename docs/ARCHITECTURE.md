# Routewell: system architecture

Live bus tracking for companies, academies, schools and other organizations in Bangladesh. The driver's phone is the GPS, so a customer needs no hardware. *No hardware. No hassle. Low cost.*

Status, 23 December 2026: the server and web app described here are built. The phone apps still work only for one organization, external GPS devices are designed but not built, and nothing is deployed.

## 1. Requirements

**What it does**

| Who | Can |
|---|---|
| Rider (employee, learner, member) | join with a code; see live buses, arrival times and the timetable; say "I am waiting here" |
| Driver | start and end a trip, send positions (also later, after driving without internet), report jams and breakdowns |
| Customer's admin | let people in; manage routes, buses, drivers, trips and notices; see history |
| Routewell (superadmin) | create customers, set price, trial and bus limit, record payments, pause a customer, read the system log |

**How well it must do it**

| Quality | Target |
|---|---|
| Isolation | no customer ever sees or changes another customer's data |
| Freshness | a position reaches riders within about 2 seconds of reaching the server |
| Lost internet | no recorded position is lost; the phone keeps it until the server confirms it is saved |
| Availability | short restarts are acceptable at first; drivers' phones hold their data meanwhile |
| Cost | must be profitable at an expected price of 300-500 BDT per bus per month |

**Limits we work within:** one developer, an existing Node.js/React/Expo code base, mobile data that comes and goes.

## 2. Components

```
 Driver app        Rider app       Web app (admin, rider, driver, superadmin)
     |                  |                 |
     |  HTTPS: positions, batches         |  HTTPS + WebSocket
     +------------------+-----------------+
                        |
             +----------v-----------+        +--------------------+
             |  Routewell server    |------->| Road routing       |
             |  Node, one instance  |        | (Valhalla)         |
             |                      |        +--------------------+
             |  auth    who, which  |
             |          organization|        +--------------------+
             |  api     REST        |------->| Supabase Auth      |
             |  super   customers   |        | (or own passwords) |
             |  tracking live state |        +--------------------+
             |  sync    late data   |
             |  realtime rooms      |        +--------------------+
             +----------^-----------+------->| Postgres           |
                        |                    +--------------------+
              planned   | HTTP, position by position
             +----------+-----------+
             |  Traccar gateway     |<---- TCP ---- GPS devices (GT06 and others)
             +----------------------+
```

It is one program, not several services. One developer can run it, and nothing in the load below asks for more.

## 3. How data flows

**A live position:** phone -> `POST /api/driver/live` -> the server checks the login, the driver's trip and its organization -> updates the bus in memory -> sends `bus:update` to the room `org:<id>` only -> every open map of that customer moves.

**Driving without internet:** the phone stores each position. When the connection is back it sends the newest one through `/driver/live`, so the map is right at once, and the rest in batches through `/driver/sync`. The server answers "ok" only after everything is in the database, and the phone deletes only then. A batch that arrives twice is stored once. Stops passed while offline are added to the history.

**Joining:** register -> enter the join code -> `pending` -> an admin lets the person in -> the app opens by itself. The code alone gives no access, so a code that leaks shows nobody a bus.

## 4. Keeping customers apart

This is the most important promise, so there are several layers:

1. **Who you are is read from the database, not from the token.** The token holds only the user id. Role, organization and status are looked up (kept for up to 60 seconds, cleared at once on a change made through the server), so removing a person or pausing a customer works immediately.
2. **One gate.** `requireAuth` lets only active members of active organizations through, and sets `req.user.orgId`. An organization id is never accepted from the client.
3. **Every id from a client is checked for ownership** (`ownRow`, `ownPart`). Someone else's id gets the same 404 as one that does not exist.
4. **Live messages go through `realtime.js` only**, to one organization's room.
5. **Row level security is on, without policies, on every Postgres table,** so Supabase's public API gives nothing. The server connects as the owner and bypasses it: this layer does not protect against a mistake in our own queries.
6. **`test/tenants.test.js`** tries 22 changes to another customer's data and listens on both sockets. Four protections were removed on purpose, one at a time, and the tests failed each time.

A new endpoint needs `req.user.orgId` in its query and a line in that test.

## 5. Data

```
organizations 1--* users          (org_id empty until the person joins)
      |       1--* routes 1--* stops, schedules
      |       1--* buses          default route, default driver
      |       1--* dispatches     one trip: route + bus + driver
      |                 1--* trip_path, trip_events
      |       1--* trip_log, stop_log, notices
```

`payments`: amount in BDT, method, transaction id, and the period it buys.

`organizations`: name, join code, base position, status (`active`, `suspended`), bus limit, price per bus, end of the trial. Number plates and member ids are unique within an organization, not across all.

All customers share one database and its tables. The other choice, a database per customer, isolates better, but every schema change and backup would have to run once per customer.

## 6. Business model

A customer pays per bus per month: `price_per_bus x max_buses`. New customers get 30 days free. The default price, 400 BDT, is a starting guess that no customer has confirmed.

```
 trial --(30 days)--+
                    +--> grace (7 days, all works, admin is told) --> expired
 paid --(period)----+                                                    |
   ^                                                                     |
   +------------------- a payment is recorded ---------------------------+
```

- **"Paid until" is not stored.** It is the end of the latest payment, or of the trial when there is none. Payments and access cannot disagree.
- Paying early loses no day. Days of grace count as used. After a stop, the new period starts today.
- Service ends at midnight, not in the middle of the day's trips.
- When it has expired, riders and drivers are locked out. The admin still sees the bill. No data is deleted.
- Only the latest payment can be removed, to correct a mistake. A transaction ID counts once.
- *Pause* is separate: a switch for us that works at once, paid or not.

The rules are in `server/src/billing.js`, and in one place only.

## 7. API

REST under `/api`, JSON, `Authorization: Bearer <token>`.

| Group | Examples | Who |
|---|---|---|
| Account | `POST /auth/login`, `POST /auth/register`, `GET /me`, `POST /join` | everyone |
| Reading | `GET /buses`, `/routes`, `/board`, `/history` | members (history: drivers and admins) |
| Driving | `POST /driver/live`, `/driver/sync`, `/driver/status` | drivers |
| Managing | `/admin/users`, `/admin/routes`, `/admin/buses`, `/admin/trips` | the customer's admins |
| Plan | `GET /admin/billing`, also when the service has stopped | the customer's admins |
| Customers | `/super/orgs`, `/super/orgs/:id/payments`, `/super/logs` | Routewell only |

A person who may not enter gets 403 with a `code`: `join_required`, `pending`, `suspended`, `expired` or `no_org`. The app shows the right screen from it. More buses than the plan allows gives 402.

## 8. Load

An estimate from assumptions, not a measurement.

Assumed: 50 customers with 10 buses each, half of them driving at the same time, one position every 5 seconds, 100 people watching per customer.

- Positions in: 250 buses / 5 s = **50 per second**
- Messages out: each goes to 100 people = **5,000 per second**
- Rows: 250 buses x 6 hours x 720 per hour = about **1.1 million positions a day**

Positions in are easy for one server. Two things need attention before this size: messages out, which should be load-tested, and the position table, which needs an age limit (section 10).

## 9. When something fails

| What fails | What happens |
|---|---|
| Driver's internet | positions wait on the phone and are sent later |
| Database, briefly | the batch is refused, the phone keeps it and sends it again |
| Server restarts | live state is loaded from the database; apps connect again by themselves |
| Server cannot start or hits an unexpected error | it prints the reason and exits with an error, so the host can restart it |
| Road routing | routes are drawn as straight lines until it answers |
| Many wrong passwords | the account is blocked after 20 in 15 minutes; a whole office or campus behind one address is not |

`GET /readyz` answers 200 only when the database works. Point the uptime monitor and the host's health check at it.

## 10. Decisions, and when to change them

| Now | Because | The price | Change it when |
|---|---|---|---|
| One server, live state in memory | simple and fast | a restart is a short outage; cannot add a second server | messages out reach the limit in a load test, or a customer needs an uptime guarantee: move live state and rooms to Redis |
| Shared tables with `org_id` | one schema, one backup | one forgotten filter is a leak; the tests guard it | a customer's contract demands its own database |
| Join code and approval | no email setup, works for any organization | the admin has to approve everyone | an admin complains: import a rider list, or trust an email domain |
| Payments recorded by hand | few customers at first | manual work | about 10 customers: add bKash/SSLCommerz |
| Each admin change reloads all organizations | simplest correct code | slower as customers are added | admin saves feel slow: reload only that organization |
| Public Valhalla server | free | fair use only, no guarantee | **before the first paying customer**: own server or a paid one |
| Public OpenStreetMap map tiles and place search | free | the same | **before the first paying customer** |
| All positions kept forever | nothing is lost | the table grows quickly | **before 10 customers**: delete raw positions after an agreed time, keep the stop history |

## 11. External GPS devices (next)

The customer's admin chooses "Add device" on a bus and enters its IMEI. The page shows the SMS that points the device to our address.

- **Traccar** receives the devices. It already speaks the protocols of the cheap devices (GT06 on port 5023, for example), so we do not write them.
- Traccar passes each position to one internal endpoint, protected by a secret. The server finds the bus by IMEI, changes knots to metres per second (x 0.514444), and uses the same `ingest` as a phone.
- An IMEI belongs to one organization. Positions from an unknown IMEI are dropped.
- If a phone and a device both report for one bus, the device wins while it is fresh. *To be decided:* whether a device may start a trip without a driver.

A cheap device sends its IMEI and no password, so anyone who knows an IMEI can send false positions for it. Customers should be told.

## 12. Before the first customer goes live

- [ ] Connect the server to Routewell's own Supabase project and set `PAY_TO` (the tables exist; sign-up with Supabase is not tried yet)
- [ ] Daily database backup, and one restore that was really tried
- [ ] Uptime monitor on `/readyz` that calls or messages someone
- [ ] Own or paid road routing and map tiles
- [ ] Phone apps with the join screen, released under their own signing key
- [ ] Privacy policy: riders' positions are personal data
- [ ] Load test with the numbers of section 8
