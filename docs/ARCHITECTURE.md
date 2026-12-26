# Bahonix: system architecture

Live bus tracking for companies, academies, schools and other organizations in Bangladesh. The driver's phone is the GPS, so a customer needs no hardware. *No hardware. No hassle. Low cost.*

Status, 23 December 2026: the server and web app described here are built. The phone apps still work only for one organization, external GPS devices are designed but not built, and nothing is deployed.

## 1. Requirements

**What it does**

| Who | Can |
|---|---|
| Rider (employee, learner, member) | join with a code; see live buses, arrival times, the timetable and free seats; book a seat; say "I am waiting here" |
| Driver | start and end a trip, send positions (also later, after driving without internet), report jams and breakdowns; count people on board; hand over parcels |
| Driver from outside | drive one instant trip with a private link: no account and no app |
| Company admin | everything of the customer, in every branch: team, branches, billing, and all that follows |
| Branch admin | routes, buses, drivers, riders, trips and notices of the branches they were given |
| Dispatcher | start and end trips, load parcels, change seats, post notices and let riders in, in the branches they were given |
| Bahonix (superadmin) | create customers, set trial, bus limit and an enterprise price, record payments, pause a customer, read the system log |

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
             |  Bahonix server    |------->| Road routing       |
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

**One map:** a map service counts each map that is made and each tile that is fetched. So every page uses `MapView` (`web/src/OneMap.jsx`) and never `MapContainer`. The whole office has one Leaflet map: it moves to the page or window that shows a map, and that page only puts its own lines and marks on it. A window such as "Add a place" borrows it and gives it back as it was. Riders and drivers have one map on one page. While nobody can see it (another page over it, the map tab of a phone closed, the black screen) it fetches no tiles. A new page with a map, also for vendors: put `<OneMap>` around the pages and use `MapView`.

**Driving without internet:** the phone stores each position. When the connection is back it sends the newest one through `/driver/live`, so the map is right at once, and the rest in batches through `/driver/sync`. The server answers "ok" only after everything is in the database, and the phone deletes only then. A batch that arrives twice is stored once. Stops passed while offline are added to the history.

**Who gets which position:** a driver's own page gets every position of its vehicle. Riders get the positions of all vehicles together every 4 seconds (the phone app: each vehicle at most every 2.5), other drivers every 9.5 seconds, the office every half second. Any other change (status, connection, seats, trip) does not wait for that. After a reconnect the server sends `config:now` with a version; the page loads its lists again only if that version changed.

**The live connection** (`connectSocket` in `web/src/api.js`). One Socket.IO connection per page carries what must be known at once: positions, trips that start and end, messages, SOS. Everything else is an ordinary request. A driver's connection lives from the start of the trip to its end:

- It comes back by itself. When the phone is on the internet again, changes from wifi to mobile data, or the page is opened again, the page does not wait: a connection that is gone is made anew, one that looks open is asked (`here`), and without an answer in 6 seconds it is replaced.
- What waited goes over that same connection (`driver:sync`, the same as `POST /driver/sync`), the newest place first.
- Which of two positions is newer is told by the phone's own clock, never by when they arrived: a slow upload of old ones must not move the bus back (`after` in `sync.js`).
- One phone drives. If the same account presses Start on a second one, the first is told (`elsewhere`) and stops sending; the trip goes on.
- A network that lets no WebSocket through gets the same over HTTP.
- The page of a rider that nobody has looked at for 45 seconds gives up its connection, unless the alert for a near bus is on, and has it back at once when it is opened.
- During a deploy the old version runs on for about a minute and may still start or end trips. So the new one reads the database once more after 100 seconds.
- A server that is asked to stop closes the connections of drivers first and the others spread over 12 seconds, so that the new one does not get them all in one moment.
- **Zipped once.** What riders and the office hear is zipped once and the same bytes go to all (`zip` in `realtime.js`, unzipped in `api.js`). The WebSocket library would do it again for every connection and keep 250 KB for each. A driver's page and browsers that cannot unzip (before 2023) still use the library.

**Driving without internet on the web page:** the page keeps positions the server has not confirmed, also in the browser's storage, and sends them when the connection is back. The driver can end the trip without internet; the end is sent later with its true time. After the page is loaded again it goes on by itself. A browser stops the page when the screen is off, so a long trip needs the screen on until the phone app does this.

**Joining:** register -> enter the join code -> `pending` -> an admin lets the person in -> the app opens by itself. The code alone gives no access, so a code that leaks shows nobody a bus.

**A new customer:** register -> "Start your own organization" -> name, mobile number and main location -> `POST /orgs` makes the organization with a free trial (`TRIAL_DAYS`) and turns the person into its first admin. One mobile number starts one trial; a unique index decides this, so two requests at once cannot both pass. The number is not verified by SMS yet. A superadmin can still create a customer by hand.

## 4. Keeping customers apart

This is the most important promise, so there are several layers:

