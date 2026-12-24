# Updates of the apps

## Small: JavaScript, words, design (most changes)

    node scripts/ota.mjs rider      # and / or driver, in mobile/
    git add -A && git commit && git push

About 1 MB per phone. The app looks once when it starts, loads it quietly, and shows it the next time it is opened. No install screen.
"Me" then says for example 1.0.3-2: APK 1.0.3 with its second small update. To take one back, undo the change in the code and send again.
The script refuses when the native part changed (a library with native code, a permission, an icon, a plugin): that needs a new APK.

## A new APK: only for changes in the native part

1. Raise `version` and `code` of the app in `version.json`, build the APK, and right after that `node scripts/ota.mjs rider --apk`
   (it remembers the native part of this APK). Commit and push.
2. On GitHub: Releases, "Draft a new release", a new tag (for example `rider-1.0.4`), attach the APK, "Publish release".
   The name of the file says the app and the version: `Routewell-Rider-1.0.4.apk`, `Routewell-Driver-1.0.5.apk`.
   When a phone gave the file another name (`rider.bin`), the version is taken from the tag. The word rider or driver must be in the name.

Within ten minutes the server knows it, and the apps say "A new version is here" the next time they start (the driver app not
during a trip). A press loads it and opens Android's installer. A pre-release is shown to nobody. To take a version back, delete
its release. Small updates go only to the version in `version.json`: phones with an older APK get them after installing the new one.

Every APK must be signed with the same key: Android refuses anything else.
Somebody without the app loads it from `/api/app/rider/file` or `/api/app/driver/file` of the server.
