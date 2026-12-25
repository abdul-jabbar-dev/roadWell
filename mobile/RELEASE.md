# Releases of the apps

Two releases, one command each, always all three apps (rider, driver, admin). After it: commit and push, the rest goes by itself.

    node scripts/release.mjs development   # in mobile/: to the apps for testing
    node scripts/release.mjs production    # what is in the apps for testing now, to everybody

- **Development** only reaches the apps called "Routewell Dev", "Routewell Driver Dev" and "Routewell Admin Dev" (red icon). They stand beside the real ones on
  the same phone and use the same server, so what is done in them is real.
- **Production** reaches everybody. It sends exactly what was tested, nothing newer.

The command finds out by itself which kind of update it is:

- **Small** (JavaScript, words, design): about 1 MB, loaded quietly when the app starts or comes back to the screen (asked at most every
  half hour), there the next time it is opened, or when it comes back after half an hour away (never during a trip). "Me" then
  says for example 1.0.3-2: APK 1.0.3 with its second small update. Nobody installs anything.
- **New APK** (the native part changed: a library, a permission, an icon, a plugin): the version goes up, and GitHub builds and signs
  the APKs (`.github/workflows/apps.yml`, about half an hour) as a pre-release. Production makes it a normal release, and the apps say
  "A new version is here" the next time they start (the driver app not during a trip). A press loads it and opens Android's installer.

To take a small update back, undo the change in the code and release again; an update that crashes at the start takes itself back.
To take an APK back, delete its release on GitHub.

## Once: the signing key

GitHub, Settings, Secrets and variables, Actions: `ROUTEWELL_KEYSTORE` (the key file as base64) and `ROUTEWELL_KEYSTORE_PASSWORD`.
Without them GitHub only tries the build. Every APK must have the same key: Android refuses anything else. Never put the key in the code.

An APK can also be made by hand and attached to a release: the tag is `rider-1.0.4`, the names are `Routewell-Rider-1.0.4.apk`,
`Routewell-Rider-Dev-1.0.4.apk`, `Routewell-Driver-1.0.5.apk`, `Routewell-Driver-Dev-1.0.5.apk`, `Routewell-Admin-1.0.0.apk`, `Routewell-Admin-Dev-1.0.0.apk`.
Somebody without the app loads it from `/api/app/rider/file`, `/api/app/driver/file` or `/api/app/admin/file` of the server (`?channel=development` for testing).