1. **Who you are is read from the database, not from the token.** The token holds only the user id. Role, organization and status are looked up (kept for up to 60 seconds, cleared at once on a change made through the server), so removing a person or pausing a customer works immediately.
2. **One gate.** `requireAuth` lets only active members of active organizations through, and sets `req.user.orgId`. An organization id is never accepted from the client.
3. **Every id from a client is checked for ownership** (`ownRow`, `ownPart`). Someone else's id gets the same 404 as one that does not exist.
4. **Live messages go through `realtime.js` only**, to one organization's room.
5. **Row level security is on, without policies, on every Postgres table,** so Supabase's public API gives nothing. Its public roles (`anon`, `authenticated`) also have no rights on our tables. The server connects as the owner and bypasses it: this layer does not protect against a mistake in our own queries.
6. **`test/tenants.test.js`** tries 22 changes to another customer's data and listens on both sockets. Four protections were removed on purpose, one at a time, and the tests failed each time.

A new endpoint needs `req.user.orgId` in its query and a line in that test.

**Inside one customer: branches and roles.** A branch is optional. What has no branch belongs to the whole organization, and only a company admin works with it. `server/src/scope.js` is the one place that says what a role may do and where:

- An `/admin` route is for the company admin unless it says `can('...')`. A forgotten rule closes a door instead of opening one.
- Lists are filtered in the query (`scopeSql`), single rows in `ownRow` and `ownPart`, new things in `pickBranch`, live messages per person in `realtime.js`. An event without a rule is not sent to people of a branch.
- Someone may be allowed to follow the buses of all branches. That shows positions on the map, and no names, trips or people.
- The web hides what a role may not do (`web/src/place.jsx`), but only the server decides.
- `test/branches.test.js` tries it all as a branch admin and as a dispatcher.

**Vendors.** A company that rents out buses can have its own login: role `admin` with the level `vendor`. It has no permission and no branch, so every `/admin` route refuses it or gives it nothing. It uses only `/vendor`, where each query asks for its own `vendor_id`. A driver that a vendor writes down waits until the office lets them in.

**Contact with a driver on the road** (`contact.js`). From the first position to the end of the trip the office knows if the phone is there. It is all in memory: no table, no query, and a message goes out only when something changes.

**SOS** (`contact.js`). A driver presses twice; every office screen that may see the vehicle's branch gets the `sos` event (never riders or other drivers), and it stays until somebody there closes it with `DELETE /admin/buses/:id/sos`, also when the trip ends. Open calls are in memory, so a restart of the server loses them; the activity log keeps that it was sent. Without internet the driver's page says so and tries again.

- `link` of a bus is `null`, `net` (disconnected) or `gps` (the phone does not know where it is). It comes with `bus:update`. The next good position clears it. A trip that has not started, a break and the end of a trip are never an alarm.
- A page that is closed is noticed after 3 seconds (so that loading it again is no alarm), a phone that loses its internet after 8 to 15 seconds (the ping of Socket.IO), and one without a socket (the phone app, an instant link) after 25 to 30 seconds of silence. Only rough positions for 20 seconds, or location switched off, is told by the phone itself.
- "Disconnected" cannot say why: no internet, a closed page and an empty battery look the same from here.
- `POST /admin/trips/:id/messages` with a text, or without one to ring the phone. For those who may start and end trips, in their own branch. The driver gets it over the socket, or with the answer to `/guest/sync`, and presses OK. Until then it is sent again after each new connection. Everybody else only hears the id of the trip (`messages`).
- Messages are gone when the trip ends or the server restarts. With more than one server process, both this and the positions need a shared store.

**Instant trips: a link instead of an account** (`instant.js`, table `instant_trips`). For a hired vehicle, an unknown driver and an unknown way. The office gives a transport type and gets a link; the driver opens it, writes a phone number (nothing if the office wrote it), and presses Start. Many drivers read little, so their page is in Bangla (or English), with one thing to press at a time; its words are in `web/src/guestWords.js`. A name or plate the office did not write shows as "Driver" and `INSTANT-<id>`.

A vehicle whose transport type has seats keeps that number on its instant trip. The driver with the link counts people on the same seat map as a driver with an account (`/guest/seats`, `/guest/walk-on`; the work is `driverSeats` in `transport.js`), and `live.rev` in each answer to `/guest/sync` tells the page that something on board changed. Nobody books such a seat; the office may write a name on it.

A type that carries parcels gives the trip its limit in the same way. The office then loads parcels as on any other trip, and the driver hands them over at `/guest/parcels` (`driverParcels` in `transport.js`), also after the end, because a trip ends by itself on arrival.

With such a type the office may also write what the vehicle is going to carry (`order` in `POST /admin/instant`). That makes one ordinary parcel with a list of goods, tied to the link by `parcels.instant_id`. The driver sees it before the start, and it gets on the trip by itself when they press Start (`loadOrder` in `instant.js`).

- The link holds 24 random bytes. The server keeps only their SHA-256, so a lost link is replaced, not shown again, and the old one stops working at once.
- It is looked up only under `/api/guest`. It is no login: every other address and the socket refuse it. It is good for one trip, for 24 hours before the start.
- The token stands after `#` in the address, so a browser never sends it to a server on its own and it is in no log. Whoever has the link can start the trip.
- The vehicle and driver are rows marked `guest`. They are in no list, choice, count or bill, and are on the map only during the trip.
- The driver chooses the way, so there is no "off route". Away from the planned road, the arrival time comes from the straight distance to the destination. Without a destination there is no arrival time, and the trip ends when somebody ends it, or after 24 hours when the phone has been silent for 30 minutes.
- As many may be open at once as the plan has vehicles.
- Riders see it only when the office says so.
- The page is a web page: when the screen goes off or another app is opened, the browser stops sending. Positions taken without internet are kept and sent later. Phones give a location only to an https page.

