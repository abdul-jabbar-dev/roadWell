# Routewell on the phone

Three Android apps from one Expo project, all in Bangla, English and Hindi, light and dark.

- **Driver app** (`src/driver/`): everything of the web's driver page.
- **Rider app** (`src/rider/`): everything of the web's rider page. Built with `EXPO_PUBLIC_APP=rider`.
- **Admin app** (`src/admin/`): everything of the web's admin panel, for every admin level (company, branch, dispatcher). Built with `EXPO_PUBLIC_APP=admin`.
- **All of them** (`src/common/`): login, connection, words, colours, map pieces, seat plan, schedule cards.

How the driver app works:

- `drive.js`: the trip. The GPS runs in an Android foreground service, so it goes on with the screen off. Every position is the clock for the rest.
- `gps.js`: which readings are used.
- `uplink/`: what is sent and how. `index.js` is all that the rest of the app knows, `packets.js` packs, `outbox.js` keeps what the server has not confirmed (nothing is lost without internet), `receipts.js` is the news about messages, and `http.js` is the way there. **MQTT is planned:** it becomes one more file beside `http.js`, with the same two functions (see the top of `index.js`). So nothing outside `uplink/` may rely on HTTP for positions.
- `alerts.js`: messages of the office and reminders. Made by the phone itself, there is no push service.

How the admin app works:

- `App.jsx`: five tabs (Today, Map, Trips, Manage, Me). `nav.jsx`: pages open over each other inside a tab; Back closes them.
- `place.js`: where the admin works (the whole organization or one branch) and what `/me.can` allows; the menu shows only that.
  The server decides (`server/src/scope.js`); the app only hides what would be refused.
- `live.js`: the vehicles, help calls, costs and messages, while the app is open. Its `useGet` asks again only while the page
  is on the screen: a page under another one, or a tab that is not open, costs no data.
- `kit.jsx`: what every page is made of (page with Back, forms, choosing, "sure?"). `pages/`: one file or a few per page of the
  web, with its sums in `pages/*.sums.js` (tested with `npm test`) and its words in `words/*.js`.
- The screens are tested with `npm run test:ui` (Jest, a pretend server in `ui/server.js`).

How the rider app works:

- `pick.js`: which stop, which bus, when to leave. Only sums, so it is tested without a phone.
- `here.js`: the rider's place, only while the app is open. It stays on the phone; `waiting.js` sends it only while the rider waits for a bus,
  is beside one or rides it. The server (`server/src/riders.js`) decides who is on which bus: driving together for 30 seconds, or standing
  together for a minute, which is taken back when the bus leaves without them. Only with the app open. By hand always works.
- `alerts.js`: "leave now". When the app is closed it is an alarm set for the last known time, not a live message. For an exact
  time it uses `USE_EXACT_ALARM`; Google Play allows that only for alarm and calendar apps, so take it out before publishing there.

How all of them update and keep their place on the phone small:

- `common/update.js`: a small update (JavaScript, words, design) comes by itself. `Updating.jsx` shows how far it is, then the app starts
  again with it. On a trip or with a page open nothing is shown or restarted: it is there at the next start. Each update restarts the
  app at most once by itself. A new APK is offered in a line above the tabs.
- `common/tidy.js`: at every start the app puts away copies of chosen photos, second copies of updates and answers about old days.
  The map keeps 15 MB, seen pictures 10 MB. Never put away: positions, costs and messages that still wait for the internet.

```
npm install
npm test
npm run apk            # driver; android/app/build/outputs/apk/release
npm run apk:rider      # rider; the same folder, so copy the first one away
npm run apk:admin      # admin; the same folder too
npm run test:ui        # the admin screens
npm run android -- -rd # build, install and start on a connected phone (-dr: driver, -ad: admin)
```

`EXPO_PUBLIC_SERVER_URL` names another server. For a signed release set `ROUTEWELL_KEYSTORE`, `ROUTEWELL_KEYSTORE_PASSWORD`
and `ROUTEWELL_KEY_ALIAS`; without them the test key of Android is used. Never put the key into this repository: phones
accept an update only when it is signed with the same key.
