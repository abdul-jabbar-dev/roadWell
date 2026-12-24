# Routewell on the phone

Two Android apps from one Expo project.

- **Driver app** (`src/driver/`): everything of the web's driver page, in Bangla, English and Hindi, light and dark.
- **Rider app** (`src/rider/`, `src/App.jsx`): older, still made for one customer. Built with `EXPO_PUBLIC_APP=rider`.

How the driver app works:

- `drive.js`: the trip. The GPS runs in an Android foreground service, so it goes on with the screen off. Every position is the clock for the rest.
- `gps.js`: which readings are used. `outbox.js`: keeps what the server has not confirmed; nothing is lost without internet.
- `live.js`: the connection for the screens. Only while the app is open.
- `alerts.js`: messages of the office and reminders. Made by the phone itself, there is no push service.
- `words.js`: all words in three languages. `look.js`: the colours.

```
npm install
npm test
npm run apk      # android/app/build/outputs/apk/release
```

`EXPO_PUBLIC_SERVER_URL` names another server. For a signed release set `ROUTEWELL_KEYSTORE`, `ROUTEWELL_KEYSTORE_PASSWORD`
and `ROUTEWELL_KEY_ALIAS`; without them the test key of Android is used. Never put the key into this repository: phones
accept an update only when it is signed with the same key.