**Access with an end.** A driver can have a last day (`access_until`). After it every request is refused, and what they still have open is closed within a minute.

**Riders and parcels.** Parcel and charter trips are not shown to riders, in lists or in live messages (`forRiders` in `scope.js`). A rider sees which seats are taken, not by whom. A driver sees only the parcels of their own trips, and never the receiver's code. `test/transport.test.js` tries these.

**Which riders see a route.** `sight.js` holds a rule for a route, a vehicle or a trip; without one every rider of the organization sees it. A route is open to all or private (`others`). A private one is seen by chosen riders and by those who opened its link (`route_links`, `https://…/#route/<code>`): opening it only adds the rider to the list of the chosen. The link lets nobody into the organization. A stranger asks to join with it, as with the code of the organization, and has the route once the office lets them in. The code is told to nobody but those who may change routes. `test/routes-seen.test.js` tries these.

**Live only for what is looked at.** The rider app says which routes and trips are on its screen (`view` in the login of the socket, and as a message when it changes), and hears of the vehicles there and of no others. The server puts riders with the same view in one room. A route is the unit on purpose: with MQTT it would be the topic. A page that says nothing, as the web page and older apps do, hears of every vehicle it may see.

**Pictures and papers.** Logo, faces, vehicle photos, vehicle and driver papers, payment receipts and proof of earlier deliveries all lie in one private bucket, `media`.

- `server/src/files.js` stores the bytes: over **S3** when `S3_*` is set (Supabase, Cloudflare R2, AWS and others), else with Supabase's secret key into the same bucket, else on disk with SQLite. Moving to another provider is a change of settings and a copy of the files.
- `server/src/media.js` says whose a file is (table `files`) and who may see and change it, in one function, `rights`. Drivers do not take proof of delivery any more; what they took before hangs on its parcel (`transport.js`) until it is 90 days old.
- Nobody gets an address of the storage. Every file comes through our server, which checks organization, branch and role each time. Papers are never kept by the browser; pictures are, because a file never changes (a new one has a new id), and that saves traffic.
- The browser makes pictures small and so drops the place a camera wrote into them. The server looks at the bytes: JPEG, PNG, and PDF for papers. Limits: 500 KB, 3 MB for a paper, 100 MB for an organization (`ORG_FILES_MB`).
- Proof is deleted 90 days after the delivery. Files of a deleted bus or person go with the daily clean-up.
- A paper can have an end date: Today warns 30 days before.

**What we use of Supabase, on the free plan** (limits read on 2026-12-23):

| Part | Used for | Free limit |
|---|---|---|
| Postgres | everything saved | 500 MB; positions are deleted after 30 days |
| Auth | login, password reset; an admin's new accounts work at once (needs `SUPABASE_SECRET_KEY`) | 50,000 people a month |
| Storage | all pictures and papers, over its S3 address | 1 GB: about 10,000 deliveries in 90 days, less what the papers take |
| Traffic out | database and pictures together | 5 GB a month |
| Email | links to confirm and to reset | the built-in sender only writes to our own team, 2 an hour: **set up own SMTP before customers sign up** |

Not used on purpose: *Realtime* (2 million messages a month would be gone quickly with a position every second; Socket.IO on our server has no such limit), *pg_cron* (the server cleans up itself, also with SQLite), *Google login* (an admin can make an account for any email address, so linking by email first needs a check that its owner agreed).

`npm run backup` saves the database with the logins in one private file; `npm run restore -- <file>` puts it into an empty project named by `RESTORE_URL`. The free plan makes no backups itself. Files and driven paths are not in it; any S3 tool, like rclone, can copy the bucket.

## 5. Data

```
organizations 1--* branches       optional; each has its own join code
      |       1--* users          (org_id empty until the person joins)
      |                 *--* branches    user_branches: where an admin works
      |       1--* routes 1--* stops, schedules
      |       1--* transport_types    category, seats, weight limit, what its trips use
      |       1--* buses          type, default route, default driver, seats out of service
      |       1--* dispatches     one trip: bus + driver, and a route or its own places
      |                 1--* trip_path, trip_events
      |                 1--* trip_seats   who has which seat
      |       1--* parcels        waiting, or on one trip, then delivered or failed
      |       1--* trip_log, stop_log, notices
      |       1--* trip_plans 1--* planned_runs   a trip that repeats, and one day of it
      |       1--* holidays, shifts               of a branch, or of everyone
      |       1--* vendors        some buses and drivers belong to one
      |       1--* fuel_logs, trip_costs          money spent on a bus
      |       1--* places                         saved points to choose from
      |       1--* instant_trips 1--0..1 dispatches   a link for a driver from outside
      |       1--* activity 1--* activity_items   who changed what, and the things it was about

routes *--* users (route_riders)    regular riders, with their stop and direction
routes 1--* parcels                 a parcel may wait for a trip of one route
parcels 1--* parcel_items           what is in it, if the office wrote a list
```

