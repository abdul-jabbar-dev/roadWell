# Routewell on the phone

Two Android apps from one Expo project, both in Bangla, English and Hindi, light and dark.

- **Driver app** (`src/driver/`): everything of the web's driver page.
- **Rider app** (`src/rider/`): everything of the web's rider page. Built with `EXPO_PUBLIC_APP=rider`.
- **Both** (`src/common/`): login, connection, words, colours, map pieces, seat plan, schedule cards.

How the driver app works:

- `drive.js`: the trip. The GPS runs in an Android foreground service, so it goes on with the screen off. Every position is the clock for the rest.
- `gps.js`: which readings are used.
- `uplink/`: what is sent and how. `index.js` is all that the rest of the app knows, `packets.js` packs, `outbox.js` keeps what the server has not confirmed (nothing is lost without internet), `receipts.js` is the news about messages, and `http.js` is the way there. **MQTT is planned:** it becomes one more file beside `http.js`, with the same two functions (see the top of `index.js`). So nothing outside `uplink/` may rely on HTTP for positions.
- `alerts.js`: messages of the office and reminders. Made by the phone itself, there is no push service.

How the rider app works:

- `pick.js`: which stop, which bus, when to leave. Only sums, so it is tested without a phone.
- `here.js`: the rider's place, only while the app is open. It stays on the phone; `waiting.js` sends it only while the rider waits for a bus,
  is beside one or rides it. The server (`server/src/riders.js`) decides who is on which bus: driving together for 30 seconds, or standing
  together for a minute, which is taken back when the bus leaves without them. Only with the app open. By hand always works.
- `alerts.js`: "leave now". When the app is closed it is an alarm set for the last known time, not a live message. For an exact
  time it uses `USE_EXACT_ALARM`; Google Play allows that only for alarm and calendar apps, so take it out before publishing there.

```
npm install
npm test
npm run apk            # driver; android/app/build/outputs/apk/release
npm run apk:rider      # rider; the same folder, so copy the first one away
npm run android -- -rd # build, install and start on a connected phone (-dr: driver)
```

`EXPO_PUBLIC_SERVER_URL` names another server. For a signed release set `ROUTEWELL_KEYSTORE`, `ROUTEWELL_KEYSTORE_PASSWORD`
and `ROUTEWELL_KEY_ALIAS`; without them the test key of Android is used. Never put the key into this repository: phones
accept an update only when it is signed with the same key.
