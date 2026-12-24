# A new version of the apps

1. Raise `version` and `code` of the app in `version.json` and build it. One APK runs on every phone.
2. On GitHub: Releases, "Draft a new release", a new tag (for example `rider-1.0.3`), attach the APK, "Publish release".
   The name of the file says the app and the version: `Routewell-Rider-1.0.3.apk`, `Routewell-Driver-1.0.4.apk`.
   When a phone gave the file another name (`rider.bin`), the version is taken from the tag. The word rider or driver must be in the name.

Within ten minutes the server knows it, and the apps show "A new version is here" the next time they are opened or looked at
(they ask at most every six hours; the driver app not during a trip). A press loads it and opens Android's installer.
A release that is marked as a pre-release is shown to nobody. To take a version back, delete its release.

Every version must be signed with the same key: Android refuses anything else.
Somebody without the app loads it from `/api/app/rider/file` or `/api/app/driver/file` of the server.