`payments`: amount in BDT, method, transaction id, plan, days, buses, the period it buys and the lines of its bill.

`organizations`: name, join code, base position, status (`active`, `suspended`), bus limit, most places used for vehicles and the last swap, agreed price of an enterprise plan, end of the trial, phone number that started the trial, trade licence. Number plates and member ids are unique within an organization, not across all.

**What a trip carries.** A trip is `passenger`, `parcel`, `mixed` or `charter`, and the type of the vehicle must suit it (`kindOf` in `transport.js`). The trip copies its seats and weight limit when it starts, so editing a type does not change a running trip. Free seats are not stored: they are the seats offered, minus those booked or boarded, minus the people the driver counted without a booking. Booking a seat and loading a parcel wait in a queue per trip (`inTurn`), so two people cannot take the last seat or go over the limit together. For seats a unique index guards this too; the weight limit relies on there being one server.

**The driver's page follows the trip** (`web/src/Driver.jsx`). Riders (`DriverPassengers.jsx`), parcels (`DriverParcels.jsx`), both as tabs, or neither for a charter: this comes from the trip type, and whether the receiver's code is asked from the parcel. Like the page for drivers from outside, it is light and in Bangla first (`driverWords.js`). Server errors that the driver can solve carry a `code`, so the page can say them in its own words. `/driver/parcels` also gives what was delivered in the last 12 hours, for the cash the driver holds.

A parcel can be delivered after its trip has ended, because a trip ends by itself on arrival. After five wrong receiver codes only the office can finish it.

**Handing over a parcel.** `parcels.secure` decides. Off: the driver writes the amount that was taken, and the office sees when it is less than asked. On: the full amount and the code of the receiver. `organizations.secure_parcels` is only what a new parcel starts with. The office sends the code by WhatsApp or SMS from the list of parcels; the server sends no messages itself.

**Counting what a parcel holds** (`goods.js`, table `parcel_items`). A parcel may have a list: name, number, unit and a picture for each line. Three numbers are kept apart and never overwrite each other: `qty` (what the office ordered), `loaded` (what the driver counted when it got on) and `received` (what they counted with the receiver). `loaded` is compared with `qty`, and `received` with `loaded`, so it is visible where something went missing: before the road or on it. Rules:

- A driver cannot hand over a parcel with a list before counting it twice; the answer is then 409 with code `count`. Every line must be in a count once, so nothing is left out by accident. The office may finish a parcel without a count.
- A count that differs needs no permission and stops nobody. The driver can add a reason and a picture. `parcels.differs` becomes 1, the office gets it under "Needs you", and it becomes 2 when somebody there has looked.
- A parcel that is taken off, or put on another trip, loses its counts: another driver has to count for themselves.
- The office can send the list to the receiver by WhatsApp or SMS, so that they count from the same paper.
- Its pictures (kind `goods` in `files`) go 90 days after the delivery.

**Seats on the driver's page.** `PUT /trips/:id/seats/:seat {taken}` seats somebody without a booking or frees the seat. It says how the seat is, not what to change, so the same message twice does no harm. Such a person has no name in `trip_seats`; a seat that is booked is not changed this way. Only when no seat is free, people are counted in `walk_on` (they stand). All changes go through `inTrip` in `transport.js`: read the trip and its bookings at once, write once, answer from memory. That is because the database can be far away (180 ms for each question, measured on 2026-12-23), so questions that wait for each other are what makes an action slow. Every change answers with the whole map and its `rev`. The page (`useSeats` in `web/src/load.jsx`) shows a tap at once, sends one request, and does not ask for the map again when the live message carries the same `rev`.

**Trips that repeat** (`planner.js`). Every minute the server looks at the plans:

1. Twelve hours before it leaves, a run is written down. The office sees at once which run has no driver, and can change or skip that one day.
2. Half an hour before it leaves, the run becomes a normal trip, by the same function as a trip made by hand. When that is refused (the bus is still on the road, or blocked), the reason is shown and it tries again.
3. An hour after it should have left it counts as missed, or three hours when its bus or driver is still on the road. After a sleep of the server, runs of up to an hour ago still leave.

A run is not a trip from the start, because a bus and a driver can have only one open trip. A unique index on plan and day stops a second run after a restart. Times are in the server's time zone (`TZ`); there is one for all customers.

**No two trips at once** (`schedule.js`). Everything that is planned is looked at together: the repeating plans with their days and dates, also over midnight, and the changes of one day. How long a trip takes is the usual time of its route. The rule `overlap` (Stop at first, 10 minutes between two trips) decides when a plan, a change of one day or a trip by hand wants a bus or driver who is planned for something else. Plans of one customer are checked and written in one go, so two people who save in the same moment cannot both pass. A driver who begins the planned trip early, by hand, drives the planned one: it does not come a second time.

**When a trip runs over.** `forecast` follows the delay from a trip on the road to the next runs of its bus and driver, so the office sees "leaves at about 5:48 PM" before it happens. A run whose bus is still away waits and leaves as soon as that trip ends. A trip that nobody ends is ended by the server: one that never began 30 minutes after its time when the next run waits (else 2 hours), one that is long over and silent after 1 hour (else 6 hours over and 3 hours silent). `end_reason` is then `idle` or `silent`, and it is written down in the activity.

**Reminders** (`reminders.js`, `push.js`). They reach a phone with the app closed, by the push service of its browser. Every 30 seconds the server looks for what is due; each thing is claimed once in `reminders_sent`, so a restart says nothing twice.

- The driver: once 30 minutes before, once 5 minutes after when the trip has not begun, and a word when a trip they were told of is not theirs any more. Nothing for a trip they began themselves.
- The office (the right `trips`, inside their branches): one notification for everything new that needs somebody, three hours before it leaves. What would fall between 22:00 and 7:00 is said at 21:00. Late runs only within the hour before, missed ones only if nobody was told before.
- The rider who asked for it: once when it is time to leave for the stop, then quiet for 90 minutes; not while on board.

An open page shows the thing itself, so nothing pops up over it. The keys of the server (VAPID) are made once and kept in `push_keys`. Only addresses of the known push services are accepted, a phone belongs to the person who is logged in on it, and the logout removes it. An iPhone allows notifications only for an app on the home screen. **On a host that sleeps, neither schedules nor reminders run**: use a plan that stays awake.

**Rules, and one judge** (`rules.js`, `checks.js`). The company sets each rule to Allow, Warn or Stop: the route's own list, another branch, papers of the vehicle and of the driver, service, time between two planned trips, rest between trips, hours on the road, parcels of another branch. A route can name the kinds of trip, vehicle types and drivers it takes. `examine` applies all of this. The form asks it before the start (`POST /admin/trips/check`), and the start itself uses it too, by hand, by a driver or by a plan, so the screen and the server cannot disagree. A warning lets the trip go and is written down.

**What gets on by itself.** With the rules of the route switched on, its regular riders get a seat and its waiting parcels are loaded when a trip starts (`fillTrip`). Who or what did not fit is named with the reason.

**A change on the road** (`relations.js`). A running trip can get another vehicle or driver. It stays the same trip: bookings, parcels and passed stops remain. The earlier vehicles are kept in the trip's plan as `legs`, so the state is right after a restart. Riders and parcels can also move to another trip. Two trips are always locked in the order of their ids, so two moves cannot wait for each other.

**Who changed what** (`activity.js`). Each change by the office is one sentence with links to the things it was about, shown on the page of each thing and under Reports, Changes, inside the branches of the reader. Names are copied, so a line stays readable after a delete. Writing it never makes the change itself fail. Lines are deleted after 180 days.

**Saved places** (`places.js`). A branch, depot, factory or customer that is used often, of one branch or of everyone. They are offered when a route is drawn, a trip without a route is made, or an instant trip is sent. The route or trip copies the name and the point, so changing a place moves nothing that exists.

**Money is optional.** `organizations.costs` is off at first: the product is about transport and tracking. On shows trip costs, fuel, vendor prices and penalties, and cash on delivery. The switch only hides screens: the data and the API stay, and a parcel that already has cash to collect still says so.

**What a trip cost** (`fleet.js`). A toll, case or allowance that was written on a trip is a cost of that trip. Fuel is always divided over the trips of that bus in that month, by distance, because one tank lasts for more than one trip; so is everything that was written down for a bus and a day only. The distance comes from the phone's own track, or the length of the route if there is no track and the bus arrived. It is stored an hour after the trip, because tracks are deleted after 30 days. The fuel check compares litres with distance and only points at buses to look at: a full tank looks like too much over a few days. A vendor's penalty and bill are estimates.

**What a driver paid** (`expenses.js`). When the company works with money, a driver writes down fuel, tolls, traffic cases and repairs, with an account (`/driver/costs`) or a link (`/guest/costs`). Such an entry knows its trip: the one of now, or one that ended in the last day and that the driver chooses (`/driver/bills` lists both with their sums). It counts on the day of the trip. The page gives each entry a name (`once`), so that the same one sent twice on a bad connection is one, and two bridges with the same toll are two. The office sees the same lines as a small bill on the page of the trip (`/admin/trips/:id/bill`, `TripBill.jsx`) and can add to it. The picture of the receipt comes in a second request, so the amount is safe when a big file does not get through; the same amount for the same thing within two minutes counts as sent twice. The picture is a file of the kind `cost`: the office that manages the vehicle sees it, and the driver who took it.

**What a trip carried** (`carried.js`). `trip_seats` and `parcels` say what is on board now. What left on the way is counted on the trip itself (`got_off`, `parcels_back`, `back_kg`), so `/history` can say how many it carried in all. A boarded seat that is freed within 30 seconds was a slip of the finger and is not counted. A trip whose phone never sent a position has no `trip_log` row; the report shows it from `dispatches`, marked `no_gps`.

All customers share one database and its tables. The other choice, a database per customer, isolates better, but every schema change and backup would have to run once per customer.

## 6. Business model

A customer pays per bus per day, in advance. No base fee, nothing renews by itself, and every plan has all features and all three apps.

| Plan | Days | One bus, one day | Buses | Branches |
|---|---|---|---|---|
| Daily | 1 to 29 | 18 BDT for 1 to 7 days, 17 BDT for 8 to 29 | up to 15 | one under 7 days, otherwise any number |
| Monthly | 30 | 16 BDT, less the offer | up to 50 | any number |
| Enterprise | agreed | agreed (`price_per_day` of the customer) | from 51, no upper limit | any number |

- **The server works out every sum** (`quote`). `GET /config` gives the price list, `GET /admin/billing/quote` the bill for a wish: plan, days, buses. When a payment is recorded the same sum is made again; a price that somebody sends is ignored.
- The bill is a list of `lines`: buses, offer. The fee of a payment service can become one more line.
- **More buses in a running period** cost the days that are left, today included (`kind: 'add'`).
- **As many active vehicles as buses that were paid for** (`busplaces.js`). Above that, `402 bus_limit`. A vehicle can be deactivated (`PUT /admin/buses/:id/active`): it keeps its history, but is in no list, on no map and drives no trip; its schedules stay and need another one. When every place has been used, another vehicle can only come in for one that was deactivated or deleted, once a day (`409 swap_used`). At the limit, a new number plate on a vehicle that has driven is such a swap too. The enterprise plan has no limit.
- **A new plan has room for every active vehicle** (`too_few_buses`). `GET /admin/vehicles` lists all of them, and with the active switch it also works for a company admin whose plan has ended, so that a smaller plan can be bought.
- **One company, one account**: phone number and trade licence are unique in the database. The licence may be left out.
- Settings of the server: `TRIAL_DAYS` (10; only for new customers, the end of a trial is stored with each) and `MONTHLY_OFFER` (0; BDT off one bus for the month, at most 30).
- Two days before the end the page shows it, and company admins who allowed notifications get one.

```
 trial --(10 days)--+
                    +--> grace (7 days, not for daily; admin is told) --> expired
 paid --(period)----+                                                    |
   ^                                                                     |
   +------------------- a payment is recorded ---------------------------+
```

- **"Paid until" is not stored.** It is the end of the latest payment, or of the trial when there is none. Payments and access cannot disagree.
- After a daily plan there is no grace: one day bought would otherwise be eight.
- Paying early loses no day. Days of grace count as used. After a stop, the new period starts today.
- Service ends at midnight, not in the middle of the day's trips.
- When it has expired, riders and drivers are locked out. The admin still sees the bill. No data is deleted.
- Only the latest payment can be removed, to correct a mistake. A transaction ID counts once.
- *Pause* is separate: a switch for us that works at once, paid or not.

The rules and prices are in `server/src/billing.js`, and in one place only; `sales.js` asks the database and writes the payment down. `organizations.price_per_bus` is from the older prices and is not read any more.

## 7. API

REST under `/api`, JSON, `Authorization: Bearer <token>`.

| Group | Examples | Who |
|---|---|---|
| Account | `POST /auth/login`, `POST /auth/register`, `GET /me`, `POST /join`, `POST /orgs` | everyone |
| Reading | `GET /buses`, `/routes`, `/board`, `/history` | members (history: drivers and admins) |
| Driving | `POST /driver/live`, `/driver/sync`, `/driver/status`, `/driver/sos` | drivers |
| Managing | `/admin/users`, `/admin/routes`, `/admin/buses`, `/admin/trips`, `/admin/figures` | by role, in the person's branches |
| Carrying | `/admin/types`, `/trips/:id/seats`, `/admin/parcels`, `/admin/parcels/differing`, `/driver/parcels`, `/driver/parcels/:id/count` | types: company admins; seats and parcels: the office and the trip's driver; `/trips/:id/seat`: riders, for themselves |
| Connections | `/admin/links/:kind/:id`, `/admin/trips/check`, `PATCH /admin/trips/:id`, `/admin/trips/:id/move`, `/admin/parcels/:id/trips`, `/admin/routes/:id/riders`, `/admin/activity` | the office, in the person's branches; `/admin/rules`: changed by company admins; `/admin/routes/:id/rules`: by who may edit routes |
| Company | `/admin/branches`, `/admin/team`, `/admin/users/:id/access`, `PATCH /admin/org` | company admins (a branch admin may change their own branch) |
| Places and instant trips | `/places`, `/admin/places`, `/admin/instant`, `/admin/trips/:id/path` | the office, in the person's branches |
| Driver from outside | `/guest`, `/guest/start`, `/guest/sync`, `/guest/report`, `/guest/sos`, `/guest/resume`, `/guest/parcels` | whoever has the link, for that one trip |
| Repeating | `/admin/planning`, `/admin/day`, `/admin/plans`, `/admin/runs/:id`, `/admin/holidays`, `/admin/shifts`, `/driver/next?days=7` | the office; holidays and shifts: branch admins; the last one drivers |
| Reminders | `GET /push/key`, `PUT` and `DELETE /push`, `PUT /push/stop` | everyone who is logged in, for their own phone; a stop: riders |
| About oneself | `/me`, `/me/profile` | everybody; the phone number is the only thing they change there, their name is changed by the office |
| Vehicles and money | `/admin/vendors`, `/admin/fleet`, `/admin/fuel`, `/admin/costs`, `/admin/reports/*`, `/admin/compliance`, `/admin/trips/:id/bill`, `/driver/fuel`, `/driver/costs`, `/driver/bills` | branch admins; vendors and their prices: company admins |
| Vendor | `/vendor`, `/vendor/drivers`, `/vendor/buses/:id/driver` | that vendor |
| Plan | `GET /admin/billing`, `/admin/billing/quote`, also when the service has stopped | company admins |
| Customers | `/super/orgs`, `/super/orgs/:id/payments`, `/super/orgs/:id/quote`, `/super/logs` | Bahonix only |

A person who may not enter gets 403 with a `code`: `join_required`, `pending`, `suspended`, `expired` or `no_org`. The app shows the right screen from it. More buses than the plan allows gives 402.

## 8. Load

Measured on 2026-12-23 on the developer's PC, one server process, a position every 2 seconds per vehicle, a local database. Not measured on a hosted server. 100% CPU is one core.

| Vehicles | Customers | Viewers | CPU | Delay to the office, p50 / p95 |
|---|---|---|---|---|
| 100 | 1 | 60 | 31% | 4 / 22 ms |
| 300 | 10 | 100 | 31% | 1 / 7 ms |
| 600 | 20 | 200 | 41% | 1 / 8 ms |
| 300 | 1 | 100 | 111% | 1160 / 3336 ms |

**When many ask at once.** When a trip starts or the server starts again, every open page asks for the same lists. Each list is made once for all who see the same (`shared` in `answers.js`, by `audienceOf` in `scope.js`) and forgotten at the next change; lengths along a road and arrival times are worked out once, until the road or the position changes. Measured on 2026-12-24 in a cloud container with a local database, for one customer with 50 vehicles on roads of 800 points, their 50 drivers, 200 riders and 5 office pages, before and after this:

| | Before | After |
|---|---|---|
| A trip starts: all pages have it after | 11.7 s | 2.7 s (pages wait up to 2.5 s on purpose, so that not all ask together) |
| CPU time for that | 12.2 s | 1.0 s |
| The server starts again: all pages are back after | 23.0 s | 1.5 s |

The work grows with vehicles x viewers inside one customer, so many small customers are cheap and one very large one is not. About 100 vehicles in one customer is comfortable. Before a customer with about 300, send each viewer only the vehicles in view or of their branch.

**On the smallest server.** The free plan of Render has a tenth of a core and 512 MB. Measured on 2026-12-24 in a container held to the same, with SQLite in place of Postgres, before and after the work on it. The host itself was not measured.

| | Before | After |
|---|---|---|
| First page after a start: the server answers nobody else for | 14.3 s | 0.15 s |
| 20 vehicles, 150 riders, 3 office pages: share of the core that is there | 52% | 25% |
| The same: memory | 146 MB | 97 MB |
| 1,200 open pages: memory | 393 MB | 116 MB |
| 80 papers of 2.9 MB sent at once: memory at most | 482 MB | 194 MB |
| A new version: everybody is on it after | 37 s | 17 s |
| The same: a driver's position is confirmed after, p50 / max | 5.0 / 23.5 s | 0.01 / 5.2 s |
| The server ends without a word: everybody is back after | 16.6 s | 15.6 s |

What keeps it there: the web app is zipped while it is built, not by the server; live messages are zipped once for all; pictures that come, papers that come and files that go have 24 MB of memory each, and the next ones wait up to 20 seconds (`room` in `files.js`). npm, which starts the server, stays beside it with about 50 MB; the numbers above are without it. It also does not pass on the request to stop when only the first process gets it. Whom Render asks is not known: if not the server, everybody is cut off at once at a new version, and comes back as after a sudden end. Starting with `node src/db-setup.js && exec node src/index.js` solves both and works on a clean copy, but that deploy failed on Render on 2026-12-24; read its log before trying again. 50 vehicles with 300 riders used about half of the core. With more, take a plan with more core before one with more memory.

The estimate below was made before the measurement, from assumptions.

Assumed: 50 customers with 10 buses each, half of them driving at the same time, one position every 5 seconds, 100 people watching per customer.

- Positions in: 250 buses / 5 s = **50 per second**
- Messages out: each goes to 100 people = **5,000 per second**
- Rows: 250 buses x 6 hours x 720 per hour = about **1.1 million positions a day**

Positions in are easy for one server. Two things need attention before this size: messages out, which should be load-tested, and the position table, which needs an age limit (section 10).

## 9. When something fails

| What fails | What happens |
|---|---|
| Driver's internet | positions wait on the phone and are sent later; seen again about a second after it is back |
| Two phones drive one trip | the one on which Start was pressed last goes on, the other says so |
| Database, briefly | the batch is refused, the phone keeps it and sends it again |
| Server restarts | live state is loaded from the database; apps connect again by themselves, drivers first |
| Very many files at once | they wait for each other; after 20 seconds the page says to try again in a minute |
| Server cannot start or hits an unexpected error | it prints the reason and exits with an error, so the host can restart it |
| Road routing | routes are drawn as straight lines until it answers |
| Many wrong passwords | the account is blocked after 20 in 15 minutes; a whole office or campus behind one address is not |

`GET /readyz` answers 200 only when the database works. Point the uptime monitor and the host's health check at it.

## 10. Decisions, and when to change them

| Now | Because | The price | Change it when |
|---|---|---|---|
| One server, live state in memory | simple and fast | a restart is a short outage; cannot add a second server | messages out reach the limit in a load test, or a customer needs an uptime guarantee: move live state, rooms and the queues for seats and weight to Redis |
| Shared tables with `org_id` | one schema, one backup | one forgotten filter is a leak; the tests guard it | a customer's contract demands its own database |
| Join code and approval | no email setup, works for any organization | the admin has to approve everyone | an admin complains: import a rider list, or trust an email domain |
| Payments recorded by hand | few customers at first | manual work | about 10 customers: add bKash/SSLCommerz |
| Each admin change reloads all organizations | simplest correct code | slower as customers are added | admin saves feel slow: reload only that organization |
| Public Valhalla server | free | fair use only, no guarantee | **before the first paying customer**: own server or a paid one |
| OpenFreeMap streets (web and apps) and public OpenStreetMap place search | free | the same | **before the first paying customer** |
| All positions kept forever | nothing is lost | the table grows quickly | **before 10 customers**: delete raw positions after an agreed time, keep the stop history |

## 11. External GPS devices (next)

The customer's admin chooses "Add device" on a bus and enters its IMEI. The page shows the SMS that points the device to our address.

- **Traccar** receives the devices. It already speaks the protocols of the cheap devices (GT06 on port 5023, for example), so we do not write them.
- Traccar passes each position to one internal endpoint, protected by a secret. The server finds the bus by IMEI, changes knots to metres per second (x 0.514444), and uses the same `ingest` as a phone.
- An IMEI belongs to one organization. Positions from an unknown IMEI are dropped.
- If a phone and a device both report for one bus, the device wins while it is fresh. *To be decided:* whether a device may start a trip without a driver.

A cheap device sends its IMEI and no password, so anyone who knows an IMEI can send false positions for it. Customers should be told.

## 12. Before the first customer goes live

- [x] Connect the server to Bahonix's own Supabase project
- [ ] Set `PAY_TO` (bKash / WhatsApp number) and `PAYMENT_WEBHOOK_URL` (email of each receipt, `docs/payment-mail.gs`)
- [ ] Own SMTP, Site URL and redirect address in Supabase Auth; then try sign-up and password reset with a real email
- [ ] Run `npm run backup` every day by itself, keep a copy elsewhere, and restore once into a new project (tried only on an in-memory Postgres)
- [ ] Uptime monitor on `/readyz` that calls or messages someone
- [ ] Own or paid road routing and map tiles
- [ ] Phone apps with the join screen, released under their own signing key
- [ ] Privacy policy: riders' positions are personal data
- [ ] Load test with the numbers of section 8

## A ride by its code, and trip requests

- **Code** (`server/src/ridecode.js`): a running trip can have a 6-digit code, shown to the office and its driver. Whoever writes it sees that one vehicle (place, stops, times) without logging in, until the trip ends or the code is switched off. Wrong codes are limited.
- **Requests** (`server/src/requests.js`): a rider asks (places, time, kind of vehicle, note, route if they know one). The office answers yes or no. Yes needs a route, a vehicle and a driver, and makes a schedule of that one day, so it starts, is followed and is kept like any trip. At most 5 wait per rider.

## The owner's panel

`<web address>/#owner` (`web/src/Owner.jsx`, `server/src/owner.js`) is for the owner of the product only. It is not a role: its one email and password are `OWNER_EMAIL` and `OWNER_PASSWORD` in the server's settings, and its own records (what was approved or rejected, and when) are in the tables `owner_log` and `owner_requests`. It stays locked until both are set. It shows subscribers, their plans and counts of use, and the payment screenshots that wait; approving one writes the payment down, which starts or extends the plan. A receipt carries what the customer says they paid for (`files.wish`); the form is filled with it and changes only after Edit. When a plan is full, the web offers a swap (`instead_of`, once a day) or payment for more places naming deactivated vehicles; those go on at approval, at the price of the day the receipt was sent. It never shows a customer's passengers or positions. The owner can cancel the free time of a customer who has bought nothing (`organizations.trial_stopped`): the service stops at once, without days of grace.

A plan bought during the trial begins when the trial ends; both are shown until then.

## The maps

Web and apps draw the same streets (`mobile/src/common/streets*.json`, tiles from OpenFreeMap): roads, areas and places people find their way by (hospital, school, station and the like), and no shop or business. The web draws them with MapLibre inside its Leaflet maps (`web/src/streets.js`, loaded with the first map); a browser that cannot gets OpenStreetMap's picture tiles, which do name shops.

## When a plan ends

A day plan bought after a stop runs 24 hours for each day from that moment; bought during a trial or a plan, it follows it. A trip that is on the road when the service stops can be finished for `TRIP_OVERRUN_HOURS` (`billing.js`): its driver and the riders still get in, nothing new can be started, and then the server ends it (`overrun.js`, end reason `expired`).
